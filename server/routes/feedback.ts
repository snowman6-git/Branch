import type { Hono } from 'hono';
import { listFeedback, createFeedback, updateFeedbackStatus, voteFeedback, deleteFeedback, getFeedbackRow } from '../db';
import { createFeedbackSchema, updateFeedbackStatusSchema, feedbackVoteSchema, validate } from '../schemas';
import { requireAuth, requireAdmin } from '../lib/session';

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
