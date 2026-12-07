// 세션 — 한 번만 해석, 컨텍스트에 주입, requireAuth/requireAdmin 미들웨어
import type { Context, Next } from 'hono';
import { createHash } from 'node:crypto';
import { getSessionUserId, getUserById, type UserRow } from '../db';
import { COOKIE_NAME } from '../constants';
import { getSessionSecret, verifyToken } from '../auth';

declare module 'hono' {
  interface ContextVariableMap {
    userId: number | null;
    user: UserRow | null;
  }
}

export function resolveUserId(cookieHeader: string): number | null {
  const m = cookieHeader.split(/;\s*/).find((p) => p.startsWith(`${COOKIE_NAME}=`));
  if (!m) return null;
  const token = decodeURIComponent(m.slice(COOKIE_NAME.length + 1));
  if (!token) return null;
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const uid = getSessionUserId(tokenHash);
  if (uid) return uid;
  // fallback: 기존 서명 토큰 하위 호환 (migration 전)
  return verifyToken(token, getSessionSecret());
}

// 세션 해석 미들웨어 — 루트 핸들러보다 먼저, 라우트보다 먼저 실행
export async function sessionMiddleware(c: Context, next: Next) {
  const uid = resolveUserId(c.req.header('cookie') ?? '');
  const user = uid ? getUserById(uid) ?? null : null;
  c.set('userId', uid);
  c.set('user', user);
  await next();
}

// 로그인 필요 — 401
export function requireAuth(message = '로그인이 필요해요.') {
  return async (c: Context, next: Next) => {
    if (!c.get('userId')) return c.json({ error: message }, 401);
    await next();
  };
}

// 관리자 필요 — 401 (로그인 필요) 또는 403 (권한 부족)
export function requireAdmin(message = '관리자만 가능해요.') {
  return async (c: Context, next: Next) => {
    const user = c.get('user');
    if (!c.get('userId')) return c.json({ error: '로그인이 필요해요.' }, 401);
    if (!user || user.role !== '관리자') return c.json({ error: message }, 403);
    if (user.status !== 'approved') return c.json({ error: message }, 403);
    await next();
  };
}

// 본인 작성자 또는 관리자 필요 — 403 (권한 부족)
export function requireAuthorOrAdmin(getAuthorId: (c: Context) => number | null, message = '본인이 작성한 문서만 수정할 수 있어요.') {
  return async (c: Context, next: Next) => {
    const uid = c.get('userId');
    if (!uid) return c.json({ error: '로그인이 필요해요.' }, 401);
    const user = c.get('user');
    const authorId = getAuthorId(c);
    const isAdmin = user?.role === '관리자';
    if (authorId !== uid && !isAdmin) return c.json({ error: message }, 403);
    await next();
  };
}
