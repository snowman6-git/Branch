import { Database } from 'bun:sqlite';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(import.meta.dir, '..', '..');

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

// user_groups 테이블 존재 여부 — 새 DB 초기화 과정에서 그룹 테이블이 아직 없을 수 있음
const userGroupsTableExists = db.query("SELECT name FROM sqlite_master WHERE type='table' AND name='user_groups'").get();

// users 새 문서 기본 그룹 선택 마이그레이션 — default_groups(JSON 배열)
const userColsGroups = db.query('PRAGMA table_info(users)').all() as Array<{ name: string }>;
if (!userColsGroups.some((c) => c.name === 'default_groups')) {
  db.exec("ALTER TABLE users ADD COLUMN default_groups TEXT NOT NULL DEFAULT '[]'");
  // default_group_mode='mine'(기존) → 멤버십 그룹으로 이전
  const mine = db.query("SELECT id, default_group_mode FROM users WHERE default_group_mode = 'mine'").all() as Array<{ id: number; default_group_mode: string }>;
  for (const u of mine) {
    const ids = userGroupsTableExists
      ? (db.query('SELECT group_id FROM user_groups WHERE user_id = ?').all(u.id) as Array<{ group_id: number }>).map((r) => r.group_id)
      : [];
    db.query('UPDATE users SET default_groups = ? WHERE id = ?').run(JSON.stringify(ids), u.id);
  }
}

// users 대표 그룹 마이그레이션
const userColsPrimary = db.query('PRAGMA table_info(users)').all() as Array<{ name: string }>;
if (!userColsPrimary.some((c) => c.name === 'primary_group_id')) {
  db.exec('ALTER TABLE users ADD COLUMN primary_group_id INTEGER REFERENCES groups(id) ON DELETE SET NULL');
}

// 대표 그룹 자동 부여 백필 — 그룹 1개만 속한 유저는 자동으로 대표 그룹으로 지정 (멱등)
// 새 DB (groups 테이블 아직 없음) — 건너뜀
const oneGroupUsers = userGroupsTableExists
  ? db.query(`
  SELECT u.id FROM users u
  WHERE u.id IN (SELECT user_id FROM user_groups GROUP BY user_id HAVING COUNT(*) = 1)
`).all() as Array<{ id: number }>
  : [];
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


// feedback_comments 테이블 — 피드백 댓글
db.exec(`
  CREATE TABLE IF NOT EXISTS feedback_comments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    feedback_id INTEGER NOT NULL REFERENCES feedback(id) ON DELETE CASCADE,
    author_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    body TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S','now') || 'Z')
  )
`);

// notifications 테이블 — 유저별 알림 (status 변경, 댓글 등)
db.exec(`
  CREATE TABLE IF NOT EXISTS notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type TEXT NOT NULL CHECK (type IN ('feedback_status','feedback_comment','feedback_reply')),
    body TEXT NOT NULL,
    actor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    actor_name TEXT,
    feedback_id INTEGER REFERENCES feedback(id) ON DELETE CASCADE,
    read INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S','now') || 'Z')
  )
`);

db.exec(`
  CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, read, created_at DESC)
`);

db.exec(`
  CREATE INDEX IF NOT EXISTS idx_docs_parent_visibility ON docs(parent_id, visibility);
  CREATE INDEX IF NOT EXISTS idx_doc_history_doc ON doc_history(doc_id);
  CREATE INDEX IF NOT EXISTS idx_sessions_token_hash ON sessions(token_hash);
  CREATE INDEX IF NOT EXISTS idx_doc_revisions_doc ON doc_revisions(doc_id);
  CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON notifications(user_id);
  CREATE INDEX IF NOT EXISTS idx_doc_groups_group ON doc_groups(group_id);
`);

db.exec(`
  CREATE INDEX IF NOT EXISTS idx_feedback_comments_feedback ON feedback_comments(feedback_id, created_at)
`);


// doc_views — 유저별 문서 열람 기록 — 유니크 유저 수로 조회수 집계
db.exec(`
  CREATE TABLE IF NOT EXISTS doc_views (
    doc_id INTEGER NOT NULL REFERENCES docs(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    viewed_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S','now') || 'Z'),
    PRIMARY KEY (doc_id, user_id)
  )
`);

db.exec(`
  CREATE INDEX IF NOT EXISTS idx_doc_views_user ON doc_views(user_id, viewed_at DESC)
`);

// 튜토리얼 문서 시드 — 같은 제목의 문서가 없으면 자동 생성 (배포 환경에서도 동작)
const TUTORIAL_TITLE = '브랜치 튜토리얼';
const tutorialBody = `# 브랜치 튜토리얼

브랜치의 마크다운 작성법을 한눈에 확인하세요.
각 섹션은 렌더링된 결과와 raw 텍스트 코드 블록을 함께 보여드립니다.

## 제목 (Headings)

H1/H2/H3 제목은 목차(TOC)에 자동으로 추가되며 번호가 매겨집니다.

### H3 예시 — 자동 번호와 목차에 포함됩니다

\`\`\`\`markdown
# H1 — 가장 큰 제목
## H2 — 두 번째 단계
### H3 — 세 번째 단계
\`\`\`\`

## 단락과 강조 (Emphasis)

일반 단락입니다. **굵게**, *기울기*, **굵은 _기울기_** — 모두 사용할 수 있어요.

\`\`\`\`markdown
**굵게**, *기울기*, **굵은 _기울기_**
\`\`\`\`

## 목록 (Lists)

### 순서 없는 목록

- 첫 항목
- 두 번째 항목
  - 중첩된 항목
- 세 번째 항목

\`\`\`\`markdown
- 첫 항목
- 두 번째 항목
  - 중첩된 항목
- 세 번째 항목
\`\`\`\`

### 순서 있는 목록

1. 첫 번째
2. 두 번째
3. 세 번째

\`\`\`\`markdown
1. 첫 번째
2. 두 번째
3. 세 번째
\`\`\`\`

## 인용 (Blockquotes)

> 인용은 문장을 강조하고 싶을 때 사용해요.
> 여러 줄로도 작성 가능합니다.

\`\`\`\`markdown
> 인용은 문장을 강조하고 싶을 때 사용해요.
> 여러 줄로도 작성 가능합니다.
\`\`\`\`

## 링크 (Links)

### 내부 문서 링크

[[/doc/환영합니다|환영합니다 문서]] — 같은 사이트 내부 문서를 표시하고 클릭하면 이동

\`\`\`\`markdown
[[/doc/문서 제목|표시 텍스트]]
\`\`\`\`

### 외부 링크

[[https://github.com/snowman6-git|외부링크]] — 새 탭으로 열림

\`\`\`\`markdown
[[https://example.com|표시 텍스트]]
\`\`\`\`

## 이미지 (Image)

![홈화면 스크린샷](/tutorial-home.png)

\`\`\`\`markdown
![대체 텍스트](/이미지 경로)
\`\`\`\`

## 각주 (Footnotes)

여기에 각주가 붙어 있어요.[* 각주 내용 — 본문과 분리된 참고 사항 — [[/doc/환영합니다|환영합니다 문서]] 참조]

\`\`\`\`markdown
본문[* 각주 내용 — [[/doc/환영합니다|환영합니다 문서]]]
\`\`\`\`

## 표 (Table)

| 기능 | 문법 | 예시 |
|------|------|------|
| 제목 | H1 | # 제목 |
| 강조 | **굵게** | **굵게** |
| 링크 | 내부 | [[/doc/환영합니다|환영합니다]] |

\`\`\`\`markdown
| 기능 | 문법 | 예시 |
|------|------|------|
| 제목 | H1 | # 제목 |
| 강조 | **굵게** | **굵게** |
| 링크 | 내부 | [[/doc/환영합니다|환영합니다]] |
\`\`\`\`

## 구분자 (Horizontal rule)

---

\`\`\`\`markdown
---
\`\`\`\`
`;

const existingTutorial = db.query('SELECT id FROM docs WHERE title = ?').get(TUTORIAL_TITLE) as { id: number } | undefined;
if (!existingTutorial) {
  db.query(`
    INSERT INTO docs (title, type, parent_id, depth, summary, body, views, author, author_id, password_hash, visibility, updated_at, created_at, version)
    VALUES (?, '루트', NULL, 1, '', ?, 0, '사용자', NULL, NULL, 'public', strftime('%Y-%m-%dT%H:%M:%S','now') || 'Z', strftime('%Y-%m-%dT%H:%M:%S','now') || 'Z', 1)
  `).run(TUTORIAL_TITLE, tutorialBody);
}
