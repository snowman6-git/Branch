import { hash as argonHash, verify as argonVerify } from '@node-rs/argon2';
import { randomBytes, createHmac, timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(import.meta.dir, '..');
const SECRET_PATH = resolve(ROOT, 'data/session-secret');
const PEPPER_PATH = resolve(ROOT, 'data/pepper');

// 페퍼 — 비밀번호 전에 붙여 해싱하는 서버 사이드 시크릿.
// env (BRANCH_PEPPER) 우선, 없으면 data/pepper 파일에서 로드 또는 자동 생성.
// DB 유출 시 페퍼까지는 함께 노출되지 않는 구조.
export function getPepper(): string {
  const fromEnv = process.env.BRANCH_PEPPER?.trim();
  if (fromEnv) return fromEnv;
  if (existsSync(PEPPER_PATH)) {
    const s = readFileSync(PEPPER_PATH, 'utf8').trim();
    if (s) return s;
  }
  const pepper = randomBytes(32).toString('hex');
  writeFileSync(PEPPER_PATH, pepper);
  return pepper;
}

// 세션 서명용 시크릿 — 최초 실행 시 생성, 이후 재사용 (gitignore)
export function getSessionSecret(): string {
  if (existsSync(SECRET_PATH)) {
    const s = readFileSync(SECRET_PATH, 'utf8').trim();
    if (s) return s;
  }
  const secret = randomBytes(32).toString('hex');
  writeFileSync(SECRET_PATH, secret);
  return secret;
}

// 비밀번호 — argon2id (RFC 9106 권장) + 페퍼. 솔트는 argon2 포맷에 임베딩됨 ($argon2id$v=19$...$<salt>$<hash>).
export async function hashPassword(password: string): Promise<string> {
  return await argonHash(getPepper() + password);
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  try {
    return await argonVerify(stored, getPepper() + password);
  } catch {
    return false;
  }
}

// 세션 토큰 — 의사 랜덤 (32바이트 hex), 매 로그인마다 새로 생성
export function generateSessionToken(): string {
  return randomBytes(32).toString('hex');
}

// 세션 토큰 — "userId.hmac" (서명은 secret 기반)
export function signToken(userId: number, secret: string): string {
  const hmac = createHmac('sha256', secret).update(String(userId)).digest('hex');
  return `${userId}.${hmac}`;
}

export function verifyToken(token: string | undefined, secret: string): number | null {
  if (!token) return null;
  const dot = token.indexOf('.');
  if (dot <= 0) return null;
  const id = token.slice(0, dot);
  const hmac = token.slice(dot + 1);
  if (!/^\d+$/.test(id) || !/^[0-9a-f]{64}$/.test(hmac)) return null;
  const expected = createHmac('sha256', secret).update(id).digest('hex');
  try {
    if (!timingSafeEqual(Buffer.from(hmac, 'hex'), Buffer.from(expected, 'hex'))) return null;
  } catch {
    return null;
  }
  return Number(id);
}

// 문서 비밀번호 해금 토큰 — "userId.hmac"
export function signDocAuthToken(docId: number, userId: number, secret: string): string {
  const hmac = createHmac('sha256', secret).update(`doc:${docId}:${userId}`).digest('hex');
  return `${userId}.${hmac}`;
}

export function verifyDocAuthToken(docId: number, token: string | undefined, secret: string): number | null {
  if (!token) return null;
  const dot = token.indexOf('.');
  if (dot <= 0) return null;
  const userId = token.slice(0, dot);
  const hmac = token.slice(dot + 1);
  if (!/^\d+$/.test(userId) || !/^[0-9a-f]{64}$/.test(hmac)) return null;
  const expected = createHmac('sha256', secret).update(`doc:${docId}:${userId}`).digest('hex');
  try {
    if (!timingSafeEqual(Buffer.from(hmac, 'hex'), Buffer.from(expected, 'hex'))) return null;
  } catch {
    return null;
  }
  return Number(userId);
}
