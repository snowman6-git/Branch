import { db } from './init';
import type { UserRow } from './types';
import { getGroupById } from './groups';

export function getUserByUsername(username: string): UserRow | undefined {
  return db.query('SELECT id, username, name, password_hash, role, status, avatar, theme, default_visibility, default_group_mode, default_groups, primary_group_id, created_at FROM users WHERE username = ?')
    .get(username.trim().toLowerCase()) as UserRow | undefined;
}

export function getUserById(id: number): UserRow | undefined {
  return db.query('SELECT id, username, name, password_hash, role, status, avatar, theme, default_visibility, default_group_mode, default_groups, primary_group_id, created_at FROM users WHERE id = ?')
    .get(id) as UserRow | undefined;
}

export function createUser(input: { username: string; name: string; password_hash: string; role?: string; status?: string }): { user: UserRow } | { error: string; status: number } {
  const username = input.username.trim().toLowerCase();
  const name = input.name.trim();
  if (!username) return { error: '아이디가 필요해요.', status: 400 };
  if (!name) return { error: '닉네임이 필요해요.', status: 400 };
  if (!/^[a-z0-9_-]{3,24}$/.test(username)) return { error: '아이디는 3-24자 영문/숫자/_/- 만 가능해요.', status: 400 };
  if (name.length > 40) return { error: '닉네임은 40자 이내로 해주세요.', status: 400 };
  if (getUserByUsername(username)) return { error: '이미 사용 중인 아이디예요.', status: 409 };
  const priorUsers = db.query('SELECT COUNT(*) AS c FROM users').get() as { c: number };
  // 첫 가입 — 관리자 계정 생성 (대부분의 앱이 첫 사용자를 관리자로 부여)
  const isFirst = priorUsers.c === 0;
  const role = isFirst ? '관리자' : (input.role === '관리자' ? '관리자' : '사용자');
  const status = isFirst ? 'approved' : (input.status ?? 'pending');
  const res = db.query(`
    INSERT INTO users (username, name, password_hash, role, status) VALUES (?, ?, ?, ?, ?)
  `).run(username, name, input.password_hash, role, status);
  const userId = Number(res.lastInsertRowid);
  const user = getUserById(userId);
  if (!user) return { error: '가입에 실패했어요.', status: 500 };
  // 첫 사용자 — 기존 미할당 문서를 소유자에게 귀속
  if (priorUsers.c === 0) {
    db.query('UPDATE docs SET author_id = ? WHERE author_id IS NULL').run(userId);
  }
  return { user };
}


export function updateUserAvatar(id: number, avatar: string | null): UserRow | undefined {
  db.query('UPDATE users SET avatar = ? WHERE id = ?').run(avatar, id);
  return getUserById(id);
}

export function updateUserTheme(id: number, theme: string): UserRow | undefined {
  const value = theme === 'light' ? 'light' : theme === 'dark' ? 'dark' : null;
  if (!value) return undefined;
  db.query('UPDATE users SET theme = ? WHERE id = ?').run(value, id);
  return getUserById(id);
}

export function updateUserDefaults(id: number, input: { visibility?: string; groups?: number[] }): UserRow | undefined {
  const row = getUserById(id);
  if (!row) return undefined;
  const nextVisibility = input.visibility ?? row.default_visibility;
  if (!['public', 'password', 'members'].includes(nextVisibility)) return undefined;
  const nextGroups = input.groups ?? JSON.parse(row.default_groups || '[]') as number[];
  const valid = nextGroups.filter((g) => getGroupById(g));
  if (valid.length !== nextGroups.length) return undefined;
  db.query('UPDATE users SET default_visibility = ?, default_groups = ? WHERE id = ?').run(nextVisibility, JSON.stringify(valid), id);
  return getUserById(id);
}

export function setPrimaryGroup(id: number, groupId: number | null): UserRow | undefined {
  const row = getUserById(id);
  if (!row) return undefined;
  if (groupId !== null && !getGroupById(groupId)) return undefined;
  db.query('UPDATE users SET primary_group_id = ? WHERE id = ?').run(groupId, id);
  return getUserById(id);
}

export function updateUserName(id: number, name: string): UserRow | undefined {
  const trimmed = name.trim();
  if (!trimmed) return undefined;
  if (trimmed.length > 40) return undefined;
  db.query('UPDATE users SET name = ? WHERE id = ?').run(trimmed, id);
  return getUserById(id);
}


export function listUsersForGroups(): Array<{ id: number; name: string; username: string; role: string; status: string; avatar: string | null; primaryGroup: string | null }> {
  return db.query(`
    SELECT u.id, u.name, u.username, u.role, u.status, u.avatar, pg.name AS primary_group
    FROM users u
    LEFT JOIN groups pg ON pg.id = u.primary_group_id
    ORDER BY u.name
  `).all() as Array<{ id: number; name: string; username: string; role: string; status: string; avatar: string | null; primary_group: string | null }>;
}

export function updateUserRole(id: number, role: string): UserRow | undefined {
  if (role !== '관리자' && role !== '사용자') return undefined;
  const res = db.query('UPDATE users SET role = ? WHERE id = ?').run(role, id);
  if (res.changes === 0) return undefined;
  return getUserById(id);
}

export function getUserGroups(userId: number): Array<{ id: number; name: string }> {
  return db.query(`
    SELECT g.id, g.name FROM groups g
    JOIN user_groups ug ON ug.group_id = g.id
    WHERE ug.user_id = ?
    ORDER BY g.name
  `).all(userId) as Array<{ id: number; name: string }>;
}

export function listPendingUsers(): UserRow[] {
  return db.query("SELECT id, username, name, password_hash, role, status, avatar, theme, default_visibility, default_group_mode, default_groups, primary_group_id, created_at FROM users WHERE status = 'pending' ORDER BY created_at DESC").all() as UserRow[];
}

export function setUserStatus(id: number, status: string): UserRow | undefined {
  if (status !== 'approved' && status !== 'rejected' && status !== 'pending') return undefined;
  const res = db.query('UPDATE users SET status = ? WHERE id = ?').run(status, id);
  if (res.changes === 0) return undefined;
  return getUserById(id);
}

export function countUsers(): number {
  return (db.query('SELECT COUNT(*) AS c FROM users').get() as { c: number }).c;
}

