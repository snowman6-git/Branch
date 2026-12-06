import { db } from './init';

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
