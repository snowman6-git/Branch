import { store } from './store.svelte';

/** 문서의 최상위조상 (루트) — cycle 방어. */
export function topLevelTitle(title: string | null | undefined): string | null {
  if (!title) return null;
  const seen = new Set<string>();
  let cur = title;
  let guard = 0;
  while (cur && guard < 50) {
    guard++;
    if (seen.has(cur)) return cur; // cycle — 그대로 반환
    seen.add(cur);
    const doc = store.docs.find((d) => d.title === cur);
    if (!doc || !doc.parent) return cur; // 루트 — 최상위
    cur = doc.parent;
  }
  return cur;
}

/** 문서의 루트 경로 — 루트부터 현재 문서까지. */
export function docPathFull(title: string | null | undefined): string[] {
  if (!title) return [];
  const path: string[] = [];
  const seen = new Set<string>();
  let cur: string | null = title;
  while (cur && !seen.has(cur)) {
    seen.add(cur);
    path.unshift(cur);
    const doc = store.docs.find((d) => d.title === cur);
    cur = doc ? doc.parent : null;
  }
  return path;
}
