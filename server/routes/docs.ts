import type { Hono } from 'hono';
import { getDocById, createDoc, updateDoc, getDocHistory, getHistoryEntry, updateHistoryEntry, recordHistory, getDocRevisions, getRevisionById, getRevisionBeforeId, rollBackDoc, getUserById, deleteDoc, setDocPassword, recordDocView, listDocViewers, countDocViews, countChildren } from '../db';
import { triggerCleanupOnDelete } from '../lib/orphans';
import { lineDiffStructured, capDiffLines } from '../diff';
import { hashPassword, verifyPassword, signDocAuthToken, getSessionSecret } from '../auth';
import { createDocSchema, updateDocSchema, unlockDocSchema, docPasswordSchema, customHistorySchema, updateHistoryEntrySchema, validate } from '../schemas';
import { serialize, isDocLocked, currentUserId, timeAgo, isSecureRequest } from '../lib/helpers';
import { requireAuth, requireAdmin } from '../lib/session';
import { countImages, MAX_IMAGES } from '../lib/uploads';
import { publishEvent } from '../events';

export function serializeHistory(h: any) {
  return {
    id: h.id,
    action: h.action,
    changes: h.changes,
    diff: h.diff ?? null,
    revisionId: h.revision_id ?? null,
    at: h.at,
    timeAgo: timeAgo(h.at),
    user: h.user_name ? { id: h.user_id ?? null, name: h.user_name, username: h.user_username ?? '', avatar: h.user_avatar, primary_group: h.user_primary_group ? { id: h.user_primary_group_id!, name: h.user_primary_group } : null } : null,
  };
}

export function registerDocRoutes(app: Hono) {
  app.get('/api/docs/:id', (c) => {
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id) || id <= 0) return c.json({ error: '잘못된 문서 id예요.' }, 400);
    const row = getDocById(id);
    if (!row) return c.json({ error: '문서를 찾을 수 없어요.' }, 404);
    return c.json({ doc: serialize(row, { locked: isDocLocked(c, row) }) });
  });

  app.post('/api/docs', requireAuth(), async (c) => {
    let raw: unknown;
    try { raw = await c.req.json(); } catch { return c.json({ error: 'JSON 본문이 필요해요.' }, 400); }
    const v = validate(createDocSchema, raw);
    if (!v.success) return c.json({ error: v.error }, 400);
    const { title, parent, type, summary, body: bodyText, visibility, groups, password } = v.data;
    if (bodyText && countImages(bodyText) > MAX_IMAGES) {
      return c.json({ error: `이미지가 너무 많아요 (최대 ${MAX_IMAGES}개).` }, 400);
    }
    const visibilityFinal = visibility ?? 'public';
    if (visibilityFinal === 'password') {
      if (!password || password.length < 4) return c.json({ error: '비밀번호 문서는 4자 이상 비밀번호가 필요해요.' }, 400);
    }
    if (visibilityFinal === 'members' && (!groups || groups.length === 0)) {
      return c.json({ error: '멤버 공개는 그룹을 최소 1개 선택해야 해요.' }, 400);
    }
    const passwordHash = visibilityFinal === 'password' && password ? await hashPassword(password) : null;
    const result = createDoc({ title, parent: parent || null, type, summary, body: bodyText, authorId: currentUserId(c), visibility: visibilityFinal, groups, passwordHash, memo: v.data.memo });
    if ('error' in result) return c.json({ error: result.error }, result.status as 400 | 409);
    publishEvent('docs', { docId: result.doc.id });
    return c.json({ doc: serialize(result.doc) }, 201);
  });

  app.get('/api/docs/:id/history', (c) => {
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id) || id <= 0) return c.json({ error: '잘못된 문서 id예요.' }, 400);
    const row = getDocById(id);
    if (!row) return c.json({ error: '문서를 찾을 수 없어요.' }, 404);
    if (isDocLocked(c, row)) return c.json({ history: [], locked: true });
    const history = getDocHistory(id).map(serializeHistory);
    return c.json({ history });
  });

  app.post('/api/docs/:id/history', requireAuth(), async (c) => {
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id) || id <= 0) return c.json({ error: '잘못된 문서 id예요.' }, 400);
    const uid = c.get('userId')!;
    const row = getDocById(id);
    if (!row) return c.json({ error: '문서를 찾을 수 없어요.' }, 404);
    if (isDocLocked(c, row)) return c.json({ error: '잠긴 문서는 변경 내역을 추가할 수 없어요.' }, 403);
    let raw: unknown;
    try { raw = await c.req.json(); } catch { return c.json({ error: 'JSON 본문이 필요해요.' }, 400); }
    const v = validate(customHistorySchema, raw);
    if (!v.success) return c.json({ error: v.error }, 400);
    recordHistory(id, uid, v.data.action, v.data.changes);
    publishEvent('history', { docId: id });
    return c.json({ history: getDocHistory(id).map(serializeHistory) });
  });

  app.put('/api/docs/:id/history/:historyId', requireAuth(), async (c) => {
    const id = Number(c.req.param('id'));
    const historyId = Number(c.req.param('historyId'));
    if (!Number.isInteger(id) || id <= 0) return c.json({ error: '잘못된 문서 id예요.' }, 400);
    if (!Number.isInteger(historyId) || historyId <= 0) return c.json({ error: '잘못된 이력 id예요.' }, 400);
    const uid = c.get('userId')!;
    const row = getDocById(id);
    if (!row) return c.json({ error: '문서를 찾을 수 없어요.' }, 404);
    const history = getHistoryEntry(historyId);
    if (!history || history.doc_id !== id) return c.json({ error: '이력을 찾을 수 없어요.' }, 404);
    const me = c.get('user');
    const isAdmin = me?.role === '관리자';
    if (history.user_id !== uid && !isAdmin) return c.json({ error: '본인이 기록한 이력만 수정할 수 있어요.' }, 403);
    if (isDocLocked(c, row)) return c.json({ error: '잠긴 문서는 수정할 수 없어요.' }, 403);
    let raw: unknown;
    try { raw = await c.req.json(); } catch { return c.json({ error: 'JSON 본문이 필요해요.' }, 400); }
    const v = validate(updateHistoryEntrySchema, raw);
    if (!v.success) return c.json({ error: v.error }, 400);
    const changed = updateHistoryEntry(historyId, v.data.changes);
    if (!changed) return c.json({ error: '이력을 찾을 수 없어요.' }, 404);
    publishEvent('history', { docId: id });
    return c.json({ history: getDocHistory(id).map(serializeHistory) });
  });

  app.post('/api/docs/:id/rollback', requireAdmin('롤백은 관리자만 가능해요.'), async (c) => {
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id) || id <= 0) return c.json({ error: '잘못된 문서 id예요.' }, 400);
    const uid = c.get('userId')!;
    const row = getDocById(id);
    if (!row) return c.json({ error: '문서를 찾을 수 없어요.' }, 404);
    let raw: unknown;
    try { raw = await c.req.json(); } catch { return c.json({ error: 'JSON 본문이 필요해요.' }, 400); }
    const revisionId = (raw as { revisionId?: unknown })?.revisionId;
    if (typeof revisionId !== 'number' || !Number.isInteger(revisionId) || revisionId <= 0) {
      return c.json({ error: 'revisionId가 필요해요.' }, 400);
    }
    const result = rollBackDoc(id, revisionId, uid);
    if ('error' in result) return c.json({ error: result.error }, result.status as 400 | 404 | 500);
    publishEvent('docs', { docId: id });
    publishEvent('history', { docId: id });
    return c.json({ doc: serialize(result.doc) });
  });

  app.get('/api/docs/:id/revisions', (c) => {
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id) || id <= 0) return c.json({ error: '잘못된 문서 id예요.' }, 400);
    const row = getDocById(id);
    if (!row) return c.json({ error: '문서를 찾을 수 없어요.' }, 404);
    if (isDocLocked(c, row)) return c.json({ revisions: [], locked: true });
    const revs = getDocRevisions(id).map((r) => ({
      id: r.id,
      version: r.version,
      action: r.action,
      changes: r.changes,
      diff: r.diff,
      title: r.title,
      at: r.at,
      timeAgo: timeAgo(r.at),
    }));
    return c.json({ revisions: revs });
  });

  app.get('/api/docs/:id/revisions/:revId/diff', (c) => {
    const docId = Number(c.req.param('id'));
    const revId = Number(c.req.param('revId'));
    if (!Number.isInteger(docId) || docId <= 0 || !Number.isInteger(revId) || revId <= 0) {
      return c.json({ error: '잘못된 문서 id예요.' }, 400);
    }
    const row = getDocById(docId);
    if (!row) return c.json({ error: '문서를 찾을 수 없어요.' }, 404);
    if (isDocLocked(c, row)) return c.json({ error: '문서가 잠겨 있어요.' }, 403);
    const rev = getRevisionById(revId);
    if (!rev || rev.doc_id !== docId) return c.json({ error: '버전을 찾을 수 없어요.' }, 404);
    const prev = getRevisionBeforeId(docId, revId);
    const before = prev ? prev.body : '';
    const after = rev.body;
    const lines = lineDiffStructured(before, after);
    const capped = capDiffLines(lines, 40);
    return c.json({ lines: capped.lines, overflow: capped.overflow, summary: rev.diff ?? null });
  });

  app.post('/api/docs/:id/unlock', async (c) => {
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id) || id <= 0) return c.json({ error: '잘못된 문서 id예요.' }, 400);
    const row = getDocById(id);
    if (!row) return c.json({ error: '문서를 찾을 수 없어요.' }, 404);
    const visibility = row.visibility ?? 'public';
    if (visibility !== 'password') return c.json({ doc: serialize(row) });
    if (!row.password_hash) return c.json({ doc: serialize(row) });
    const uid = c.get('userId');
    if (uid) {
      const user = c.get('user');
      if (user?.role === '관리자') return c.json({ doc: serialize(row) });
    }
    let raw: unknown;
    try { raw = await c.req.json(); } catch { return c.json({ error: 'JSON 본문이 필요해요.' }, 400); }
    const v = validate(unlockDocSchema, raw);
    if (!v.success) return c.json({ error: v.error }, 400);
    const password = v.data.password ?? '';
    if (!(await verifyPassword(password, row.password_hash))) {
      return c.json({ error: '비밀번호가 맞지 않아요.' }, 401);
    }
    const token = signDocAuthToken(id, uid ?? 0, getSessionSecret());
    c.header('Set-Cookie', `doc_auth_${id}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax${isSecureRequest(c) ? '; Secure' : ''}; Max-Age=${60 * 60 * 24 * 30}`);
    publishEvent('docs', { docId: id });
    return c.json({ doc: serialize(row) });
  });

  app.post('/api/docs/:id/password', requireAuth(), async (c) => {
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id) || id <= 0) return c.json({ error: '잘못된 문서 id예요.' }, 400);
    const row = getDocById(id);
    if (!row) return c.json({ error: '문서를 찾을 수 없어요.' }, 404);
    const uid = c.get('userId')!;
    const user = c.get('user')!;
    const isAdmin = user.role === '관리자';
    const isAuthor = row.author_id === uid;
    if (!isAdmin && !isAuthor) return c.json({ error: '이 문서의 비밀번호를 설정할 수 없어요.' }, 403);
    let raw: unknown;
    try { raw = await c.req.json(); } catch { return c.json({ error: 'JSON 본문이 필요해요.' }, 400); }
    const v = validate(docPasswordSchema, raw);
    if (!v.success) return c.json({ error: v.error }, 400);
    const password = (v.data.password ?? '').trim();
    if (password && password.length < 4) return c.json({ error: '비밀번호는 4자 이상이어야 해요.' }, 400);
    // 비번 설정 → password 유형으로 강제 전환 (public ↔ password 간 전환)
    if (password && row.visibility === 'public') {
      updateDoc(id, { visibility: 'password', userId: uid });
    }
    if (!password && row.visibility === 'password') {
      updateDoc(id, { visibility: 'public', userId: uid });
    }
    const updated = setDocPassword(id, password ? await hashPassword(password) : null);
    if (!updated) return c.json({ error: '비밀번호 설정에 실패했어요.' }, 500);
    // 설정자인 경우(누구든) 본인을 해금시킨다
    const token = signDocAuthToken(id, uid, getSessionSecret());
    c.header('Set-Cookie', `doc_auth_${id}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax${isSecureRequest(c) ? '; Secure' : ''}; Max-Age=${60 * 60 * 24 * 30}`);
    return c.json({ doc: serialize(updated) });
  });

  app.delete('/api/docs/:id/password', requireAuth(), (c) => {
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id) || id <= 0) return c.json({ error: '잘못된 문서 id예요.' }, 400);
    const row = getDocById(id);
    if (!row) return c.json({ error: '문서를 찾을 수 없어요.' }, 404);
    const uid = c.get('userId')!;
    const user = c.get('user')!;
    const isAdmin = user.role === '관리자';
    const isAuthor = row.author_id === uid;
    if (!isAdmin && !isAuthor) return c.json({ error: '이 문서의 비밀번호를 삭제할 수 없어요.' }, 403);
    if (row.visibility === 'password') {
      updateDoc(id, { visibility: 'public', userId: uid });
    }
    const updated = setDocPassword(id, null);
    if (!updated) return c.json({ error: '비밀번호 삭제에 실패했어요.' }, 500);
    const token = signDocAuthToken(id, uid, getSessionSecret());
    c.header('Set-Cookie', `doc_auth_${id}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax${isSecureRequest(c) ? '; Secure' : ''}; Max-Age=${60 * 60 * 24 * 30}`);
    return c.json({ doc: serialize(updated) });
  });

  app.delete('/api/docs/:id', requireAuth(), (c) => {
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id) || id <= 0) return c.json({ error: '잘못된 문서 id예요.' }, 400);
    const uid = c.get('userId')!;
    const user = c.get('user');
    const row = getDocById(id);
    if (!row) return c.json({ error: '문서를 찾을 수 없어요.' }, 404);
    const isAdmin = user?.role === '관리자';
    if (row.author_id !== uid && !isAdmin) return c.json({ error: '본인이 작성한 문서만 삭제할 수 있어요.' }, 403);
    const childCount = countChildren(id);
    if (childCount > 0) return c.json({ error: `하위 문서가 ${childCount}개 있어요. 먼저 삭제하거나 이동하세요.`, children: childCount }, 409);
    const ok = deleteDoc(id);
    if (!ok) return c.json({ error: '문서 삭제에 실패했어요.' }, 500);
    try { triggerCleanupOnDelete(); } catch { /* 정리 실패는 무시 */ }
    return c.json({ ok: true });
  });

  app.put('/api/docs/:id', requireAuth(), async (c) => {
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id) || id <= 0) return c.json({ error: '잘못된 문서 id예요.' }, 400);
    const uid = c.get('userId')!;
    const user = c.get('user');
    const existing = getDocById(id);
    if (!existing) return c.json({ error: '문서를 찾을 수 없어요.' }, 404);
    const isAdmin = user?.role === '관리자';
    if (existing.author_id !== uid && !isAdmin) return c.json({ error: '본인이 작성한 문서만 수정할 수 있어요.' }, 403);
    let raw: unknown;
    try { raw = await c.req.json(); } catch { return c.json({ error: 'JSON 본문이 필요해요.' }, 400); }
    const v = validate(updateDocSchema, raw);
    if (!v.success) return c.json({ error: v.error }, 400);

    // 새 비밀번호가 주어졌으면 해시해 updateDoc에 넘김
    let passwordHash: string | null | undefined = undefined;
    if (v.data.visibility !== undefined && v.data.visibility === 'password') {
      const pw = (v.data.password ?? '').trim();
      if (pw) {
        if (pw.length < 4) return c.json({ error: '비밀번호는 4자 이상이어야 해요.' }, 400);
        passwordHash = await hashPassword(pw);
      }
    }

    // 이미지 수 재계산 — body 미제공 시 현재 본문 기준
    let imageBody = v.data.body;
    if (imageBody === undefined) {
      const row = getDocById(id);
      imageBody = row?.body ?? '';
    }
    if (countImages(imageBody) > MAX_IMAGES) {
      return c.json({ error: `이미지가 너무 많아요 (최대 ${MAX_IMAGES}개).` }, 400);
    }

    // 동시 수정 낙관적 잠금 — 저장 시점의 current version이 expectedVersion과 다르면 충돌
    const current = getDocById(id);
    if (!current) return c.json({ error: '문서를 찾을 수 없어요.' }, 404);
    if (v.data.expectedVersion !== undefined && v.data.expectedVersion !== current.version) {
      return c.json({
        error: '다른 사람이 먼저 수정했어요.',
        conflict: true,
        doc: serialize(current),
      }, 409);
    }

    const result = updateDoc(id, {
      title: v.data.title,
      summary: v.data.summary,
      body: v.data.body,
      visibility: v.data.visibility,
      groups: v.data.groups,
      userId: currentUserId(c),
      passwordHash,
      memo: v.data.memo,
    });
    if ('error' in result) return c.json({ error: result.error }, result.status as 400 | 404 | 409);
    publishEvent('docs', { docId: id });
    return c.json({ doc: serialize(result.doc) });
  });

  app.get('/api/docs/:id/viewers', (c) => {
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id) || id <= 0) return c.json({ error: '잘못된 문서 id예요.' }, 400);
    const row = getDocById(id);
    if (!row) return c.json({ error: '문서를 찾을 수 없어요.' }, 404);
    const locked = isDocLocked(c, row);
    // 잠긴 문서 — 뷰어 목록은 숨김 (볼 수 없음)
    if (locked) return c.json({ viewers: [], count: 0, locked: true });
    const viewers = listDocViewers(id, 20);
    const count = countDocViews(id);
    return c.json({ viewers, count });
  });

  app.post('/api/docs/:id/view', (c) => {
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id) || id <= 0) return c.json({ error: '잘못된 문서 id예요.' }, 400);
    const uid = currentUserId(c);
    const row = getDocById(id);
    if (!row) return c.json({ error: '문서를 찾을 수 없어요.' }, 404);
    // 로그인 유저 — 문서 열람 기록 (유니크 — 같은 유저가 같은 문서를 여러 번 봐도 1회)
    // 잠긴 문서 — 문서를 볼 수 없으므로 기록 없음 (게스트도 기록 없음)
    if (uid && !isDocLocked(c, row)) {
      recordDocView(id, uid);
    }
    const fresh = getDocById(id)!;
    return c.json({ doc: serialize(fresh, { locked: isDocLocked(c, fresh) }) });
  });
}
