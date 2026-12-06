import type { Doc } from '../types';
import { store } from './state.svelte';
import { fetchJson, fetching, setFetching } from './http';
import type { Me, Stats } from './types';

export async function loadAll(): Promise<void> {
  if (fetching) return fetching;
  const p = (async () => {
    // 이미 데이터가 있으면(백그라운드/전면 전환 후 조용한 갱신) 에러를 페이지 전체를 대체하지 않게 한다
    const hasExistingData = store.loaded && store.docs.length > 0;
    try {
      const [docsRes, meRes, statsRes] = await Promise.all([
        fetchJson('/api/docs?summary=true'),
        fetchJson('/api/me'),
        fetchJson('/api/stats').catch(() => ({ total: 0, root: 0, branch: 0, users: 0 })),
      ]);
      const newDocs = docsRes.docs as Doc[];
      const newMe = (meRes?.me ?? null) as Me | null;
      // 동일 내용이면 기존 객체 참조 유지 — 매 loadAll마다 새 객체가 생기면서
      // derived/$effect가 불필요하게 재실행되는 것을 방지
      const oldById = new Map(store.docs.map((d) => [d.id, d]));
      const mergedDocs = newDocs.map((d) => {
        const old = oldById.get(d.id);
        return old && JSON.stringify(old) === JSON.stringify(d) ? old : d;
      });
      if (mergedDocs.length !== store.docs.length || mergedDocs.some((d, i) => d !== store.docs[i])) {
        store.docs = mergedDocs;
      }
      if (JSON.stringify(store.me) !== JSON.stringify(newMe)) store.me = newMe;
      if (JSON.stringify(store.stats) !== JSON.stringify(statsRes)) store.stats = statsRes as Stats;
      store.loaded = true;
      store.loadError = null;
    } catch (e) {
      // 초기 로드 실패만 전체 에러 차단 — 데이터가 있으면 기존 내용 유지 (조용한 갱신)
      if (!hasExistingData) {
        store.loadError = e instanceof Error ? e.message : String(e);
      }
      store.loaded = true;
    } finally {
      setFetching(null);
    }
  })();
  setFetching(p);
  return p;
}


// 변경된 문서만 재조회 — docs 이벤트 버스트는 300ms 디바운스로 묶은 뒤 행렬.
// 새 문서/삭제(404)는 전체 로드로 폴백.
export async function loadChangedDoc(docId: number): Promise<void> {
  try {
    const body = await fetchJson(`/api/docs/${docId}`);
    const newDoc = body.doc as Doc;
    if (!store.docs.some((d) => d.id === docId)) {
      // 신규 문서 — store에 없음 → 전체 로드로 구조 반영
      await loadAll();
      return;
    }
    const old = store.docs.find((d) => d.id === docId);
    if (old && JSON.stringify(old) !== JSON.stringify(newDoc)) {
      store.docs = store.docs.map((d) => (d.id === docId ? newDoc : d));
    }
  } catch {
    // 404 (삭제) 또는 네트워크 오류 — 전체 로드로 안전하게
    await loadAll();
  }
}


export function docByTitle(title: string): Doc | undefined {
  return store.docs.find((d) => d.title === title);
}

export function docPath(title: string): string[] {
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
