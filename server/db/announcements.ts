import { db } from './init';
import type { AnnouncementRow } from './types';

export function listAnnouncements(): AnnouncementRow[] {
  return db.query(`
    SELECT a.id, a.author_id, a.body, a.is_active, a.created_at, a.updated_at, a.deleted_at,
      u.name AS author_name, u.username AS author_username, u.avatar AS author_avatar
    FROM announcements a
    LEFT JOIN users u ON u.id = a.author_id
    WHERE a.deleted_at IS NULL AND a.is_active = 1
    ORDER BY a.id DESC
    LIMIT 20
  `).all() as AnnouncementRow[];
}

export function createAnnouncement(authorId: number, body: string): AnnouncementRow | undefined {
  const trimmed = body.trim();
  if (!trimmed) return undefined;
  const res = db.query(`
    INSERT INTO announcements (author_id, body) VALUES (?, ?)
  `).run(authorId, trimmed);
  const id = Number(res.lastInsertRowid);
  return db.query(`
    SELECT a.id, a.author_id, a.body, a.is_active, a.created_at, a.updated_at, a.deleted_at,
      u.name AS author_name, u.username AS author_username, u.avatar AS author_avatar
    FROM announcements a
    LEFT JOIN users u ON u.id = a.author_id
    WHERE a.id = ?
  `).get(id) as AnnouncementRow | undefined;
}

export function deleteAnnouncement(id: number): boolean {
  const res = db.query(`
    UPDATE announcements SET is_active = 0, deleted_at = strftime('%Y-%m-%dT%H:%M:%S','now') || 'Z', updated_at = strftime('%Y-%m-%dT%H:%M:%S','now') || 'Z'
    WHERE id = ? AND deleted_at IS NULL
  `).run(id);
  return res.changes > 0;
}

