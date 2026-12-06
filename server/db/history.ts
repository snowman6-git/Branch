import { db } from './init';
import type { HistoryRow } from './types';

export function recordHistory(docId: number, userId: number | null, action: string, changes: string, diff?: string | null, revisionId?: number | null): number {
  const res = db.query('INSERT INTO doc_history (doc_id, user_id, action, changes, diff, revision_id) VALUES (?, ?, ?, ?, ?, ?)')
    .run(docId, userId, action, changes, diff ?? null, revisionId ?? null);
  return Number(res.lastInsertRowid);
}


export function addCustomHistory(docId: number, userId: number | null, action: string, changes: string): boolean {
  recordHistory(docId, userId, action, changes);
  return true;
}

export function getDocHistory(docId: number, limit = 20): HistoryRow[] {
  return db.query(`
    SELECT h.id, h.doc_id, h.user_id, h.action, h.changes, h.diff, h.revision_id, h.at,
           u.name AS user_name, u.username AS user_username, u.avatar AS user_avatar,
           u.primary_group_id AS user_primary_group_id, pg.name AS user_primary_group
    FROM doc_history h
    LEFT JOIN users u ON u.id = h.user_id
    LEFT JOIN groups pg ON pg.id = u.primary_group_id
    WHERE h.doc_id = ?
    ORDER BY h.id DESC
    LIMIT ?
  `).all(docId, limit) as HistoryRow[];
}

export function getHistoryEntry(historyId: number): HistoryRow | undefined {
  return db.query(`
    SELECT h.id, h.doc_id, h.user_id, h.action, h.changes, h.diff, h.revision_id, h.at,
           u.name AS user_name, u.username AS user_username, u.avatar AS user_avatar,
           u.primary_group_id AS user_primary_group_id, pg.name AS user_primary_group
    FROM doc_history h
    LEFT JOIN users u ON u.id = h.user_id
    LEFT JOIN groups pg ON pg.id = u.primary_group_id
    WHERE h.id = ?
  `).get(historyId) as HistoryRow | undefined;
}

export function updateHistoryEntry(historyId: number, changes: string): boolean {
  const t = changes.trim();
  if (!t) return false;
  if (t.length > 200) return false;
  const res = db.query('UPDATE doc_history SET changes = ? WHERE id = ?').run(t, historyId);
  return res.changes > 0;
}

