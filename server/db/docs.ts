import { db } from './init';
import type { DocType, DocRow } from './types';
import { getUserById } from './users';
import { recordRevision } from './revisions';
import { recordHistory } from './history';
import { lineDiff } from '../diff';
import { hasZalgo } from '../../src/lib/text';

export function listDocs(opts?: { summary?: boolean }): DocRow[] {
  const bodyCol = opts?.summary ? "'' AS body" : 'd.body';
  return db.query(`
    SELECT d.id, d.title, d.type, d.parent_id, p.title AS parent_title, d.depth,
           d.summary, ${bodyCol}, d.views, d.author, d.author_id, u.name AS author_name, d.password_hash, d.visibility, d.version, d.updated_at, d.created_at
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


export function searchDocs(q: string, opts?: { summary?: boolean }): DocRow[] {
  const like = `%${q.trim()}%`;
  const bodyCol = opts?.summary ? "'' AS body" : 'd.body';
  return db.query(`
    SELECT d.id, d.title, d.type, d.parent_id, p.title AS parent_title, d.depth,
           d.summary, ${bodyCol}, d.views, d.author, d.author_id, u.name AS author_name, d.password_hash, d.visibility, d.version, d.updated_at, d.created_at
    FROM docs d
    LEFT JOIN docs p ON p.id = d.parent_id
    LEFT JOIN users u ON u.id = d.author_id
    WHERE d.title LIKE ? OR d.summary LIKE ? OR d.body LIKE ? OR p.title LIKE ?
    ORDER BY d.updated_at DESC, d.id DESC
  `).all(like, like, like, like) as DocRow[];
}

export function stats(): { total: number; root: number; branch: number; users: number } {
  const row = db.query(`
    SELECT
      COUNT(*) AS total,
      SUM(CASE WHEN type = '루트' THEN 1 ELSE 0 END) AS root,
      SUM(CASE WHEN type = '브랜치' THEN 1 ELSE 0 END) AS branch
    FROM docs
  `).get() as { total: number; root: number | null; branch: number | null };
  const u = db.query('SELECT COUNT(*) AS c FROM users').get() as { c: number };
  return { total: row.total, root: row.root ?? 0, branch: row.branch ?? 0, users: u.c };
}


export function countChildren(id: number): number {
  const row = db.query('SELECT COUNT(*) AS c FROM docs WHERE parent_id = ?').get(id) as { c: number };
  return row.c;
}

export function deleteDoc(id: number): boolean {
  const res = db.query('DELETE FROM docs WHERE id = ?').run(id);
  return res.changes > 0;
}

export function setDocPassword(id: number, hash: string | null): DocRow | undefined {
  db.query('UPDATE docs SET password_hash = ? WHERE id = ?').run(hash, id);
  return getDocById(id);
}

