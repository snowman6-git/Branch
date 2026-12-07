// 서버 공통 헬퍼 — 라우트 모듈이 주입받아 쓰는 상태 없는 함수들
import { createHash } from 'node:crypto';
import { getDocGroups, getUserGroupIds, getUserById, getUserGroups, getGroupById, getGroupNames, getSessionUserId, createSession, type DocRow } from '../db';
import { getSessionSecret, verifyDocAuthToken, verifyToken, generateSessionToken } from '../auth';
import { COOKIE_NAME, COOKIE_MAX_AGE } from '../constants';

export function timeAgo(iso: string): string {
  const then = new Date(iso.endsWith('Z') ? iso : iso + 'Z').getTime();
  const sec = Math.max(0, Math.floor((Date.now() - then) / 1000));
  if (sec < 30) return '방금 전';
  if (sec < 3600) return `${Math.floor(sec / 60)}분 전`;
  if (sec < 86400) return `${Math.floor(sec / 3600)}시간 전`;
  if (sec < 172800) return '어제';
  if (sec < 2592000) return `${Math.floor(sec / 86400)}일 전`;
  return iso.slice(0, 10);
}

export function serialize(row: DocRow, opts?: { locked?: boolean; summary?: boolean }) {
  const locked = !!opts?.locked;
  const groups = !locked && row.visibility === 'members' ? getDocGroups(row.id).map((g) => ({ id: g.id, name: g.name })) : [];
  const body = opts?.summary || locked ? '' : row.body;
  return {
    id: row.id,
    title: row.title,
    type: row.type,
    parent: row.parent_title,
    depth: row.depth,
    sub: locked ? '' : row.summary,
    views: locked ? 0 : row.views,
    updated: timeAgo(row.updated_at),
    created: timeAgo(row.created_at),
    body,
    hasPassword: row.visibility === 'password' && !!row.password_hash,
    visibility: row.visibility ?? 'public',
    groups,
    locked,
    updatedAt: row.updated_at,
    createdAt: row.created_at,
    // 잠긴 문서는 작성자/소유자 정보 숨김
    author: locked ? '' : (row.author_name ?? row.author),
    authorId: locked ? null : row.author_id,
    version: row.version,
  };
}

type CookieCtx = { req: { header: (n: string) => string | undefined } };

export function currentUserId(c: CookieCtx & { get?: (key: string) => unknown }): number | null {
  // 세션 미들웨어가 주입한 userId를 우선 사용 (한 번만 해석)
  if (typeof c.get === 'function') {
    const cached = c.get('userId') as number | null | undefined;
    if (cached !== undefined) return cached;
  }
  const cookie = c.req.header('cookie') ?? '';
  const m = cookie.split(/;\s*/).find((p) => p.startsWith(`${COOKIE_NAME}=`));
  if (!m) return null;
  const token = decodeURIComponent(m.slice(COOKIE_NAME.length + 1));
  if (!token) return null;
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const uid = getSessionUserId(tokenHash);
  if (uid) return uid;
  // fallback: 기존 서명 토큰 하위 호환 (migration 전)
  return verifyToken(token, getSessionSecret());
}

export function serializeUser(u: { id: number; username: string; name: string; role?: string; status?: string; avatar?: string | null; theme?: string | null; default_visibility?: string; default_groups?: string; primary_group_id?: number | null }) {
  let defaultGroups: Array<{ id: number; name: string }> = [];
  try {
    const ids = JSON.parse(u.default_groups ?? '[]') as number[];
    defaultGroups = getGroupNames(ids);
  } catch { defaultGroups = []; }
  const primaryGroup = u.primary_group_id != null ? getGroupById(u.primary_group_id) : undefined;
  return {
    id: u.id,
    username: u.username,
    name: u.name,
    initial: u.name.trim()[0]?.toUpperCase() ?? '?',
    role: u.role ?? '사용자',
    status: u.status ?? 'pending',
    avatar: u.avatar ?? null,
    theme: u.theme === 'light' ? 'light' : 'dark',
    default_visibility: u.default_visibility ?? 'public',
    default_groups: defaultGroups,
    primary_group: primaryGroup ? { id: primaryGroup.id, name: primaryGroup.name } : null,
    groups: getUserGroups(u.id),
  };
}

export function isDocLocked(c: CookieCtx & { get?: (key: string) => unknown }, doc: DocRow): boolean {
  const visibility = doc.visibility ?? 'public';
  if (visibility === 'public') return false;
  // 세션 미들웨어가 주입한 user/userId를 우선 사용 (isDocLocked은 문서마다 호출됨)
  const cachedUser = typeof c.get === 'function' ? c.get('user') as { id: number; role: string } | null : undefined;
  const cachedUid = typeof c.get === 'function' ? c.get('userId') as number | null : undefined;
  const user = cachedUser ?? (cachedUid != null ? getUserById(cachedUid) : null);
  if (visibility === 'password') {
    if (user?.role === '관리자') return false; // 관리자는 비밀번호 우회
    if (!doc.password_hash) return false;
    const cookie = c.req.header('cookie') ?? '';
    const m = cookie.split(/;\s*/).find((p) => p.startsWith(`doc_auth_${doc.id}=`));
    if (!m) return true;
    const token = decodeURIComponent(m.slice(`doc_auth_${doc.id}=`.length));
    const found = verifyDocAuthToken(doc.id, token, getSessionSecret());
    return !found;
  }
  const uid = cachedUid ?? currentUserId(c);
  if (!uid) return true;
  if (user?.role === '관리자') return false;
  if (visibility === 'members') {
    const docGroupIds = getDocGroups(doc.id).map((g) => g.id);
    if (docGroupIds.length === 0) return false;
    const userGroupIds = getUserGroupIds(uid);
    return !userGroupIds.some((g) => docGroupIds.includes(g));
  }
  return false;
}

export function setSessionCookie(c: any, userId: number, keep = true) {
  const token = generateSessionToken();
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const expires = new Date(Date.now() + COOKIE_MAX_AGE * 1000).toISOString().replace(/\.\d+Z$/, 'Z');
  createSession(userId, tokenHash, expires);
  // HTTPS 요청일 때만 Secure (로컬 HTTP 개발 호환)
  const secure = isSecureRequest(c) ? '; Secure' : '';
  if (keep) {
    c.header('Set-Cookie', `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax${secure}; Max-Age=${COOKIE_MAX_AGE}`);
  } else {
    // 세션 쿠키 — 브라우저 종료 시 만료 (로그인 유지 해제)
    c.header('Set-Cookie', `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax${secure}`);
  }
}

export function isSecureRequest(c: any): boolean {
  const proto = c.req.header('x-forwarded-proto');
  if (proto) return proto === 'https';
  try { return new URL(c.req.url).protocol === 'https:'; } catch { return false; }
}

export function clearSessionCookie(c: any) {
  c.header('Set-Cookie', `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
}

