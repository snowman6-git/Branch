import type { Hono } from 'hono';
import { getUserByUsername, createUser, updateUserAvatar, updateUserName, updateUserTheme, updateUserDefaults, setPrimaryGroup, deleteSession, listMyViewedDocs, countMyViewedDocs } from '../db';
import { hashPassword, verifyPassword } from '../auth';
import { signupSchema, loginSchema, avatarSchema, meNameSchema, updateUserDefaultsSchema, updatePrimaryGroupSchema, validate } from '../schemas';
import { serializeUser, serialize, setSessionCookie, clearSessionCookie } from '../lib/helpers';
import { requireAuth } from '../lib/session';
import { COOKIE_NAME } from '../constants';
import { publishEvent } from '../events';
import { createHash } from 'node:crypto';

export function registerAuthRoutes(app: Hono) {
  app.get('/api/me', (c) => {
    const user = c.get('user');
    if (!user) return c.json({ me: null });
    return c.json({ me: serializeUser(user) });
  });

  app.get('/api/users/me/viewed-docs', requireAuth(), (c) => {
    const uid = c.get('userId')!;
    const limitParam = Number(c.req.query('limit') ?? '1');
    const offsetParam = Number(c.req.query('offset') ?? '0');
    const limit = Number.isInteger(limitParam) && limitParam > 0 ? Math.min(limitParam, 50) : 1;
    const offset = Number.isInteger(offsetParam) && offsetParam >= 0 ? offsetParam : 0;
    const docs = listMyViewedDocs(uid, limit, offset).map((d) => serialize(d));
    return c.json({ docs, total: countMyViewedDocs(uid), limit, offset });
  });

  app.post('/api/auth/signup', async (c) => {
    let raw: unknown;
    try { raw = await c.req.json(); } catch { return c.json({ error: 'JSON 본문이 필요해요.' }, 400); }
    const v = validate(signupSchema, raw);
    if (!v.success) return c.json({ error: v.error }, 400);
    const { username, name, password, role, keep } = v.data;
    const result = createUser({ username, name, password_hash: await hashPassword(password), role });
    if ('error' in result) return c.json({ error: result.error }, result.status as 400 | 409);
    setSessionCookie(c, result.user.id, keep ?? true);
    publishEvent('pending');
    publishEvent('users', { userId: result.user.id });
    return c.json({ me: serializeUser(result.user) }, 201);
  });

  app.post('/api/auth/login', async (c) => {
    let raw: unknown;
    try { raw = await c.req.json(); } catch { return c.json({ error: 'JSON 본문이 필요해요.' }, 400); }
    const v = validate(loginSchema, raw);
    if (!v.success) return c.json({ error: v.error }, 400);
    const { username, password, keep } = v.data;
    const user = getUserByUsername(username);
    if (!user || !(await verifyPassword(password, user.password_hash))) {
      return c.json({ error: '아이디 또는 비밀번호가 맞지 않아요.' }, 401);
    }
    setSessionCookie(c, user.id, keep ?? true);
    return c.json({ me: serializeUser(user) });
  });

  app.post('/api/auth/logout', (c) => {
    const cookie = c.req.header('cookie') ?? '';
    const m = cookie.split(/;\s*/).find((p) => p.startsWith(`${COOKIE_NAME}=`));
    if (m) {
      const token = decodeURIComponent(m.slice(COOKIE_NAME.length + 1));
      if (token) {
        const tokenHash = createHash('sha256').update(token).digest('hex');
        deleteSession(tokenHash);
      }
    }
    clearSessionCookie(c);
    return c.json({ ok: true });
  });

  app.put('/api/me/avatar', requireAuth(), async (c) => {
    const uid = c.get('userId')!;
    let raw: unknown;
    try { raw = await c.req.json(); } catch { return c.json({ error: 'JSON 본문이 필요해요.' }, 400); }
    const v = validate(avatarSchema, raw);
    if (!v.success) return c.json({ error: v.error }, 400);
    const url = v.data.url.trim();
    const updated = updateUserAvatar(uid, url || null);
    if (!updated) return c.json({ error: '프로필을 찾을 수 없어요.' }, 404);
    return c.json({ me: serializeUser(updated) });
  });

  app.put('/api/me/name', requireAuth(), async (c) => {
    const uid = c.get('userId')!;
    let raw: unknown;
    try { raw = await c.req.json(); } catch { return c.json({ error: 'JSON 본문이 필요해요.' }, 400); }
    const v = validate(meNameSchema, raw);
    if (!v.success) return c.json({ error: v.error }, 400);
    const updated = updateUserName(uid, v.data.name);
    if (!updated) return c.json({ error: '닉네임을 저장할 수 없어요.' }, 400);
    return c.json({ me: serializeUser(updated) });
  });

  app.put('/api/me/theme', requireAuth(), async (c) => {
    const uid = c.get('userId')!;
    let raw: unknown;
    try { raw = await c.req.json(); } catch { return c.json({ error: 'JSON 본문이 필요해요.' }, 400); }
    const theme = (raw as { theme?: unknown })?.theme;
    if (theme !== 'light' && theme !== 'dark') return c.json({ error: '테마는 light 또는 dark 만 가능해요.' }, 400);
    const updated = updateUserTheme(uid, theme);
    if (!updated) return c.json({ error: '테마를 저장할 수 없어요.' }, 400);
    return c.json({ me: serializeUser(updated) });
  });

  app.put('/api/me/defaults', requireAuth(), async (c) => {
    const uid = c.get('userId')!;
    let raw: unknown;
    try { raw = await c.req.json(); } catch { return c.json({ error: 'JSON 본문이 필요해요.' }, 400); }
    const result = validate(updateUserDefaultsSchema, raw);
    if (!result.success) return c.json({ error: result.error }, 400);
    const updated = updateUserDefaults(uid, result.data);
    if (!updated) return c.json({ error: '기본값을 저장할 수 없어요.' }, 400);
    return c.json({ me: serializeUser(updated) });
  });

  app.put('/api/me/primary-group', requireAuth(), async (c) => {
    const uid = c.get('userId')!;
    let raw: unknown;
    try { raw = await c.req.json(); } catch { return c.json({ error: 'JSON 본문이 필요해요.' }, 400); }
    const result = validate(updatePrimaryGroupSchema, raw);
    if (!result.success) return c.json({ error: result.error }, 400);
    const updated = setPrimaryGroup(uid, result.data.groupId ?? null);
    if (!updated) return c.json({ error: '대표 그룹을 저장할 수 없어요.' }, 400);
    return c.json({ me: serializeUser(updated) });
  });
}
