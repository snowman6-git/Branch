import { db } from './init';
import type { UserRow, GroupRow, GroupWithMembers } from './types';
import { getUserById } from './users';

export function getUserGroupIds(userId: number): number[] {
  return (db.query('SELECT group_id FROM user_groups WHERE user_id = ?').all(userId) as Array<{ group_id: number }>).map((r) => r.group_id);
}


export function listGroups(): GroupWithMembers[] {
  const groups = db.query('SELECT id, name, created_at FROM groups ORDER BY id DESC').all() as Array<{ id: number; name: string; created_at: string }>;
  return groups.map((g) => {
    const count = db.query('SELECT COUNT(*) AS n FROM user_groups WHERE group_id = ?').get(g.id) as { n: number };
    return {
      id: g.id,
      name: g.name,
      created_at: g.created_at,
      memberCount: count.n,
      members: [],
    };
  });
}

export function listGroupsWithMembers(): GroupWithMembers[] {
  const groups = listGroups();
  for (const g of groups) {
    g.members = listGroupMembers(g.id);
  }
  return groups;
}

export function listGroupMembers(groupId: number): Array<{ userId: number; name: string; username: string; role: string; avatar: string | null; primaryGroup: string | null }> {
  const rows = db.query(`
    SELECT u.id AS user_id, u.name, u.username, u.role, u.avatar, pg.name AS primary_group
    FROM user_groups ug
    JOIN users u ON u.id = ug.user_id
    LEFT JOIN groups pg ON pg.id = u.primary_group_id
    WHERE ug.group_id = ?
    ORDER BY u.name
  `).all(groupId) as Array<{ user_id: number; name: string; username: string; role: string; avatar: string | null; primary_group: string | null }>;
  return rows.map((m) => ({ userId: m.user_id, name: m.name, username: m.username, role: m.role, avatar: m.avatar, primaryGroup: m.primary_group }));
}

export function createGroup(name: string): { group: GroupRow } | { error: string; status: number } {
  const trimmed = name.trim();
  if (!trimmed) return { error: '그룹 이름이 필요해요.', status: 400 };
  if (trimmed.length > 30) return { error: '그룹 이름은 30자 이내로 해주세요.', status: 400 };
  const existing = db.query('SELECT id FROM groups WHERE name = ?').get(trimmed);
  if (existing) return { error: '이미 사용 중인 그룹 이름이에요.', status: 409 };
  const res = db.query('INSERT INTO groups (name) VALUES (?)').run(trimmed);
  const group = db.query('SELECT id, name, created_at FROM groups WHERE id = ?').get(Number(res.lastInsertRowid)) as GroupRow;
  return { group };
}

export function updateGroup(id: number, name: string): GroupRow | undefined {
  const trimmed = name.trim();
  if (!trimmed) return undefined;
  if (trimmed.length > 30) return undefined;
  const dup = db.query('SELECT id FROM groups WHERE name = ? AND id != ?').get(trimmed, id);
  if (dup) return undefined;
  const res = db.query('UPDATE groups SET name = ? WHERE id = ?').run(trimmed, id);
  if (res.changes === 0) return undefined;
  return db.query('SELECT id, name, created_at FROM groups WHERE id = ?').get(id) as GroupRow | undefined;
}

export function deleteGroup(id: number): boolean {
  const res = db.query('DELETE FROM groups WHERE id = ?').run(id);
  return res.changes > 0;
}

// 대표 그룹 자동 동기화 — 유저가 한 그룹만 속한 경우 그 그룹을 대표로 강제 부여,
// 대표 그룹이 현재 목록에 없으면 해제 (멱등)
export function syncPrimaryGroup(userId: number): void {
  const groups = (db.query('SELECT group_id FROM user_groups WHERE user_id = ?').all(userId) as Array<{ group_id: number }>).map((r) => r.group_id);
  const row = getUserById(userId);
  if (!row) return;
  if (groups.length === 1) {
    if (row.primary_group_id !== groups[0]) {
      db.query('UPDATE users SET primary_group_id = ? WHERE id = ?').run(groups[0], userId);
    }
    return;
  }
  if (row.primary_group_id !== null && !groups.includes(row.primary_group_id)) {
    db.query('UPDATE users SET primary_group_id = NULL WHERE id = ?').run(userId);
  }
}

export function addGroupMember(groupId: number, userId: number): boolean {
  const exists = db.query('SELECT 1 FROM user_groups WHERE user_id = ? AND group_id = ?').get(userId, groupId);
  if (exists) return true;
  db.query('INSERT OR IGNORE INTO user_groups (user_id, group_id) VALUES (?, ?)').run(userId, groupId);
  syncPrimaryGroup(userId);
  return true;
}

export function removeGroupMember(groupId: number, userId: number): boolean {
  const res = db.query('DELETE FROM user_groups WHERE user_id = ? AND group_id = ?').run(userId, groupId);
  if (res.changes > 0) syncPrimaryGroup(userId);
  return res.changes > 0;
}

export function getGroupNames(ids: number[]): Array<{ id: number; name: string }> {
  if (ids.length === 0) return [];
  const placeholders = ids.map(() => '?').join(',');
  const rows = db.query(`SELECT id, name FROM groups WHERE id IN (${placeholders})`).all(...ids) as Array<{ id: number; name: string }>;
  const byId = new Map(rows.map((r) => [r.id, r.name]));
  return ids.filter((id) => byId.has(id)).map((id) => ({ id, name: byId.get(id)! }));
}


export function getGroupById(id: number): GroupRow | undefined {
  return db.query('SELECT id, name, created_at FROM groups WHERE id = ?').get(id) as GroupRow | undefined;
}

