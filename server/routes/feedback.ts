import type { Hono } from 'hono';
import { listFeedback, createFeedback, updateFeedbackStatus, voteFeedback, deleteFeedback, getFeedbackRow, listFeedbackComments, createFeedbackComment, deleteFeedbackComment, createNotification, getUserById } from '../db';
import { createFeedbackSchema, updateFeedbackStatusSchema, feedbackVoteSchema, createFeedbackCommentSchema, validate } from '../schemas';
import { requireAuth, requireAdmin } from '../lib/session';
import { publishEvent } from '../events';

// 피드백 알림 — 본인 피드백 변경/댓글 시 생성 (자기 자신에게는 알리지 않음)
function notifyFeedbackChange(feedbackId: number, actorId: number, type: 'feedback_status' | 'feedback_comment', body: string) {
  const feedback = getFeedbackRow(feedbackId, actorId);
  if (!feedback) return;
  if (feedback.author_id === actorId) return; // 자기 피드백 자기 행위 — 알림 불가
  const actor = getUserById(actorId);
  const actorName = actor?.name ?? null;
  const notif = createNotification(feedback.author_id, type, body, actorId, actorName, feedbackId);
  if (notif) publishEvent('notification', { notification: notif });
}

export function registerFeedbackRoutes(app: Hono) {
  app.get('/api/feedback', requireAuth(), (c) => {
    return c.json({ feedback: listFeedback(c.get('userId')!) });
  });

  app.post('/api/feedback', requireAuth(), async (c) => {
    const uid = c.get('userId')!;
    let raw: unknown;
    try { raw = await c.req.json(); } catch { return c.json({ error: 'JSON 본문이 필요해요.' }, 400); }
    const v = validate(createFeedbackSchema, raw);
    if (!v.success) return c.json({ error: v.error }, 400);
    const row = createFeedback(uid, v.data.body, uid);
    if (!row) return c.json({ error: '피드백을 생성하지 못했어요.' }, 400);
    return c.json({ feedback: row }, 201);
  });

  app.patch('/api/feedback/:id', requireAdmin('상태 변경은 관리자만 가능해요.'), async (c) => {
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id) || id <= 0) return c.json({ error: '잘못된 피드백 id예요.' }, 400);
    const uid = c.get('userId')!;
    let raw: unknown;
    try { raw = await c.req.json(); } catch { return c.json({ error: 'JSON 본문이 필요해요.' }, 400); }
    const v = validate(updateFeedbackStatusSchema, raw);
    if (!v.success) return c.json({ error: v.error }, 400);
    const row = updateFeedbackStatus(id, v.data.status, uid);
    if (!row) return c.json({ error: '피드백을 찾을 수 없어요.' }, 404);
    publishEvent('feedback', { feedbackId: id });
    const statusLabel: Record<string, string> = { unverified: '미확인', done: '완료', progress: '진행', pending: '보류', rejected: '거절' };
    notifyFeedbackChange(id, uid, 'feedback_status', `내 피드백 상태 변경: '${statusLabel[v.data.status] ?? v.data.status}'`);
    return c.json({ feedback: row });
  });

  app.delete('/api/feedback/:id', requireAuth(), async (c) => {
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id) || id <= 0) return c.json({ error: '잘못된 피드백 id예요.' }, 400);
    const uid = c.get('userId')!;
    const row = getFeedbackRow(id, uid);
    if (!row) return c.json({ error: '피드백을 찾을 수 없어요.' }, 404);
    const user = c.get('user');
    const isAdmin = user?.role === '관리자';
    if (row.author_id !== uid && !isAdmin) return c.json({ error: '본인이 작성한 피드백만 삭제할 수 있어요.' }, 403);
    const ok = deleteFeedback(id);
    if (!ok) return c.json({ error: '피드백을 찾을 수 없어요.' }, 404);
    return c.json({ id, deleted: true });
  });

  app.get('/api/feedback/:id/comments', requireAuth(), (c) => {
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id) || id <= 0) return c.json({ error: '잘못된 피드백 id예요.' }, 400);
    return c.json({ comments: listFeedbackComments(id) });
  });

  app.post('/api/feedback/:id/comments', requireAuth(), async (c) => {
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id) || id <= 0) return c.json({ error: '잘못된 피드백 id예요.' }, 400);
    const uid = c.get('userId')!;
    let raw: unknown;
    try { raw = await c.req.json(); } catch { return c.json({ error: 'JSON 본문이 필요해요.' }, 400); }
    const v = validate(createFeedbackCommentSchema, raw);
    if (!v.success) return c.json({ error: v.error }, 400);
    const row = createFeedbackComment(id, uid, v.data.body);
    if (!row) return c.json({ error: '피드백을 찾을 수 없어요.' }, 404);
    publishEvent('feedback', { feedbackId: id });
    notifyFeedbackChange(id, uid, 'feedback_comment', `${row.author_name}님이 회신했어요`);
    return c.json({ comment: row }, 201);
  });

  app.delete('/api/feedback/comments/:commentId', requireAuth(), (c) => {
    const commentId = Number(c.req.param('commentId'));
    if (!Number.isInteger(commentId) || commentId <= 0) return c.json({ error: '잘못된 댓글 id예요.' }, 400);
    const uid = c.get('userId')!;
    const user = c.get('user');
    const isAdmin = user?.role === '관리자';
    const result = deleteFeedbackComment(commentId, uid, isAdmin);
    if (!result) return c.json({ error: '댓글을 찾을 수 없어요.' }, 404);
    publishEvent('feedback', { feedbackId: result.feedbackId });
    return c.json({ id: commentId, deleted: true });
  });

  app.post('/api/feedback/:id/vote', requireAuth(), async (c) => {
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id) || id <= 0) return c.json({ error: '잘못된 피드백 id예요.' }, 400);
    const uid = c.get('userId')!;
    let raw: unknown;
    try { raw = await c.req.json(); } catch { return c.json({ error: 'JSON 본문이 필요해요.' }, 400); }
    const v = validate(feedbackVoteSchema, raw);
    if (!v.success) return c.json({ error: v.error }, 400);
    const row = voteFeedback(id, uid, v.data.vote);
    if (!row) return c.json({ error: '피드백을 찾을 수 없어요.' }, 404);
    return c.json({ feedback: row });
  });
}
