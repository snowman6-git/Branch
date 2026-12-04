import { Database } from 'bun:sqlite';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { hasZalgo } from '../src/lib/text';
import { lineDiff } from './diff';

const ROOT = resolve(import.meta.dir, '..');

export type DocType = '루트' | '브랜치' | '포크';

export interface DocRow {
  id: number;
  title: string;
  type: DocType;
  parent_id: number | null;
  parent_title: string | null;
  depth: number;
  summary: string;
  body: string;
  views: number;
  author: string;
  author_id: number | null;
  author_name: string | null;
  password_hash: string | null;
  visibility: string;
  version: number;
  updated_at: string;
  created_at: string;
}

export interface UserRow {
  id: number;
  username: string;
  name: string;
  password_hash: string;
  role: string;
  status: string;
  avatar: string | null;
  theme: string;
  default_visibility: string;
  default_group_mode: string;
  default_groups: string;
  primary_group_id: number | null;
  created_at: string;
}

export interface HistoryRow {
  id: number;
  doc_id: number;
  user_id: number | null;
  user_name: string | null;
  user_username: string | null;
  user_avatar: string | null;
  user_primary_group_id: number | null;
  user_primary_group: string | null;
  action: string;
  changes: string;
  diff: string | null;
  revision_id: number | null;
  at: string;
}

const DB_PATH = resolve(ROOT, 'data/branch-wiki.db');

mkdirSync(resolve(ROOT, 'data'), { recursive: true });

export const db = new Database(DB_PATH);
db.exec('PRAGMA journal_mode = WAL');
db.exec('PRAGMA foreign_keys = ON');
db.exec(`
  CREATE TABLE IF NOT EXISTS docs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL UNIQUE,
    type TEXT NOT NULL CHECK (type IN ('루트','브랜치','포크')),
    parent_id INTEGER REFERENCES docs(id),
    depth INTEGER NOT NULL DEFAULT 1,
    summary TEXT NOT NULL DEFAULT '',
    body TEXT NOT NULL DEFAULT '',
    views INTEGER NOT NULL DEFAULT 0,
    author TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S','now') || 'Z'),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S','now') || 'Z')
  )
`);

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S','now') || 'Z')
  )
`);

// author_id 마이그레이션 (기존 DB)
const docCols = db.query('PRAGMA table_info(docs)').all() as Array<{ name: string }>;
if (!docCols.some((c) => c.name === 'author_id')) {
  db.exec('ALTER TABLE docs ADD COLUMN author_id INTEGER REFERENCES users(id)');
}

// version 컬럼 마이그레이션 — 동시 수정 낙관적 잠금용 (반환 시점 1로 시작)
const docColsAfter = db.query('PRAGMA table_info(docs)').all() as Array<{ name: string }>;
if (!docColsAfter.some((c) => c.name === 'version')) {
  db.exec('ALTER TABLE docs ADD COLUMN version INTEGER NOT NULL DEFAULT 1');
}

db.exec(`
  CREATE TABLE IF NOT EXISTS doc_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    doc_id INTEGER NOT NULL REFERENCES docs(id) ON DELETE CASCADE,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    action TEXT NOT NULL,
    changes TEXT NOT NULL,
    diff TEXT,
    at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S','now') || 'Z')
  )
`);

// diff + revision_id 컬럼 마이그레이션 — 기존 DB
const histCols = db.query('PRAGMA table_info(doc_history)').all() as Array<{ name: string }>;
if (!histCols.some((c) => c.name === 'diff')) {
  db.exec('ALTER TABLE doc_history ADD COLUMN diff TEXT');
}
if (!histCols.some((c) => c.name === 'revision_id')) {
  db.exec('ALTER TABLE doc_history ADD COLUMN revision_id INTEGER');
}

// doc_revisions — 롤백용 스냅샷
db.exec(`
  CREATE TABLE IF NOT EXISTS doc_revisions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    doc_id INTEGER NOT NULL REFERENCES docs(id) ON DELETE CASCADE,
    version INTEGER NOT NULL,
    title TEXT NOT NULL,
    summary TEXT NOT NULL,
    body TEXT NOT NULL,
    visibility TEXT NOT NULL,
    password_hash TEXT,
    author_id INTEGER,
    groups_json TEXT NOT NULL DEFAULT '[]',
    action TEXT NOT NULL,
    changes TEXT NOT NULL,
    diff TEXT,
    at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S','now') || 'Z')
  )
`);

// users 마이그레이션 (role, avatar 추가)
const userCols = db.query('PRAGMA table_info(users)').all() as Array<{ name: string }>;
if (!userCols.some((c) => c.name === 'role')) {
  db.exec("ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT '사용자'");
}
if (!userCols.some((c) => c.name === 'avatar')) {
  db.exec('ALTER TABLE users ADD COLUMN avatar TEXT');
}

// docs 비밀번호 마이그레이션
if (!docCols.some((c) => c.name === 'password_hash')) {
  db.exec('ALTER TABLE docs ADD COLUMN password_hash TEXT');
}

// users 승인 상태 마이그레이션 — 기존 사용자(관리자 계정)는 approved
const userColsStatus = db.query('PRAGMA table_info(users)').all() as Array<{ name: string }>;
if (!userColsStatus.some((c) => c.name === 'status')) {
  db.exec("ALTER TABLE users ADD COLUMN status TEXT NOT NULL DEFAULT 'approved'");
}

// users 테마 설정 마이그레이션
const userColsTheme = db.query('PRAGMA table_info(users)').all() as Array<{ name: string }>;
if (!userColsTheme.some((c) => c.name === 'theme')) {
  db.exec("ALTER TABLE users ADD COLUMN theme TEXT NOT NULL DEFAULT 'dark'");
}

// users 새 문서 기본값 마이그레이션 — 기본 공개 유형 + 멤버 문서 그룹 기본값
const userColsDefaults = db.query('PRAGMA table_info(users)').all() as Array<{ name: string }>;
if (!userColsDefaults.some((c) => c.name === 'default_visibility')) {
  db.exec("ALTER TABLE users ADD COLUMN default_visibility TEXT NOT NULL DEFAULT 'public'");
}
if (!userColsDefaults.some((c) => c.name === 'default_group_mode')) {
  db.exec("ALTER TABLE users ADD COLUMN default_group_mode TEXT NOT NULL DEFAULT 'mine'");
}

// users 새 문서 기본 그룹 선택 마이그레이션 — default_groups(JSON 배열)
const userColsGroups = db.query('PRAGMA table_info(users)').all() as Array<{ name: string }>;
if (!userColsGroups.some((c) => c.name === 'default_groups')) {
  db.exec("ALTER TABLE users ADD COLUMN default_groups TEXT NOT NULL DEFAULT '[]'");
  // default_group_mode='mine'(기존) → 멤버십 그룹으로 이전
  const mine = db.query("SELECT id, default_group_mode FROM users WHERE default_group_mode = 'mine'").all() as Array<{ id: number; default_group_mode: string }>;
  for (const u of mine) {
    const ids = (db.query('SELECT group_id FROM user_groups WHERE user_id = ?').all(u.id) as Array<{ group_id: number }>).map((r) => r.group_id);
    db.query('UPDATE users SET default_groups = ? WHERE id = ?').run(JSON.stringify(ids), u.id);
  }
}

// users 대표 그룹 마이그레이션
const userColsPrimary = db.query('PRAGMA table_info(users)').all() as Array<{ name: string }>;
if (!userColsPrimary.some((c) => c.name === 'primary_group_id')) {
  db.exec('ALTER TABLE users ADD COLUMN primary_group_id INTEGER REFERENCES groups(id) ON DELETE SET NULL');
}

// 대표 그룹 자동 부여 백필 — 그룹 1개만 속한 유저는 자동으로 대표 그룹으로 지정 (멱등)
const oneGroupUsers = db.query(`
  SELECT u.id FROM users u
  WHERE u.id IN (SELECT user_id FROM user_groups GROUP BY user_id HAVING COUNT(*) = 1)
`).all() as Array<{ id: number }>;
for (const u of oneGroupUsers) {
  const gid = (db.query('SELECT group_id FROM user_groups WHERE user_id = ?').all(u.id) as Array<{ group_id: number }>)[0]?.group_id;
  if (gid != null) {
    db.query('UPDATE users SET primary_group_id = ? WHERE id = ? AND (primary_group_id IS NULL OR primary_group_id != ?)').run(gid, u.id, gid);
  }
}


// rate limit 설정 테이블
db.exec(`
  CREATE TABLE IF NOT EXISTS rate_limit_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    config TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S','now') || 'Z')
  )
`);

// 트래픽 통계 — 누적/오늘/고유 IP를 메모리가 아닌 DB에 영속화 (재시작에도 유지)
db.exec(`
  CREATE TABLE IF NOT EXISTS traffic_stats (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    total_requests INTEGER NOT NULL DEFAULT 0,
    total_bytes INTEGER NOT NULL DEFAULT 0,
    today_key TEXT NOT NULL DEFAULT '',
    today_requests INTEGER NOT NULL DEFAULT 0,
    today_bytes INTEGER NOT NULL DEFAULT 0,
    lifetime_ips TEXT NOT NULL DEFAULT '{}',
    today_ips TEXT NOT NULL DEFAULT '{}',
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S','now') || 'Z')
  )
`);

// patch_notes 테이블
db.exec(`
  CREATE TABLE IF NOT EXISTS patch_notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    author_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    category TEXT NOT NULL DEFAULT 'feature' CHECK (category IN ('bug','feature','security','optimization')),
    body TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S','now') || 'Z'),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S','now') || 'Z')
  )
`);

// announcements 테이블 — 전역 배너 공지 (상단 배너 + 패치노트 섹션 pinned)
db.exec(`
  CREATE TABLE IF NOT EXISTS announcements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    author_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    body TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S','now') || 'Z'),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S','now') || 'Z'),
    deleted_at TEXT
  )
`);

// feedback 테이블
db.exec(`
  CREATE TABLE IF NOT EXISTS feedback (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    author_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    body TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'unverified' CHECK (status IN ('unverified','done','progress','pending','rejected')),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S','now') || 'Z'),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S','now') || 'Z')
  )
`);

// feedback 상태 이전 — 기존 progress/pending/done → 미확인/완료/진행/보류/거절 중 CHECK 확장
const _feedbackTbl = db.query("SELECT sql FROM sqlite_master WHERE type='table' AND name='feedback'").get() as { sql: string } | undefined;
if (_feedbackTbl && !_feedbackTbl.sql.includes('unverified')) {
  db.exec(`
    CREATE TABLE feedback_new (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      author_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      body TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'unverified' CHECK (status IN ('unverified','done','progress','pending','rejected')),
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S','now') || 'Z'),
      updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S','now') || 'Z')
    );
    INSERT INTO feedback_new (id, author_id, body, status, created_at, updated_at) SELECT id, author_id, body, status, created_at, updated_at FROM feedback;
    DROP TABLE feedback;
    ALTER TABLE feedback_new RENAME TO feedback;
  `);
}


db.exec(`
  CREATE TABLE IF NOT EXISTS feedback_votes (
    feedback_id INTEGER NOT NULL REFERENCES feedback(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    vote TEXT NOT NULL CHECK (vote IN ('like','dislike')),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S','now') || 'Z'),
    PRIMARY KEY (feedback_id, user_id)
  )
`);

db.exec(`
  CREATE TABLE IF NOT EXISTS sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S','now') || 'Z'),
    expires_at TEXT NOT NULL
  )
`);

// docs 공개 유형 마이그레이션
if (!docCols.some((c) => c.name === 'visibility')) {
  db.exec("ALTER TABLE docs ADD COLUMN visibility TEXT NOT NULL DEFAULT 'public'");
}
// 비밀번호가 있는 기존 문서는 password 유형으로 (visibility가 public으로 표시된 경우)
db.query("UPDATE docs SET visibility = 'password' WHERE password_hash IS NOT NULL AND visibility = 'public'").run();

db.exec(`
  CREATE TABLE IF NOT EXISTS doc_groups (
    doc_id INTEGER NOT NULL REFERENCES docs(id) ON DELETE CASCADE,
    group_id INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    PRIMARY KEY (doc_id, group_id)
  )
`);

// groups 테이블
db.exec(`
  CREATE TABLE IF NOT EXISTS groups (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE COLLATE NOCASE,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S','now') || 'Z')
  )
`);
db.exec(`
  CREATE TABLE IF NOT EXISTS user_groups (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    group_id INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    joined_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S','now') || 'Z'),
    PRIMARY KEY (user_id, group_id)
  )
`);

export function listDocs(): DocRow[] {
  return db.query(`
    SELECT d.id, d.title, d.type, d.parent_id, p.title AS parent_title, d.depth,
           d.summary, d.body, d.views, d.author, d.author_id, u.name AS author_name, d.password_hash, d.visibility, d.version, d.updated_at, d.created_at
    FROM docs d
    LEFT JOIN docs p ON p.id = d.parent_id
    LEFT JOIN users u ON u.id = d.author_id
    ORDER BY d.created_at DESC, d.id DESC
  `).all() as DocRow[];
}

export function getDocById(id: number): DocRow | undefined {
  return db.query(`
    SELECT d.id, d.title, d.type, d.parent_id, p.title AS parent_title, d.depth,
           d.summary, d.body, d.views, d.author, d.author_id, u.name AS author_name, d.password_hash, d.visibility, d.version, d.updated_at, d.created_at
    FROM docs d
    LEFT JOIN docs p ON p.id = d.parent_id
    LEFT JOIN users u ON u.id = d.author_id
    WHERE d.id = ?
  `).get(id) as DocRow | undefined;
}

export function getDocByTitle(title: string): DocRow | undefined {
  return db.query(`
    SELECT d.id, d.title, d.type, d.parent_id, p.title AS parent_title, d.depth,
           d.summary, d.body, d.views, d.author, d.author_id, u.name AS author_name, d.password_hash, d.visibility, d.version, d.updated_at, d.created_at
    FROM docs d
    LEFT JOIN docs p ON p.id = d.parent_id
    LEFT JOIN users u ON u.id = d.author_id
    WHERE d.title = ?
  `).get(title) as DocRow | undefined;
}

export function createDoc(input: { title: string; parent?: string | null; type?: DocType; summary?: string; body?: string; authorId?: number | null; visibility?: string; groups?: number[]; passwordHash?: string | null; memo?: string }): { doc: DocRow } | { error: string; status: number } {
  const title = input.title.trim();
  const visibility = input.visibility ?? 'public';
  if (visibility !== 'public' && visibility !== 'password' && visibility !== 'members') {
    return { error: '지원하지 않는 공개 유형이에요.', status: 400 };
  }
  if (visibility === 'password' && !input.passwordHash) {
    return { error: '비밀번호 문서는 비밀번호가 필요해요.', status: 400 };
  }
  let groupIds: number[] = [];
  if (visibility === 'members') {
    groupIds = (input.groups ?? []).filter((g) => Number.isInteger(g) && g > 0);
    if (groupIds.length === 0) return { error: '멤버 공개는 그룹을 최소 1개 선택해야 해요.', status: 400 };
    const existing = db.query('SELECT id FROM groups WHERE id IN (' + groupIds.map(() => '?').join(',') + ')').all(...groupIds) as Array<{ id: number }>;
    if (existing.length !== groupIds.length) return { error: '선택한 그룹이 없습니다.', status: 400 };
  }
  if (!title) return { error: '제목이 필요해요.', status: 400 };
  if (hasZalgo(title)) return { error: '이 제목은 조합 기호가 너무 많아요 (Zalgo?) — 깨끗한 제목을 입력해 주세요.', status: 400 };

  const parent = input.parent ? getDocByTitle(input.parent) : null;
  if (input.parent && !parent) return { error: '상위문서를 찾을 수 없어요.', status: 400 };
  if (parent && parent.title === title) return { error: '제목과 같은 문서를 상위문서로 둘 수 없어요.', status: 400 };

  let type: DocType;
  if (input.type) {
    if (input.type !== '루트' && input.type !== '브랜치' && input.type !== '포크') {
      return { error: '잘못된 문서 타입이에요.', status: 400 };
    }
    type = input.type;
  } else {
    type = parent ? '브랜치' : '루트';
  }

  if (getDocByTitle(title)) return { error: '같은 제목의 문서가 이미 있어요.', status: 409 };

  const depth = parent ? parent.depth + 1 : 1;
  const authorName = input.authorId != null ? (getUserById(input.authorId)?.name ?? '사용자') : '사용자';
  const passwordHash = visibility === 'password' ? input.passwordHash! : null;
  const res = db.query(`
    INSERT INTO docs (title, type, parent_id, depth, summary, body, views, author, author_id, password_hash, visibility, updated_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?,
      strftime('%Y-%m-%dT%H:%M:%S','now') || 'Z', strftime('%Y-%m-%dT%H:%M:%S','now') || 'Z')
  `).run(title, type, parent?.id ?? null, depth, input.summary ?? '', input.body ?? '', authorName, input.authorId ?? null, passwordHash, visibility);

  const docId = Number(res.lastInsertRowid);
  if (groupIds.length > 0) {
    const insertGroup = db.prepare('INSERT OR IGNORE INTO doc_groups (doc_id, group_id) VALUES (?, ?)');
    for (const gid of groupIds) insertGroup.run(docId, gid);
  }
  const memo = input.memo?.trim();
  const changes = memo || '문서 생성';
  const newDoc = getDocById(docId);
  if (newDoc) {
    const newGroups = visibility === 'members' ? groupIds : [];
    const revId = recordRevision(docId, { title: newDoc.title, summary: newDoc.summary, body: newDoc.body, visibility: newDoc.visibility, passwordHash: newDoc.password_hash, authorId: newDoc.author_id, groups: newGroups, action: '생성', changes, diff: null });
    recordHistory(docId, input.authorId ?? null, '생성', changes, null, revId);
  }
  const doc = newDoc;
  if (!doc) return { error: '문서 생성에 실패했어요.', status: 500 };
  return { doc };
}

export function updateDoc(id: number, input: { title?: string; summary?: string; body?: string; userId?: number | null; visibility?: string; groups?: number[]; passwordHash?: string | null; memo?: string }): { doc: DocRow } | { error: string; status: number } {
  const row = getDocById(id);
  if (!row) return { error: '문서를 찾을 수 없어요.', status: 404 };
  const title = input.title !== undefined ? input.title.trim() : row.title;
  if (!title) return { error: '제목이 필요해요.', status: 400 };
  if (hasZalgo(title)) return { error: '이 제목은 조합 기호가 너무 많아요 (Zalgo?) — 깨끗한 제목을 입력해 주세요.', status: 400 };
  const dup = getDocByTitle(title);
  if (dup && dup.id !== id) return { error: '같은 제목의 문서가 이미 있어요.', status: 409 };
  const summary = input.summary !== undefined ? input.summary : row.summary;
  const body = input.body !== undefined ? input.body : row.body;
  const visibility = input.visibility !== undefined ? input.visibility : row.visibility;
  if (visibility !== 'public' && visibility !== 'password' && visibility !== 'members') {
    return { error: '지원하지 않는 공개 유형이에요.', status: 400 };
  }

  // 비밀번호 동기화 — visibility가 넘어오면 hash 상태가 된다.
  // undefined = 변경 없음, null = 해제, string = 새 해시
  let newHash: string | null | undefined = undefined;
  if (input.visibility !== undefined) {
    if (visibility === 'password') {
      if (input.passwordHash !== undefined) newHash = input.passwordHash;
      else if (row.password_hash) newHash = row.password_hash; // 기존 유지
      else return { error: '비밀번호 문서는 4자 이상 비밀번호가 필요해요.', status: 400 };
    } else {
      newHash = null; // 공개/멤버공개면 해시 폐기
    }
  } else if (input.passwordHash !== undefined) {
    newHash = visibility === 'password' ? input.passwordHash : null;
  }

  const changes: string[] = [];
  if (input.title !== undefined && title !== row.title) changes.push('제목 수정');
  if (input.summary !== undefined && summary !== row.summary) changes.push('요약 수정');
  if (input.body !== undefined && body !== row.body) {
    changes.push(row.body.trim() ? '본문 수정' : '본문 추가');
  }
  if (input.visibility !== undefined && visibility !== row.visibility) changes.push('공개 유형 변경');
  if (newHash !== undefined && newHash !== row.password_hash) {
    changes.push(newHash ? (row.password_hash ? '비밀번호 변경' : '비밀번호 설정') : '비밀번호 해제');
  }

  // 동시 수정 낙관적 잠금 — 매 update마다 version 증가
  if (newHash !== undefined) {
    db.query(`
      UPDATE docs SET title = ?, summary = ?, body = ?, visibility = ?, password_hash = ?,
        version = version + 1,
        updated_at = strftime('%Y-%m-%dT%H:%M:%S','now') || 'Z'
      WHERE id = ?
    `).run(title, summary, body, visibility, newHash, id);
  } else {
    db.query(`
      UPDATE docs SET title = ?, summary = ?, body = ?, visibility = ?,
        version = version + 1,
        updated_at = strftime('%Y-%m-%dT%H:%M:%S','now') || 'Z'
      WHERE id = ?
    `).run(title, summary, body, visibility, id);
  }

  if (input.groups !== undefined) {
    // 멤버 공개가 아니면 그룹 할당을 비움
    const ids = visibility === 'members' ? input.groups.filter((g) => Number.isInteger(g) && g > 0) : [];
    if (visibility === 'members' && ids.length === 0) return { error: '멤버 공개는 그룹을 최소 1개 선택해야 해요.', status: 400 };
    db.query('DELETE FROM doc_groups WHERE doc_id = ?').run(id);
    const insert = db.prepare('INSERT OR IGNORE INTO doc_groups (doc_id, group_id) VALUES (?, ?)');
    for (const gid of ids) insert.run(id, gid);
    if (!changes.includes('공개 유형 변경')) changes.push('그룹 변경');
  }

  const memo = input.memo?.trim();
  // diff — 변경 이력에 DIFF 기록 (본문 라인 + 기타 필드)
  const diffParts: string[] = [];
  const bodyChanged = input.body !== undefined && body !== row.body;
  const bodyDiff = bodyChanged ? lineDiff(row.body, body) : null;
  if (bodyDiff) diffParts.push(`본문 ${bodyDiff.summary}`);
  if (input.title !== undefined && title !== row.title) diffParts.push(`제목: "${row.title}" → "${title}"`);
  if (input.summary !== undefined && summary !== row.summary) diffParts.push(`요약 변경`);
  if (input.visibility !== undefined && visibility !== row.visibility) diffParts.push(`공개 유형: ${row.visibility} → ${visibility}`);
  if (input.groups !== undefined) {
    const oldIds = row.visibility === 'members' ? getDocGroups(id).map((g) => g.id) : [];
    const newIds = visibility === 'members' ? input.groups.filter((g) => Number.isInteger(g) && g > 0) : [];
    if (JSON.stringify(oldIds.sort()) !== JSON.stringify(newIds.sort())) {
      diffParts.push(`그룹: ${oldIds.length}개 → ${newIds.length}개`);
    }
  }
  if (newHash !== undefined && newHash !== row.password_hash) diffParts.push(newHash ? `비밀번호 변경` : `비밀번호 해제`);
  const diffStr = diffParts.length > 0 ? diffParts.join(' · ') : null;
  const changesStr = memo || changes.join(', ');
  const fresh = getDocById(id);
  if (fresh) {
    const freshGroups = fresh.visibility === 'members' ? getDocGroups(id).map((g) => g.id) : [];
    const revId = recordRevision(id, {
      title: fresh.title, summary: fresh.summary, body: fresh.body, visibility: fresh.visibility,
      passwordHash: fresh.password_hash, authorId: fresh.author_id,
      groups: freshGroups, action: '수정', changes: changesStr,
      diff: diffStr,
    });
    if (changes.length > 0 || memo) {
      recordHistory(id, input.userId ?? null, '수정', changesStr, diffStr, revId);
    }
  }
  if (!fresh) return { error: '문서 수정에 실패했어요.', status: 500 };
  return { doc: fresh };
}

export function getDocGroups(docId: number): Array<{ id: number; name: string }> {
  return db.query(`
    SELECT g.id, g.name FROM groups g
    JOIN doc_groups dg ON dg.group_id = g.id
    WHERE dg.doc_id = ?
    ORDER BY g.name
  `).all(docId) as Array<{ id: number; name: string }>;
}

// ---- feedback ----
export interface PatchNoteRow {
  id: number;
  author_id: number;
  category: string;
  body: string;
  created_at: string;
  updated_at: string;
  author_name: string;
  author_username: string;
  author_avatar: string | null;
  author_primary_group_id: number | null;
  author_primary_group: string | null;
}

export interface FeedbackRow {
  id: number;
  author_id: number;
  body: string;
  status: string;
  created_at: string;
  updated_at: string;
  author_name: string;
  author_username: string;
  author_avatar: string | null;
  author_primary_group_id: number | null;
  author_primary_group: string | null;
  likes: number;
  dislikes: number;
  my_vote: 'like' | 'dislike' | null;
}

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

export function listPatchNotes(): PatchNoteRow[] {
  return db.query(`
    SELECT p.id, p.author_id, p.category, p.body, p.created_at, p.updated_at,
      u.name AS author_name, u.username AS author_username, u.avatar AS author_avatar,
      u.primary_group_id AS author_primary_group_id, pg.name AS author_primary_group
    FROM patch_notes p
    LEFT JOIN users u ON u.id = p.author_id
    LEFT JOIN groups pg ON pg.id = u.primary_group_id
    ORDER BY p.id DESC
    LIMIT 200
  `).all() as PatchNoteRow[];
}

export function createPatchNote(authorId: number, category: string, body: string): PatchNoteRow | undefined {
  if (!['bug', 'feature', 'security', 'optimization'].includes(category)) return undefined;
  const trimmed = body.trim();
  if (!trimmed) return undefined;
  const res = db.query(`
    INSERT INTO patch_notes (author_id, category, body) VALUES (?, ?, ?)
  `).run(authorId, category, trimmed);
  const id = Number(res.lastInsertRowid);
  return db.query(`
    SELECT p.id, p.author_id, p.category, p.body, p.created_at, p.updated_at,
      u.name AS author_name, u.username AS author_username, u.avatar AS author_avatar,
      u.primary_group_id AS author_primary_group_id, pg.name AS author_primary_group
    FROM patch_notes p
    LEFT JOIN users u ON u.id = p.author_id
    LEFT JOIN groups pg ON pg.id = u.primary_group_id
    WHERE p.id = ?
  `).get(id) as PatchNoteRow | undefined;
}

export function deletePatchNote(id: number): boolean {
  const res = db.query('DELETE FROM patch_notes WHERE id = ?').run(id);
  return res.changes > 0;
}

// ---- announcements ----
export interface AnnouncementRow {
  id: number;
  author_id: number;
  body: string;
  is_active: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  author_name: string;
  author_username: string;
  author_avatar: string | null;
}

export function listAnnouncements(): AnnouncementRow[] {
  return db.query(`
    SELECT a.id, a.author_id, a.body, a.is_active, a.created_at, a.updated_at, a.deleted_at,
      u.name AS author_name, u.username AS author_username, u.avatar AS author_avatar
    FROM announcements a
    LEFT JOIN users u ON u.id = a.author_id
    WHERE a.deleted_at IS NULL AND a.is_active = 1
    ORDER BY a.id DESC
    LIMIT 20
  `).all() as AnnouncementRow[];
}

export function createAnnouncement(authorId: number, body: string): AnnouncementRow | undefined {
  const trimmed = body.trim();
  if (!trimmed) return undefined;
  const res = db.query(`
    INSERT INTO announcements (author_id, body) VALUES (?, ?)
  `).run(authorId, trimmed);
  const id = Number(res.lastInsertRowid);
  return db.query(`
    SELECT a.id, a.author_id, a.body, a.is_active, a.created_at, a.updated_at, a.deleted_at,
      u.name AS author_name, u.username AS author_username, u.avatar AS author_avatar
    FROM announcements a
    LEFT JOIN users u ON u.id = a.author_id
    WHERE a.id = ?
  `).get(id) as AnnouncementRow | undefined;
}

export function deleteAnnouncement(id: number): boolean {
  const res = db.query(`
    UPDATE announcements SET is_active = 0, deleted_at = strftime('%Y-%m-%dT%H:%M:%S','now') || 'Z', updated_at = strftime('%Y-%m-%dT%H:%M:%S','now') || 'Z'
    WHERE id = ? AND deleted_at IS NULL
  `).run(id);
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

export function getUserGroupIds(userId: number): number[] {
  return (db.query('SELECT group_id FROM user_groups WHERE user_id = ?').all(userId) as Array<{ group_id: number }>).map((r) => r.group_id);
}

export function incrementViews(id: number): DocRow | undefined {
  const doc = getDocById(id);
  if (!doc) return undefined;
  db.query('UPDATE docs SET views = views + 1 WHERE id = ?').run(id);
  return getDocById(id);
}

export function searchDocs(q: string): DocRow[] {
  const like = `%${q.trim()}%`;
  return db.query(`
    SELECT d.id, d.title, d.type, d.parent_id, p.title AS parent_title, d.depth,
           d.summary, d.body, d.views, d.author, d.author_id, u.name AS author_name, d.password_hash, d.visibility, d.version, d.updated_at, d.created_at
    FROM docs d
    LEFT JOIN docs p ON p.id = d.parent_id
    LEFT JOIN users u ON u.id = d.author_id
    WHERE d.title LIKE ? OR d.summary LIKE ? OR d.body LIKE ? OR p.title LIKE ?
    ORDER BY d.updated_at DESC, d.id DESC
  `).all(like, like, like, like) as DocRow[];
}

export function stats(): { total: number; root: number; branch: number; fork: number; users: number } {
  const row = db.query(`
    SELECT
      COUNT(*) AS total,
      SUM(CASE WHEN type = '루트' THEN 1 ELSE 0 END) AS root,
      SUM(CASE WHEN type = '브랜치' THEN 1 ELSE 0 END) AS branch,
      SUM(CASE WHEN type = '포크' THEN 1 ELSE 0 END) AS fork
    FROM docs
  `).get() as { total: number; root: number | null; branch: number | null; fork: number | null };
  const u = db.query('SELECT COUNT(*) AS c FROM users').get() as { c: number };
  return { total: row.total, root: row.root ?? 0, branch: row.branch ?? 0, fork: row.fork ?? 0, users: u.c };
}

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
  const role = input.role === '관리자' ? '관리자' : '사용자';
  const status = input.status ?? 'pending';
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

export function recordHistory(docId: number, userId: number | null, action: string, changes: string, diff?: string | null, revisionId?: number | null): number {
  const res = db.query('INSERT INTO doc_history (doc_id, user_id, action, changes, diff, revision_id) VALUES (?, ?, ?, ?, ?, ?)')
    .run(docId, userId, action, changes, diff ?? null, revisionId ?? null);
  return Number(res.lastInsertRowid);
}

// ---- doc_revisions — 롤백용 스냅샷 ----

export function recordRevision(docId: number, input: { title: string; summary: string; body: string; visibility: string; passwordHash: string | null; authorId: number | null; groups: number[]; action: string; changes: string; diff?: string | null }): number {
  const version = (db.query('SELECT COALESCE(MAX(version), 0) + 1 AS v FROM doc_revisions WHERE doc_id = ?').get(docId) as { v: number }).v;
  const res = db.query(`
    INSERT INTO doc_revisions (doc_id, version, title, summary, body, visibility, password_hash, author_id, groups_json, action, changes, diff, at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, strftime('%Y-%m-%dT%H:%M:%S','now') || 'Z')
  `).run(docId, version, input.title, input.summary, input.body, input.visibility, input.passwordHash, input.authorId, JSON.stringify(input.groups), input.action, input.changes, input.diff ?? null);
  return Number(res.lastInsertRowid);
}

export function getDocRevisions(docId: number): Array<{ id: number; version: number; title: string; summary: string; body: string; visibility: string; password_hash: string | null; author_id: number | null; groups_json: string; action: string; changes: string; diff: string | null; at: string }> {
  return db.query('SELECT id, version, title, summary, body, visibility, password_hash, author_id, groups_json, action, changes, diff, at FROM doc_revisions WHERE doc_id = ? ORDER BY version DESC').all(docId) as any;
}

export function getRevisionBeforeId(docId: number, revId: number): { id: number; doc_id: number; version: number; title: string; summary: string; body: string; visibility: string; password_hash: string | null; author_id: number | null; groups_json: string; action: string; changes: string; diff: string | null; at: string } | undefined {
  const rev = getRevisionById(revId);
  if (!rev || rev.doc_id !== docId) return undefined;
  return db.query('SELECT id, doc_id, version, title, summary, body, visibility, password_hash, author_id, groups_json, action, changes, diff, at FROM doc_revisions WHERE doc_id = ? AND version < ? ORDER BY version DESC LIMIT 1').get(docId, rev.version) as any;
}

export function getRevisionById(id: number): { id: number; doc_id: number; version: number; title: string; summary: string; body: string; visibility: string; password_hash: string | null; author_id: number | null; groups_json: string; action: string; changes: string; diff: string | null; at: string } | undefined {
  return db.query('SELECT id, doc_id, version, title, summary, body, visibility, password_hash, author_id, groups_json, action, changes, diff, at FROM doc_revisions WHERE id = ?').get(id) as any;
}

export function rollBackDoc(docId: number, revisionId: number, userId: number | null): { doc: DocRow } | { error: string; status: number } {
  const rev = getRevisionById(revisionId);
  if (!rev || rev.doc_id !== docId) return { error: '되돌릴 버전을 찾을 수 없어요.', status: 404 };
  const doc = getDocById(docId);
  if (!doc) return { error: '문서를 찾을 수 없어요.', status: 404 };
  const groups = JSON.parse(rev.groups_json || '[]') as number[];
  db.query(`
    UPDATE docs SET title = ?, summary = ?, body = ?, visibility = ?, password_hash = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%S','now') || 'Z'
    WHERE id = ?
  `).run(rev.title, rev.summary, rev.body, rev.visibility, rev.password_hash, docId);
  // 그룹 재설정
  db.query('DELETE FROM doc_groups WHERE doc_id = ?').run(docId);
  if (rev.visibility === 'members' && groups.length > 0) {
    const insert = db.prepare('INSERT OR IGNORE INTO doc_groups (doc_id, group_id) VALUES (?, ?)');
    for (const gid of groups) insert.run(docId, gid);
  }
  const fresh = getDocById(docId);
  if (!fresh) return { error: '문서 롤백에 실패했어요.', status: 500 };
  // 롤백 기록 — history + revision (같은 revisionId로 묶음)
  const changes = `롤백 — ${rev.changes} 이전`;
  const diff = `롤백 (v${rev.version})`;
  const revId = recordRevision(docId, {
    title: fresh.title, summary: fresh.summary, body: fresh.body, visibility: fresh.visibility,
    passwordHash: fresh.password_hash, authorId: fresh.author_id, groups: rev.visibility === 'members' ? groups : [],
    action: '롤백', changes, diff,
  });
  recordHistory(docId, userId, '롤백', changes, diff, revId);
  return { doc: fresh };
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

// ---- docs 삭제/비밀번호 ----
export function deleteDoc(id: number): boolean {
  const res = db.query('DELETE FROM docs WHERE id = ?').run(id);
  return res.changes > 0;
}

export function setDocPassword(id: number, hash: string | null): DocRow | undefined {
  db.query('UPDATE docs SET password_hash = ? WHERE id = ?').run(hash, id);
  return getDocById(id);
}

// ---- groups ----
export interface GroupRow {
  id: number;
  name: string;
  created_at: string;
}

export interface GroupWithMembers extends GroupRow {
  memberCount: number;
  members: Array<{ userId: number; name: string; username: string; role: string; avatar: string | null }>;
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

export function getGroupById(id: number): GroupRow | undefined {
  return db.query('SELECT id, name, created_at FROM groups WHERE id = ?').get(id) as GroupRow | undefined;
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

export function createSession(userId: number, token: string, expiresAt: string): void {
  db.query('INSERT INTO sessions (user_id, token_hash, expires_at) VALUES (?, ?, ?)').run(userId, token, expiresAt);
}

export function getSessionUserId(token: string): number | null {
  const row = db.query('SELECT user_id, expires_at FROM sessions WHERE token_hash = ?').get(token) as { user_id: number; expires_at: string } | undefined;
  if (!row) return null;
  // 만료 체크
  const expires = new Date(row.expires_at.endsWith('Z') ? row.expires_at : row.expires_at + 'Z').getTime();
  if (Number.isFinite(expires) && Date.now() > expires) {
    db.query('DELETE FROM sessions WHERE token_hash = ?').run(token);
    return null;
  }
  return row.user_id;
}

export function deleteSession(token: string): void {
  db.query('DELETE FROM sessions WHERE token_hash = ?').run(token);
}

export function deleteExpiredSessions(): void {
  db.query("DELETE FROM sessions WHERE expires_at < strftime('%Y-%m-%dT%H:%M:%S','now') || 'Z'").run();
}
