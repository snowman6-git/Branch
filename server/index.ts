import { Hono } from 'hono';
import { serve } from 'bun';
import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { SSEData, subscribeEvents } from './events';
import { checkRateLimit, getClientIp, categoryFor, isExcludedIp, setSocketIp } from './ratelimit';
import { resolveUserId } from './lib/session';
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
import { registerNotificationRoutes } from './routes/notifications';
import { registerPatchNoteRoutes } from './routes/patchNotes';
import { registerAnnouncementRoutes } from './routes/announcements';
import { registerAdminRoutes } from './routes/admin';
import { startOrphanCleanupScheduler } from './lib/orphans';
import { joinPresence, leavePresence, pingPresence, setEditing, getPresence } from './lib/presence';
import {
  presenceClients, registerPresenceClient, removePresenceClient, broadcastToUser, broadcastEditRequest,
  setPendingEditRequest, clearPendingEditRequest, handoffPendingRequest,
  trackConnection, untrackConnection, fetchSessionUser, broadcastPresence, prunePresenceInterval,
} from './lib/presence-ws';
import { COOKIE_NAME } from './constants';
import { getDocById } from './db';
import { getUserById } from './db';
import { isDocLocked } from './lib/helpers';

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
  c.header('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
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
  } else {
    // Origin/Referer 없음 — 로컬 개발 허용, 그 외에는 쿠키 세션 검증 후 통과
    const ip = getClientIp(c);
    if (ip !== '127.0.0.1' && ip !== '::1') {
      const uid = resolveUserId(c.req.header('cookie') ?? '');
      if (!uid) {
        return c.json({ error: '허용되지 않은 요청이에요.' }, 403);
      }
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
  // 승인 이벤트(pending) — 관리자(승인된)만 수신 — 세션 해석은 sessionMiddleware가 수행
  const user = c.get('user');
  const isAdmin = !!user && user.role === '관리자' && user.status === 'approved';
  const stream = new ReadableStream({
    start(controller) {
      const send = (data: SSEData) => {
        if (data.type === 'pending' && !isAdmin) return; // 승인 이벤트 — 관리자만
        // 알림 이벤트 — 수신자만 수신 (알림 본문 유출 방지)
        if (data.type === 'notification' && data.notification && data.notification.user_id !== user?.id) return;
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
registerNotificationRoutes(app);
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
// 세션/연결/브로드캐스트는 lib/presence-ws.ts
const MAX_GUEST_CONNECTIONS_PER_IP = 4; // IP당 최대 게스트 연결 — 탭 폭발 어택 방지
const guestConnections = new Map<string, number>(); // ip → 연결 수
function guestConnCount(ip: string): number {
  return guestConnections.get(ip) ?? 0;
}
function guestConnAdd(ip: string): void {
  guestConnections.set(ip, (guestConnections.get(ip) ?? 0) + 1);
}
function guestConnRemove(ip: string): void {
  const n = guestConnections.get(ip) ?? 0;
  if (n > 1) guestConnections.set(ip, n - 1);
  else guestConnections.delete(ip);
}
interface PresenceMessage {
  type: 'view' | 'leave' | 'ping' | 'editing' | 'edit_request' | 'edit_response' | 'typing';
  docId: number;
  userId: number;
  userName: string;
  editing?: boolean;
  accept?: boolean;
  requesterId?: number;
  delta?: { start: number; end: number; insert: string };
  fullDraft?: string;
  cursor?: number;
}

const port = Number(process.env.PORT ?? 3001);
const server = serve({
  port,
  idleTimeout: 120,
  fetch(req, srv) {
    setSocketIp(srv.requestIP(req)?.address ?? null);
    // WebSocket upgrade — presence 채널
    const url = new URL(req.url);
    if (url.pathname === '/api/ws') {
      const docId = Number(url.searchParams.get('docId'));
      if (!Number.isInteger(docId) || docId <= 0) {
        return new Response(JSON.stringify({ error: '잘못된 docId예요.' }), { status: 400, headers: { 'Content-Type': 'application/json' } });
      }
      // getClientIp — WS fetch 컨텍스트도 같은 방식
      const ip = getClientIp({ req: { header: (n: string) => req.headers.get(n) ?? undefined } } as any);
      const session = fetchSessionUser(req.headers.get('cookie') ?? undefined, ip);
      if (!session) {
        // 식별 불가 — 명확한 401
        return new Response(JSON.stringify({ error: '로그인이 필요해요.' }), { status: 401, headers: { 'Content-Type': 'application/json' } });
      }
      // 잠긴 문서 접근 차단 — 게스트/비멤버는 접속 불가
      const docRow = getDocById(docId);
      if (!docRow) {
        return new Response(JSON.stringify({ error: '문서를 찾을 수 없어요.' }), { status: 404, headers: { 'Content-Type': 'application/json' } });
      }
      const wsUser = session.guest ? null : (session.userId ? getUserById(session.userId) : null);
      const wsCtx = {
        req: { header: (n: string) => req.headers.get(n) ?? undefined },
        get: (key: string) => key === 'user' ? wsUser : key === 'userId' ? session.userId : undefined,
      };
      if (isDocLocked(wsCtx as any, docRow)) {
        return new Response(JSON.stringify({ error: '잠긴 문서예요.' }), { status: 403, headers: { 'Content-Type': 'application/json' } });
      }
      // 게스트 어택 보호 — IP당 게스트 연결 제한 (세션 없는 연결)
      if (session.guest) {
        const g = guestConnCount(ip ?? '');
        if (g >= MAX_GUEST_CONNECTIONS_PER_IP) {
          return new Response(JSON.stringify({ error: '게스트 연결 수를 초과했어요.' }), { status: 429, headers: { 'Content-Type': 'application/json' } });
        }
      }
      const upgraded = srv.upgrade(req, { data: { docId, userId: session.userId, userName: session.name, userAvatar: session.avatar, guest: session.guest, ip: session.ip, cookie: req.headers.get('cookie') ?? '' } });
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
        const isGuest = !!ws.data.guest;
        const guestIp = ws.data.ip as string | null;
        if (!docId || !userId) {
          try { ws.close(1008, 'invalid data'); } catch { /* ignore */ }
          return;
        }
        // 게스트 연결 증가 — IP cap 추적
        if (isGuest && guestIp) guestConnAdd(guestIp);
        if (!trackConnection(userId, ws)) {
          // 과다 연결 — 새 연결을 닫고 종료
          try { ws.close(1008, 'too many connections'); } catch { /* ignore */ }
          if (isGuest && guestIp) guestConnRemove(guestIp);
          return;
        }
        joinPresence(docId, userId, userName, userAvatar ?? null, { guest: isGuest });
        registerPresenceClient(docId, userId, ws);
        broadcastPresence(docId);
      } catch (e) {
        try { ws.close(1011, 'error'); } catch { /* ignore */ }
        if (ws.data?.guest && ws.data?.ip) guestConnRemove(ws.data.ip);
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
          removePresenceClient(docId, userId, ws);
          handoffPendingRequest(docId, userId);
          return;
        }
        if (msg.type === 'edit_request') {
          // 편집 요청 — 해당 문서의 다른 사람들에게 브로드캐스트 — 서버 세션 이름 사용
          // 연결당 요청 속도 제한 — flood 방지 (1초 윈도우)
          const now = Date.now();
          if (ws.data.lastEditRequestAt && now - ws.data.lastEditRequestAt < 1000) return;
          ws.data.lastEditRequestAt = now;
          const firstEditor = getPresence(docId).find((u) => u.editing && u.userId !== userId);
          if (firstEditor) setPendingEditRequest(docId, userId, firstEditor.userId, ws.data?.userName ?? '사용자');
          broadcastEditRequest(docId, userId, ws.data?.userName ?? '사용자', firstEditor?.userId ?? null);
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
            clearPendingEditRequest(docId, requesterId);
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
          // delta/fullDraft 유효성 검증 + 크기 상한 — 거대 본문 브로드캐스트 방지
          // 잠긴 문서는 fullDraft 브로드캐스트 금지 (본문 유출 방지)
          const docRow = getDocById(docId);
          if (!docRow) return;
          const wsUser = userId ? getUserById(userId) : null;
          const wsCtx = {
            req: { header: (n: string) => n === 'cookie' ? (ws.data?.cookie ?? '') : undefined },
            get: (key: string) => key === 'user' ? wsUser : key === 'userId' ? userId : undefined,
          };
          const locked = isDocLocked(wsCtx as any, docRow);
          const delta = (msg.delta && typeof msg.delta === 'object'
            && typeof msg.delta.start === 'number' && typeof msg.delta.end === 'number'
            && typeof msg.delta.insert === 'string'
            && msg.delta.insert.length <= 2048)
            ? { start: Math.max(0, Math.floor(msg.delta.start)), end: Math.max(0, Math.floor(msg.delta.end)), insert: msg.delta.insert }
            : null;
          const fullDraft = locked ? null : (typeof msg.fullDraft === 'string' ? msg.fullDraft : null);
          if (fullDraft && fullDraft.length > 65_536) return;
          if (!delta && !fullDraft) return;
          const cursor = typeof msg.cursor === 'number' ? msg.cursor : null;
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
            delta,
            fullDraft,
            cursor,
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
        if (ws.data?.guest && ws.data?.ip) guestConnRemove(ws.data.ip);
        if (docId && userId) {
          // 교체된 연결의 close는 무시 — 새 연결이 소유권 유지
          const key = `${docId}:${userId}`;
          const current = presenceClients.get(key);
          if (current && current.ws !== ws) return;
          leavePresence(docId, userId);
          broadcastPresence(docId);
          removePresenceClient(docId, userId, ws);
          handoffPendingRequest(docId, userId);
        }
      } catch { /* ignore */ }
    },
  },
});

console.log(`[branch-wiki] backend on http://127.0.0.1:${port}`);

// 10초마다 presence 정리 + 브로드캐스트
setInterval(prunePresenceInterval, 10_000).unref?.();
