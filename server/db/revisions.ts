import { db } from './init';
import type { DocRow } from './types';
import { getDocById } from './docs';
import { recordHistory } from './history';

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

