import type { Hono } from 'hono';
import { listGroups, listGroupMembers, listUsersForGroups, createGroup, updateGroup, deleteGroup, addGroupMember, removeGroupMember, listPendingUsers, setUserStatus, getGroupById, getUserById } from '../db';
import { createGroupSchema, updateGroupSchema, addMemberSchema, approveUserSchema, validate } from '../schemas';
import { serializeUser } from '../lib/helpers';
import { requireAuth, requireAdmin } from '../lib/session';
import { publishEvent } from '../events';

export function registerGroupRoutes(app: Hono) {
  app.get('/api/groups', requireAuth(), (c) => {
    const groups = listGroups().map((g) => ({ id: g.id, name: g.name }));
    return c.json({ groups });
  });

  app.get('/api/admin/groups', requireAdmin('그룹 관리는 관리자만 가능해요.'), (c) => {
    return c.json({ groups: listGroups() });
  });

  app.get('/api/admin/users', requireAdmin('그룹 관리는 관리자만 가능해요.'), (c) => {
    return c.json({ users: listUsersForGroups() });
  });

  app.get('/api/admin/groups/:id/members', requireAdmin('그룹 관리는 관리자만 가능해요.'), (c) => {
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id) || id <= 0) return c.json({ error: '잘못된 그룹 id예요.' }, 400);
    if (!getGroupById(id)) return c.json({ error: '그룹을 찾을 수 없어요.' }, 404);
    return c.json({ members: listGroupMembers(id) });
  });

  app.post('/api/admin/groups', requireAdmin('그룹 관리는 관리자만 가능해요.'), async (c) => {
    let raw: unknown;
    try { raw = await c.req.json(); } catch { return c.json({ error: 'JSON 본문이 필요해요.' }, 400); }
    const v = validate(createGroupSchema, raw);
    if (!v.success) return c.json({ error: v.error }, 400);
    const result = createGroup(v.data.name);
    if ('error' in result) return c.json({ error: result.error }, result.status as 400 | 409);
    publishEvent('groups');
    return c.json({ group: result.group }, 201);
  });

  app.put('/api/admin/groups/:id', requireAdmin('그룹 관리는 관리자만 가능해요.'), async (c) => {
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id) || id <= 0) return c.json({ error: '잘못된 그룹 id예요.' }, 400);
    let raw: unknown;
    try { raw = await c.req.json(); } catch { return c.json({ error: 'JSON 본문이 필요해요.' }, 400); }
    const v = validate(updateGroupSchema, raw);
    if (!v.success) return c.json({ error: v.error }, 400);
    const group = updateGroup(id, v.data.name);
    if (!group) return c.json({ error: '그룹을 찾을 수 없거나 이름이 중복이에요.' }, 404);
    publishEvent('groups', { groupId: id });
    return c.json({ group });
  });

  app.delete('/api/admin/groups/:id', requireAdmin('그룹 관리는 관리자만 가능해요.'), (c) => {
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id) || id <= 0) return c.json({ error: '잘못된 그룹 id예요.' }, 400);
    const ok = deleteGroup(id);
    if (!ok) return c.json({ error: '그룹을 찾을 수 없어요.' }, 404);
    publishEvent('groups', { groupId: id });
    return c.json({ ok: true });
  });

  app.post('/api/admin/groups/:id/members', requireAdmin('그룹 관리는 관리자만 가능해요.'), async (c) => {
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id) || id <= 0) return c.json({ error: '잘못된 그룹 id예요.' }, 400);
    let raw: unknown;
    try { raw = await c.req.json(); } catch { return c.json({ error: 'JSON 본문이 필요해요.' }, 400); }
    const v = validate(addMemberSchema, raw);
    if (!v.success) return c.json({ error: v.error }, 400);
    const targetId = v.data.userId;
    const target = getUserById(targetId);
    if (!target) return c.json({ error: '사용자를 찾을 수 없어요.' }, 404);
    const existing = getGroupById(id);
    if (!existing) return c.json({ error: '그룹을 찾을 수 없어요.' }, 404);
    addGroupMember(id, targetId);
    publishEvent('groups', { groupId: id });
    return c.json({ ok: true });
  });

  app.delete('/api/admin/groups/:id/members/:userId', requireAdmin('그룹 관리는 관리자만 가능해요.'), (c) => {
    const id = Number(c.req.param('id'));
    const targetId = Number(c.req.param('userId'));
    if (!Number.isInteger(id) || id <= 0) return c.json({ error: '잘못된 그룹 id예요.' }, 400);
    if (!Number.isInteger(targetId) || targetId <= 0) return c.json({ error: '잘못된 사용자 id예요.' }, 400);
    const ok = removeGroupMember(id, targetId);
    if (!ok) return c.json({ error: '멤버를 찾을 수 없어요.' }, 404);
    publishEvent('groups', { groupId: id });
    return c.json({ ok: true });
  });

  app.get('/api/admin/pending-users', requireAdmin('가입 승인은 관리자만 가능해요.'), (c) => {
    const pending = listPendingUsers().map((u) => serializeUser(u));
    return c.json({ users: pending });
  });

  app.post('/api/admin/users/:id/approve', requireAdmin('가입 승인은 관리자만 가능해요.'), async (c) => {
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id) || id <= 0) return c.json({ error: '잘못된 사용자 id예요.' }, 400);
    let raw: unknown = {};
    try { raw = await c.req.json().catch(() => ({})); } catch { raw = {}; }
    const v = validate(approveUserSchema, raw);
    if (!v.success) return c.json({ error: v.error }, 400);
    if (v.data.groupId !== undefined && !getGroupById(v.data.groupId)) {
      return c.json({ error: '그룹을 찾을 수 없어요.' }, 404);
    }
    const updated = setUserStatus(id, 'approved');
    if (!updated) return c.json({ error: '사용자를 찾을 수 없어요.' }, 404);
    if (v.data.groupId !== undefined) addGroupMember(v.data.groupId, id);
    publishEvent('pending');
    publishEvent('users', { userId: id });
    publishEvent('groups', { groupId: v.data.groupId ?? null });
    return c.json({ me: serializeUser(updated) });
  });

  app.post('/api/admin/users/:id/reject', requireAdmin('가입 승인은 관리자만 가능해요.'), (c) => {
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id) || id <= 0) return c.json({ error: '잘못된 사용자 id예요.' }, 400);
    const updated = setUserStatus(id, 'rejected');
    if (!updated) return c.json({ error: '사용자를 찾을 수 없어요.' }, 404);
    publishEvent('pending');
    publishEvent('users', { userId: id });
    return c.json({ me: serializeUser(updated) });
  });
}
