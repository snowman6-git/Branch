import type { Hono } from 'hono';
import { listNotifications, countUnreadNotifications, markNotificationRead, markAllNotificationsRead } from '../db';
import { requireAuth } from '../lib/session';

export function registerNotificationRoutes(app: Hono) {
  app.get('/api/notifications', requireAuth(), (c) => {
    const uid = c.get('userId')!;
    const notifications = listNotifications(uid);
    return c.json({ notifications, unreadCount: countUnreadNotifications(uid) });
  });

  app.patch('/api/notifications/read-all', requireAuth(), (c) => {
    const uid = c.get('userId')!;
    const updated = markAllNotificationsRead(uid);
    return c.json({ updated, unreadCount: countUnreadNotifications(uid) });
  });

  app.patch('/api/notifications/:id/read', requireAuth(), (c) => {
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id) || id <= 0) return c.json({ error: '잘못된 알림 id예요.' }, 400);
    const uid = c.get('userId')!;
    const ok = markNotificationRead(id, uid);
    if (!ok) return c.json({ error: '알림을 찾을 수 없어요.' }, 404);
    return c.json({ id, read: true, unreadCount: countUnreadNotifications(uid) });
  });
}
