import { db } from './init';
import type { NotificationRow } from './types';

export function listNotifications(userId: number, limit = 50): NotificationRow[] {
  return db.query(`
    SELECT id, user_id, type, body, actor_id, actor_name, feedback_id, read, created_at
    FROM notifications
    WHERE user_id = ?
    ORDER BY created_at DESC
    LIMIT ?
  `).all(userId, limit) as NotificationRow[];
}

export function countUnreadNotifications(userId: number): number {
  const row = db.query('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND read = 0').get(userId) as { n: number };
  return row?.n ?? 0;
}

export function markNotificationRead(id: number, userId: number): boolean {
  const res = db.query('UPDATE notifications SET read = 1 WHERE id = ? AND user_id = ?').run(id, userId);
  return res.changes > 0;
}

export function markAllNotificationsRead(userId: number): number {
  const res = db.query('UPDATE notifications SET read = 1 WHERE user_id = ? AND read = 0').run(userId);
  return res.changes;
}

export function createNotification(userId: number, type: 'feedback_status' | 'feedback_comment' | 'feedback_reply', body: string, actorId: number | null, actorName: string | null, feedbackId: number | null): NotificationRow | undefined {
  const res = db.query(`
    INSERT INTO notifications (user_id, type, body, actor_id, actor_name, feedback_id)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(userId, type, body, actorId, actorName, feedbackId);
  const id = Number(res.lastInsertRowid);
  return db.query(`
    SELECT id, user_id, type, body, actor_id, actor_name, feedback_id, read, created_at
    FROM notifications WHERE id = ?
  `).get(id) as NotificationRow | undefined;
}
