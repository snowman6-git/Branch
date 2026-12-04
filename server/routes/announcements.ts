import type { Hono } from 'hono';
import { listAnnouncements, createAnnouncement, deleteAnnouncement } from '../db';
import { createAnnouncementSchema, validate } from '../schemas';
import { requireAdmin } from '../lib/session';
import { publishEvent } from '../events';

export function registerAnnouncementRoutes(app: Hono) {
  app.get('/api/announcements', (c) => {
    return c.json({ announcements: listAnnouncements() });
  });

  app.post('/api/announcements', requireAdmin('공지 작성은 관리자만 가능해요.'), async (c) => {
    const uid = c.get('userId')!;
    let raw: unknown;
    try { raw = await c.req.json(); } catch { return c.json({ error: 'JSON 본문이 필요해요.' }, 400); }
    const v = validate(createAnnouncementSchema, raw);
    if (!v.success) return c.json({ error: v.error }, 400);
    const row = createAnnouncement(uid, v.data.body);
    if (!row) return c.json({ error: '공지를 생성하지 못했어요.' }, 400);
    publishEvent('announcement');
    return c.json({ announcement: row }, 201);
  });

  app.delete('/api/announcements/:id', requireAdmin('공지 삭제는 관리자만 가능해요.'), async (c) => {
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id) || id <= 0) return c.json({ error: '잘못된 공지 id예요.' }, 400);
    const ok = deleteAnnouncement(id);
    if (!ok) return c.json({ error: '공지를 찾을 수 없어요.' }, 404);
    publishEvent('announcement');
    return c.json({ id, deleted: true });
  });
}
