import { Hono } from 'hono';
import { serve } from 'bun';
import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { SSEData, subscribeEvents } from './events';
import { checkRateLimit, getClientIp, categoryFor, isExcludedIp } from './ratelimit';
import { recordRequest } from './logger';
import { deleteExpiredSessions } from './db';
import { metaForPath, injectMeta } from './lib/meta';
import { sessionMiddleware } from './lib/session';
import { compressMiddleware } from './lib/compress';
import { registerSearchRoutes } from './routes/search';
import { registerAuthRoutes } from './routes/auth';
import { registerDocRoutes } from './routes/docs';
import { registerUploadRoutes } from './routes/uploads';
import { registerGroupRoutes } from './routes/groups';
import { registerFeedbackRoutes } from './routes/feedback';
import { registerPatchNoteRoutes } from './routes/patchNotes';
import { registerAnnouncementRoutes } from './routes/announcements';
import { registerAdminRoutes } from './routes/admin';
import { startOrphanCleanupScheduler } from './lib/orphans';
import { joinPresence, leavePresence, pingPresence, setEditing, getPresenceMap, pruneStalePresence, getPresence, type PresenceEntry } from './lib/presence';
import { createHash } from 'node:crypto';
import { getSessionUserId, getUserById } from './db';
import { COOKIE_NAME } from './constants';

const app = new Hono();

// ---- 서버 로그 — 모든 요청을 기록 (최외곽 미들웨어 — 최종 응답 기준) ----
app.use('*', async (c, next) => {
  const start = Date.now();
  const method = c.req.method;
  const path = c.req.path;
  const ip = getClientIp(c);
  const userAgent = c.req.header('user-agent') ?? '';
  await next();
  const status = c.res.status;
  // content-length가 있으면 그 값 그대로 (정적 파일), 없으면 본문 버퍼링해서 실제 크기
  const contentType = c.res.headers.get('content-type') ?? '';
  if (contentType.includes('text/event-stream')) {
    // SSE — 스트림 무한 대기를 막기 위해 바이트 수집 안 함
    recordRequest({ method, path, status, ip, durationMs: Date.now() - start, userAgent, bytes: 0 });
    return;
  }
  const contentLength = c.res.headers.get('content-length');
  let bytes: number;
  if (contentLength) {
    bytes = Number(contentLength) || 0;
  } else {
    const buf = await new Response(c.res.body).arrayBuffer();
    bytes = buf.byteLength;
    c.res = new Response(buf, c.res);
  }
  recordRequest({ method, path, status, ip, durationMs: Date.now() - start, userAgent, bytes });
});

// ---- 보안 헤더 + Origin 검사 ----
app.use('*', async (c, next) => {
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('X-Frame-Options', 'DENY');
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  c.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (['GET', 'HEAD', 'OPTIONS'].includes(c.req.method)) {
    await next();
    return;
  }
  const origin = c.req.header('origin');
  const referer = c.req.header('referer');
  if (origin || referer) {
    const allowed = /^https?:\/\/(branch.aa2.uk|localhost|127\.0\.0\.1|192\.168\.\d+\.\d+)(:\d+)?$/i;
    if (origin && !allowed.test(origin)) {
      return c.json({ error: '허용되지 않은 Origin이에요.' }, 403);
    }
    if (!origin && referer && !allowed.test(referer)) {
      return c.json({ error: '허용되지 않은 Referer예요.' }, 403);
    }
  }
  await next();
});

// ---- 세션 해석 미들웨어 — 한 번만 해석해서 라우트에 주입 ----
app.use('*', sessionMiddleware);
app.use('*', compressMiddleware());

// ---- SSE — 모든 클라이언트에 변경사항 브로드캐스트 ----
app.get('/api/events', (c) => {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      const send = (data: SSEData) => {
        try {
          controller.enqueue(encoder.encode(`event: change\ndata: ${JSON.stringify(data)}\n\n`));
        } catch { /* 끊긴 연결 — 정리 중 */ }
      };
      try { controller.enqueue(encoder.encode('event: connected\ndata: {}\n\n')); } catch { /* 이미 끊긴 연결 */ }
      const keepalive = setInterval(() => {
        try { controller.enqueue(encoder.encode(': keepalive\n\n')); } catch { clearInterval(keepalive); }
      }, 5000);
      const unsubscribe = subscribeEvents(send);
      c.req.raw.signal.addEventListener('abort', () => {
        clearInterval(keepalive);
        unsubscribe();
        try { controller.close(); } catch { /* 이미 닫힘 */ }
      });
    },
  });
  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
});

// ---- 레이트리밋 — 모든 요청 ----
app.use('*', async (c, next) => {
  const ip = getClientIp(c);
  if (isExcludedIp(ip)) {
    await next();
    return;
  }
  const category = categoryFor(c.req.method, c.req.path);
  const result = checkRateLimit(ip, category);
  c.header('X-RateLimit-Remaining', String(result.remaining));
  if (!result.ok) {
    c.header('Retry-After', String(result.retryAfter));
    c.header('X-RateLimit-Category', category);
    return c.json({ error: '요청이 너무 많아요. 잠시 후 다시 시도해 주세요.', retryAfter: result.retryAfter, category }, 429);
  }
  await next();
});



// ---- 라우트 모듈 등록 ----
registerSearchRoutes(app);
registerAuthRoutes(app);
registerDocRoutes(app);
registerUploadRoutes(app);
registerGroupRoutes(app);
registerFeedbackRoutes(app);
registerPatchNoteRoutes(app);
registerAnnouncementRoutes(app);
registerAdminRoutes(app);

// ---- 정적 서빙 + SPA 폴백 (prod) ----
const DIST_DIR = resolve(import.meta.dir, '..', 'dist');
const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};

function loadDistIndex(): string | null {
  try {
    return readFileSync(resolve(DIST_DIR, 'index.html'), 'utf8');
  } catch {
    return null;
  }
}

const ROOT_FILE = /^[\w.\-]+$/;

async function serveDist(c: any) {
  const rel = c.req.path.slice(1);
  if (!/^(assets|fonts|[\w.\-]+)\/?[\w.\-/]*$/.test(rel)) return c.notFound();
  const filePath = resolve(DIST_DIR, rel);
  if (!filePath.startsWith(DIST_DIR)) return c.notFound();
  const ext = rel.slice(rel.lastIndexOf('.'));
  const mime = MIME[ext];
  if (!mime) return c.notFound();
  const f = Bun.file(filePath);
  if (!(await f.exists())) return c.notFound();
  const cache = rel.startsWith('assets/') ? 'public, max-age=31536000, immutable' : 'no-cache';
  // ETag — 변경 없는 파일은 304로 조건부 재검증 가능하게
  let stat: { mtimeMs: number; size: number } | null = null;
  try {
    const st = statSync(filePath);
    stat = { mtimeMs: st.mtimeMs, size: st.size };
  } catch { stat = null; }
  const etag = stat ? `W/"${Math.floor(stat.mtimeMs)}-${stat.size}"` : undefined;
  const inm = c.req.header('if-none-match');
  if (etag && inm && inm === etag) {
    return new Response(null, { status: 304, headers: { ETag: etag, 'Cache-Control': cache } });
  }
  const headers: Record<string, string> = { 'Content-Type': mime, 'Cache-Control': cache };
  if (etag) headers['ETag'] = etag;
  return c.body(f, 200, headers);
}

app.get('/assets/*', async (c) => serveDist(c));
app.get('/fonts/*', async (c) => serveDist(c));

app.get('*', async (c) => {
  const path = c.req.path;
  if (path.startsWith('/api/')) return c.json({ error: 'Not Found' }, 404);
  const rel = path.slice(1);
  if (!rel.includes('/') && ROOT_FILE.test(rel)) {
    const filePath = resolve(DIST_DIR, rel);
    if (filePath.startsWith(DIST_DIR) && (await Bun.file(filePath).exists())) {
      return serveDist(c);
    }
  }
  const html = loadDistIndex();
  if (!html) {
    return c.html('<!doctype html><meta charset="utf-8"><title>Branch</title><body><h1>dist/index.html이 없어요.</h1><p><code>npm run build</code>를 먼저 실행하세요.</p></body>', 503);
  }
  const fwdProto = c.req.header('x-forwarded-proto');
  const fwdHost = c.req.header('x-forwarded-host') ?? c.req.header('host') ?? '';
  const origin = fwdProto && fwdHost ? `${fwdProto}://${fwdHost}` : new URL(c.req.url).origin;
  const meta = metaForPath(path, origin);
  c.header('Cache-Control', 'no-cache');
  return c.html(injectMeta(html, meta));
});

// 부팅 시 만료 세션 정리
try { deleteExpiredSessions(); } catch { /* 시작 시 정리 실패는 무시 */ }

// 고아 이미지 주기적 정리 시작 (1시간마다, 하루 1회 + 문서 삭제시 즉시 + 디스크 부족 시)
try { startOrphanCleanupScheduler(); } catch { /* 시작 실패는 무시 */ }

// ---- 라이브 투게더 presence (WebSocket) ----
interface PresenceMessage {
  type: 'view' | 'leave' | 'ping' | 'editing' | 'edit_request' | 'edit_response' | 'typing';
  docId: number;
  userId: number;
  userName: string;
  editing?: boolean;
  accept?: boolean;
  requesterId?: number;
  text?: string;
}

function broadcastToUser(docId: number, targetUserId: number, payload: string) {
  for (const [id, client] of presenceClients.entries()) {
    if (client.docId !== docId) continue;
    if (client.userId !== targetUserId) continue;
    try { client.ws.send(payload); } catch { /* skip dead connections */ }
  }
}

function broadcastEditRequest(docId: number, requesterId: number, requesterName: string) {
  const payload = JSON.stringify({
    type: 'edit_request',
    docId,
    requesterId,
    requesterName,
  });
  for (const [id, client] of presenceClients.entries()) {
    if (client.docId !== docId) continue;
    if (client.userId === requesterId) continue;
    try { client.ws.send(payload); } catch { /* skip dead connections */ }
  }
}

const presenceClients = new Map<string, { ws: any; docId: number; userId: number }>();
// 사용자당 WS 연결 수 추적 — flood 시 커넥션 누수 방지
const connectionsPerUser = new Map<number, Set<any>>();
const MAX_CONNECTIONS_PER_USER = 10;

function trackConnection(userId: number, ws: any): boolean {
  let set = connectionsPerUser.get(userId);
  if (!set) { set = new Set(); connectionsPerUser.set(userId, set); }
  if (set.size >= MAX_CONNECTIONS_PER_USER) return false;
  set.add(ws);
  return true;
}

function untrackConnection(userId: number, ws: any): void {
  const set = connectionsPerUser.get(userId);
  if (!set) return;
  set.delete(ws);
  if (set.size === 0) connectionsPerUser.delete(userId);
}

function fetchSessionUser(headerCookie: string | undefined): { userId: number; name: string; avatar: string | null } | null {
  if (!headerCookie) return null;
  const m = headerCookie.match(/(?:^|;\s*)branch_session=([^;]+)/);
  if (!m) return null;
  const token = decodeURIComponent(m[1]);
  if (!token) return null;
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const uid = getSessionUserId(tokenHash);
  if (!uid) return null;
  const user = getUserById(uid);
  if (!user) return null;
  return { userId: uid, name: user.name, avatar: user.avatar ?? null };
}

function broadcastPresence(docId: number, excludeWs?: any) {
  const users = getPresence(docId);
  const payload = JSON.stringify({ type: 'presence', docId, users });
  for (const [id, client] of presenceClients.entries()) {
    if (excludeWs && client.ws === excludeWs) continue;
    if (client.docId !== docId) continue;
    try { client.ws.send(payload); } catch { /* skip dead connections */ }
  }
  // also broadcast even to the originating client so it sees its own presence
  const selfPayload = JSON.stringify({ type: 'presence', docId, users });
  for (const [id, client] of presenceClients.entries()) {
    if (!excludeWs || client.ws === excludeWs) {
      if (client.docId !== docId) continue;
      try { client.ws.send(selfPayload); } catch { /* skip dead connections */ }
    }
  }
}

function prunePresenceInterval() {
  pruneStalePresence();
  // broadcast changes to affected docs
  const map = getPresenceMap();
  for (const [docId] of map) {
    broadcastPresence(docId);
  }
}

const port = Number(process.env.PORT ?? 3001);
const server = serve({
  port,
  idleTimeout: 120,
  fetch(req, srv) {
    // WebSocket upgrade — presence 채널
    const url = new URL(req.url);
    if (url.pathname === '/api/ws') {
      const docId = Number(url.searchParams.get('docId'));
      if (!Number.isInteger(docId) || docId <= 0) {
        return new Response(JSON.stringify({ error: '잘못된 docId예요.' }), { status: 400, headers: { 'Content-Type': 'application/json' } });
      }
      const session = fetchSessionUser(req.headers.get('cookie') ?? undefined);
      if (!session) {
        // 게스트 — 로그인 필요 (WS 핸드셰이크가 안 되므로 명확한 401로)
        return new Response(JSON.stringify({ error: '로그인이 필요해요.' }), { status: 401, headers: { 'Content-Type': 'application/json' } });
      }
      const upgraded = srv.upgrade(req, { data: { docId, userId: session.userId, userName: session.name, userAvatar: session.avatar } });
      if (upgraded) return;
      return new Response('WebSocket upgrade failed', { status: 500 });
    }
    return app.fetch(req);
  },
  websocket: {
    open(ws: any) {
      try {
        const docId = ws.data.docId as number;
        const userId = ws.data.userId as number;
        const userName = ws.data.userName as string;
        const userAvatar = ws.data.userAvatar as string | null;
        if (!docId || !userId) {
          try { ws.close(1008, 'invalid data'); } catch { /* ignore */ }
          return;
        }
        if (!trackConnection(userId, ws)) {
          // 과다 연결 — 새 연결을 닫고 종료
          try { ws.close(1008, 'too many connections'); } catch { /* ignore */ }
          return;
        }
        joinPresence(docId, userId, userName, userAvatar ?? null);
        presenceClients.set(`${docId}:${userId}`, { ws, docId, userId });
        broadcastPresence(docId);
      } catch (e) {
        try { ws.close(1011, 'error'); } catch { /* ignore */ }
      }
    },
    message(ws: any, message) {
      try {
        const msg = JSON.parse(typeof message === 'string' ? message : message.toString()) as PresenceMessage;
        const docId = ws.data?.docId as number;
        const userId = ws.data?.userId as number;
        if (!docId || !userId) return;
        if (msg.type === 'ping') {
          pingPresence(docId, userId);
          return;
        }
        if (msg.type === 'leave') {
          // 교체된 연결의 leave는 무시 — 새 연결이 소유권 유지
          const key = `${docId}:${userId}`;
          const current = presenceClients.get(key);
          if (current && current.ws !== ws) return;
          leavePresence(docId, userId);
          broadcastPresence(docId);
          presenceClients.delete(key);
          return;
        }
        if (msg.type === 'edit_request') {
          // 편집 요청 — 해당 문서의 다른 사람들에게 브로드캐스트 — 서버 세션 이름 사용
          broadcastEditRequest(docId, userId, ws.data?.userName ?? '사용자');
          return;
        }
        if (msg.type === 'editing') {
          // 편집 상태 변경 — 상태 업데이트 + 브로드캐스트
          setEditing(docId, userId, !!msg.editing);
          broadcastPresence(docId);
          return;
        }
        if (msg.type === 'edit_response') {
          // 편집 요청 응답 — 요청자에게 브로드캐스트
          const requesterId = msg.requesterId;
          if (requesterId) {
            const payload = JSON.stringify({
              type: 'edit_response',
              docId,
              userId,
              userName: ws.data?.userName ?? '사용자',
              accept: !!msg.accept,
            });
            broadcastToUser(docId, requesterId, payload);
          }
          return;
        }
        if (msg.type === 'typing') {
          // 실시간 타이핑 — 같은 문서의 다른 사람들에게 브로드캐스트
          // 텍스트 크기 상한 — 거대 본문 브로드캐스트 방지
          const text = typeof msg.text === 'string' ? msg.text : '';
          if (text.length > 65_536) return;
          // 연결당 타이핑 속도 제한 — flood 방지
          const now = Date.now();
          if (!ws.data.lastTypingAt) ws.data.lastTypingAt = now;
          else if (now - ws.data.lastTypingAt < 100) return;
          ws.data.lastTypingAt = now;
          const payload = JSON.stringify({
            type: 'typing',
            docId,
            userId,
            userName: ws.data?.userName ?? '사용자',
            text,
          });
          for (const [id, client] of presenceClients.entries()) {
            if (client.docId !== docId) continue;
            if (client.userId === userId) continue;
            try { client.ws.send(payload); } catch { /* skip dead connections */ }
          }
          return;
        }
      } catch { /* ignore malformed messages */ }
    },
    close(ws: any) {
      try {
        const docId = ws.data?.docId as number;
        const userId = ws.data?.userId as number;
        if (docId && userId) untrackConnection(userId, ws);
        if (docId && userId) {
          // 교체된 연결의 close는 무시 — 새 연결이 소유권 유지
          const key = `${docId}:${userId}`;
          const current = presenceClients.get(key);
          if (current && current.ws !== ws) return;
          leavePresence(docId, userId);
          broadcastPresence(docId);
          presenceClients.delete(key);
        }
      } catch { /* ignore */ }
    },
  },
});

console.log(`[branch-wiki] backend on http://127.0.0.1:${port}`);

// 10초마다 presence 정리 + 브로드캐스트
setInterval(prunePresenceInterval, 10_000).unref?.();
