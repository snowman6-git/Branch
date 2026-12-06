import { db } from './init';
import type { DocRow } from './types';

export interface DocViewerRow {
  userId: number;
  name: string;
  avatar: string | null;
  username: string;
  viewedAt: string;
}

// 문서 열람 기록 — 한 유저가 같은 문서를 여러 번 봐도 한 번만 기록 (유니크)
export function recordDocView(docId: number, userId: number): boolean {
  const res = db.query('INSERT OR IGNORE INTO doc_views (doc_id, user_id) VALUES (?, ?)').run(docId, userId);
  if (res.changes <= 0) return false;
  // docs.views 컬럼은 캐시로 갱신 — serialize가 빠르게 조회하도록
  syncDocViewsCache(docId);
  return true;
}

function syncDocViewsCache(docId: number): void {
  const row = db.query('SELECT COUNT(*) AS n FROM doc_views WHERE doc_id = ?').get(docId) as { n: number };
  db.query('UPDATE docs SET views = ? WHERE id = ?').run(row.n, docId);
}

export function countDocViews(docId: number): number {
  const row = db.query('SELECT COUNT(*) AS n FROM doc_views WHERE doc_id = ?').get(docId) as { n: number };
  return row?.n ?? 0;
}

// 뷰어 목록 — 최근 열람순 (없으면 기록 없음)
export function listDocViewers(docId: number, limit = 20): DocViewerRow[] {
  return db.query(`
    SELECT v.user_id AS userId, u.name AS name, u.username AS username, u.avatar AS avatar, v.viewed_at AS viewedAt
    FROM doc_views v
    JOIN users u ON u.id = v.user_id
    WHERE v.doc_id = ?
    ORDER BY v.viewed_at DESC
    LIMIT ?
  `).all(docId, limit) as DocViewerRow[];
}

// 내가 본 문서 목록 — 최근 열람순
export function listMyViewedDocs(userId: number, limit = 1, offset = 0): DocRow[] {
  return db.query(`
    SELECT d.id, d.title, d.type, d.parent_id, p.title AS parent_title, d.depth,
           d.summary, d.body, d.views, d.author, d.author_id, u.name AS author_name, d.password_hash, d.visibility, d.version, d.updated_at, d.created_at
    FROM doc_views v
    JOIN docs d ON d.id = v.doc_id
    LEFT JOIN docs p ON p.id = d.parent_id
    LEFT JOIN users u ON u.id = d.author_id
    WHERE v.user_id = ?
    ORDER BY v.viewed_at DESC
    LIMIT ? OFFSET ?
  `).all(userId, limit, offset) as DocRow[];
}

export function countMyViewedDocs(userId: number): number {
  const row = db.query('SELECT COUNT(*) AS n FROM doc_views WHERE user_id = ?').get(userId) as { n: number };
  return row?.n ?? 0;
}
