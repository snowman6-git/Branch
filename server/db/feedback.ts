import { db } from './init';
import type { FeedbackRow } from './types';

export function getFeedbackRow(id: number, viewerId: number): FeedbackRow | undefined {
  return db.query(`
    SELECT f.id, f.author_id, f.body, f.status, f.created_at, f.updated_at,
      u.name AS author_name, u.username AS author_username, u.avatar AS author_avatar,
      u.primary_group_id AS author_primary_group_id, pg.name AS author_primary_group,
      SUM(CASE WHEN v.vote = 'like' THEN 1 ELSE 0 END) AS likes,
      SUM(CASE WHEN v.vote = 'dislike' THEN 1 ELSE 0 END) AS dislikes,
      (SELECT vote FROM feedback_votes fv WHERE fv.feedback_id = f.id AND fv.user_id = ?) AS my_vote
    FROM feedback f
    LEFT JOIN users u ON u.id = f.author_id
    LEFT JOIN groups pg ON pg.id = u.primary_group_id
    LEFT JOIN feedback_votes v ON v.feedback_id = f.id
    WHERE f.id = ?
    GROUP BY f.id
  `).get(viewerId, id) as FeedbackRow | undefined;
}

export function voteFeedback(feedbackId: number, userId: number, vote: 'like' | 'dislike'): FeedbackRow | undefined {
  const exists = db.query('SELECT 1 FROM feedback WHERE id = ?').get(feedbackId);
  if (!exists) return undefined;
  const existing = db.query('SELECT vote FROM feedback_votes WHERE feedback_id = ? AND user_id = ?').get(feedbackId, userId) as { vote: string } | undefined;
  if (existing && existing.vote === vote) {
    db.query('DELETE FROM feedback_votes WHERE feedback_id = ? AND user_id = ?').run(feedbackId, userId);
  } else {
    db.query('INSERT OR REPLACE INTO feedback_votes (feedback_id, user_id, vote) VALUES (?, ?, ?)').run(feedbackId, userId, vote);
  }
  return getFeedbackRow(feedbackId, userId);
}


export function deleteFeedback(id: number): boolean {
  const res = db.query('DELETE FROM feedback WHERE id = ?').run(id);
  return res.changes > 0;
}


export function listFeedback(viewerId: number): FeedbackRow[] {
  return db.query(`
    SELECT f.id, f.author_id, f.body, f.status, f.created_at, f.updated_at,
      u.name AS author_name, u.username AS author_username, u.avatar AS author_avatar,
      u.primary_group_id AS author_primary_group_id, pg.name AS author_primary_group,
      SUM(CASE WHEN v.vote = 'like' THEN 1 ELSE 0 END) AS likes,
      SUM(CASE WHEN v.vote = 'dislike' THEN 1 ELSE 0 END) AS dislikes,
      (SELECT vote FROM feedback_votes fv WHERE fv.feedback_id = f.id AND fv.user_id = ?) AS my_vote
    FROM feedback f
    LEFT JOIN users u ON u.id = f.author_id
    LEFT JOIN groups pg ON pg.id = u.primary_group_id
    LEFT JOIN feedback_votes v ON v.feedback_id = f.id
    GROUP BY f.id
    ORDER BY f.id DESC
    LIMIT 100
  `).all(viewerId) as FeedbackRow[];
}

export function createFeedback(authorId: number, body: string, viewerId?: number): FeedbackRow | undefined {
  const trimmed = body.trim();
  if (!trimmed) return undefined;
  const res = db.query(`
    INSERT INTO feedback (author_id, body) VALUES (?, ?)
  `).run(authorId, trimmed);
  const id = Number(res.lastInsertRowid);
  return getFeedbackRow(id, viewerId ?? authorId);
}

export function updateFeedbackStatus(id: number, status: string, viewerId?: number): FeedbackRow | undefined {
  if (!['unverified', 'done', 'progress', 'pending', 'rejected'].includes(status)) return undefined;
  const res = db.query(`
    UPDATE feedback SET status = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%S','now') || 'Z' WHERE id = ?
  `).run(status, id);
  if (res.changes === 0) return undefined;
  return getFeedbackRow(id, viewerId ?? 0);
}

