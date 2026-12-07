import type { Hono } from 'hono';
import { updateUserRole } from '../db';
import { setRoleSchema, rateLimitSchema, validate } from '../schemas';
import { serializeUser } from '../lib/helpers';
import { requireAuth, requireAdmin } from '../lib/session';
import { getServerStats } from '../logger';
import { getOrphanImages, deleteOrphanImage, cleanupOrphans } from '../lib/orphans';
import { getRateLimitConfig, saveRateLimitConfig, getExcludedIps } from '../ratelimit';
import { publishEvent } from '../events';

export function registerAdminRoutes(app: Hono) {
  app.put('/api/admin/users/:id/role', requireAuth(), async (c) => {
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id) || id <= 0) return c.json({ error: '잘못된 사용자 id예요.' }, 400);
    const user = c.get('user');
    const isAdmin = user?.role === '관리자' && user?.status === 'approved';
    if (!isAdmin) return c.json({ error: '역할 변경은 관리자만 가능해요.' }, 403);
    let raw: unknown;
    try { raw = await c.req.json(); } catch { return c.json({ error: 'JSON 본문이 필요해요.' }, 400); }
    const v = validate(setRoleSchema, raw);
    if (!v.success) return c.json({ error: v.error }, 400);
    // 자기 자신을 사용자로 강등 방지 — 마지막 관리자 잠김 방지
    if (id === user?.id && v.data.role !== '관리자') {
      return c.json({ error: '자기 자신을 사용자로 강등할 수 없어요.' }, 400);
    }
    const updated = updateUserRole(id, v.data.role);
    if (!updated) return c.json({ error: '사용자를 찾을 수 없어요.' }, 404);
    publishEvent('users', { userId: id });
    return c.json({ me: serializeUser(updated) });
  });

  app.get('/api/admin/server-stats', requireAdmin('관리자만 가능해요.'), (c) => {
    return c.json(getServerStats());
  });

  app.get('/api/admin/orphan-images', requireAdmin('관리자만 가능해요.'), (c) => {
    const orphans = getOrphanImages();
    const totalBytes = orphans.reduce((s, o) => s + o.sizeBytes, 0);
    return c.json({ orphans, totalBytes, count: orphans.length });
  });

  app.delete('/api/admin/orphan-images', requireAdmin('관리자만 가능해요.'), (c) => {
    const result = cleanupOrphans();
    const orphans = getOrphanImages();
    const totalBytes = orphans.reduce((s, o) => s + o.sizeBytes, 0);
    return c.json({ orphans, totalBytes, count: orphans.length, deleted: result.deleted, freedBytes: result.freedBytes });
  });

  app.delete('/api/admin/orphan-images/:filename', requireAdmin('관리자만 가능해요.'), (c) => {
    const filename = c.req.param('filename');
    const result = deleteOrphanImage(filename);
    if (!result.ok) return c.json({ error: result.reason ?? '삭제에 실패했어요.' }, 404);
    const orphans = getOrphanImages();
    const totalBytes = orphans.reduce((s, o) => s + o.sizeBytes, 0);
    return c.json({ orphans, totalBytes, count: orphans.length });
  });

  app.get('/api/admin/rate-limits', requireAdmin('레이트리밋 관리는 관리자만 가능해요.'), (c) => {
    return c.json({ config: getRateLimitConfig(), excludedIps: getExcludedIps() });
  });

  app.post('/api/admin/rate-limits', requireAdmin('레이트리밋 관리는 관리자만 가능해요.'), async (c) => {
    let raw: unknown;
    try { raw = await c.req.json(); } catch { return c.json({ error: 'JSON 본문이 필요해요.' }, 400); }
    const v = validate(rateLimitSchema, raw);
    if (!v.success) return c.json({ error: v.error }, 400);
    const current = getRateLimitConfig();
    const next = {
      windowSec: v.data.windowSec ?? current.windowSec,
      categories: {
        signup: v.data.categories?.signup ?? current.categories.signup,
        login: v.data.categories?.login ?? current.categories.login,
        dbWrite: v.data.categories?.dbWrite ?? current.categories.dbWrite,
        dbRead: v.data.categories?.dbRead ?? current.categories.dbRead,
        default: v.data.categories?.default ?? current.categories.default,
      },
    };
    saveRateLimitConfig(next);
    return c.json({ config: next, excludedIps: getExcludedIps() });
  });
}
