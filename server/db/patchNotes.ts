import { db } from './init';
import type { PatchNoteRow } from './types';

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

