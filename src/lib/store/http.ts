import type { Doc } from '../types';

// 409 충돌 — 동시 수정 시 다른 사람이 먼저 저장한 경우
export class DocConflictError extends Error {
  conflict: true;
  doc: unknown | null;
  constructor(message: string, doc: unknown | null = null) {
    super(message);
    this.name = 'DocConflictError';
    this.conflict = true;
    this.doc = doc;
  }
}


export let fetching: Promise<void> | null = null;
export function setFetching(v: Promise<void> | null): void { fetching = v; }

const FETCH_TIMEOUT_MS = 10000;

export async function fetchJson(url: string, init?: RequestInit) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(url, { ...init, signal: controller.signal });
  } catch (e) {
    clearTimeout(timer);
    if (e instanceof DOMException && e.name === 'AbortError') {
      throw new Error('요청이 너무 오래 걸려요 (시간 초과).');
    }
    throw e;
  }
  clearTimeout(timer);
  if (!res.ok) {
    let msg = `${res.status}`;
    try {
      const b = await res.json();
      if (b?.error) msg = b.error;
      // 409 낙관적 잠금 충돌 — 별도 에러 클래스로 분리
      if (res.status === 409 && b?.conflict) {
        throw new DocConflictError(msg, b.doc ?? null);
      }
    } catch (e) {
      if (e instanceof DocConflictError) throw e;
      // error body가 JSON이 아니면 status code만 사용
    }
    throw new Error(msg);
  }
  return res.json();
}

