import { db } from './init';
import type { FeedbackCommentRow } from './types';

export function listFeedbackComments(feedbackId: number): FeedbackCommentRow[] {
  return db.query(`
    SELECT c.id, c.feedback_id, c.author_id, c.body, c.created_at,
      u.name AS author_name, u.username AS author_username, u.avatar AS author_avatar,
      u.primary_group_id AS author_primary_group_id, pg.name AS author_primary_group
    FROM feedback_comments c
    LEFT JOIN users u ON u.id = c.author_id
    LEFT JOIN groups pg ON pg.id = u.primary_group_id
    WHERE c.feedback_id = ?
    ORDER BY c.created_at ASC
  `).all(feedbackId) as FeedbackCommentRow[];
}

export function createFeedbackComment(feedbackId: number, authorId: number, body: string): FeedbackCommentRow | undefined {
  const trimmed = body.trim();
  if (!trimmed) return undefined;
  const exists = db.query('SELECT 1 FROM feedback WHERE id = ?').get(feedbackId);
  if (!exists) return undefined;
  const res = db.query('INSERT INTO feedback_comments (feedback_id, author_id, body) VALUES (?, ?, ?)').run(feedbackId, authorId, trimmed);
  const id = Number(res.lastInsertRowid);
  const row = db.query(`
    SELECT c.id, c.feedback_id, c.author_id, c.body, c.created_at,
      u.name AS author_name, u.username AS author_username, u.avatar AS author_avatar,
      u.primary_group_id AS author_primary_group_id, pg.name AS author_primary_group
    FROM feedback_comments c
    LEFT JOIN users u ON u.id = c.author_id
    LEFT JOIN groups pg ON pg.id = u.primary_group_id
    WHERE c.id = ?
  `).get(id) as FeedbackCommentRow | undefined;
  return row;
}

export function deleteFeedbackComment(id: number, authorId: number, isAdmin: boolean): { feedbackId: number } | undefined {
  const row = db.query('SELECT author_id, feedback_id FROM feedback_comments WHERE id = ?').get(id) as { author_id: number; feedback_id: number } | undefined;
  if (!row) return undefined;
  if (row.author_id !== authorId && !isAdmin) return undefined;
  const res = db.query('DELETE FROM feedback_comments WHERE id = ?').run(id);
  return res.changes > 0 ? { feedbackId: row.feedback_id } : undefined;
}
