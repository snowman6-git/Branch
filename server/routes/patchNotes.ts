import type { Hono } from 'hono';
import { listPatchNotes, createPatchNote, deletePatchNote } from '../db';
import { createPatchNoteSchema, validate } from '../schemas';
import { requireAuth, requireAdmin } from '../lib/session';

export function registerPatchNoteRoutes(app: Hono) {
  app.get('/api/patch-notes', requireAuth(), (c) => {
    return c.json({ patchNotes: listPatchNotes() });
  });

  app.post('/api/patch-notes', requireAdmin(), async (c) => {
    const uid = c.get('userId')!;
    let raw: unknown;
    try { raw = await c.req.json(); } catch { return c.json({ error: 'JSON 본문이 필요해요.' }, 400); }
    const v = validate(createPatchNoteSchema, raw);
    if (!v.success) return c.json({ error: v.error }, 400);
    const row = createPatchNote(uid, v.data.category, v.data.body);
    if (!row) return c.json({ error: '패치노트를 생성하지 못했어요.' }, 400);
    return c.json({ patchNote: row }, 201);
  });

  app.delete('/api/patch-notes/:id', requireAdmin(), async (c) => {
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id) || id <= 0) return c.json({ error: '잘못된 패치노트 id예요.' }, 400);
    const uid = c.get('userId')!;
    const user = c.get('user');
    const isAdmin = user?.role === '관리자';
    const row = listPatchNotes().find((n) => n.id === id);
    if (!row) return c.json({ error: '패치노트를 찾을 수 없어요.' }, 404);
    if (row.author_id !== uid && !isAdmin) return c.json({ error: '본인이 작성한 패치노트만 삭제할 수 있어요.' }, 403);
    const ok = deletePatchNote(id);
    if (!ok) return c.json({ error: '패치노트를 찾을 수 없어요.' }, 404);
    return c.json({ id, deleted: true });
  });
}
