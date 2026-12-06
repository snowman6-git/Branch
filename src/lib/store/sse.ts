import { loadAll, loadChangedDoc } from './loadAll';
import type { SSEEvent } from './types';

const sseListeners = new Set<(e: SSEEvent) => void>();
let sseSource: EventSource | null = null;
let sseStarted = false;

export function onSSEEvent(fn: (e: SSEEvent) => void): () => void {
  sseListeners.add(fn);
  return () => sseListeners.delete(fn);
}

let loadAllTimer: any = null;
// SSE 이벤트 버스트를 한 번의 loadAll로 합침 (docs/stats 동시 이벤트 등)
function scheduleLoadAll(): void {
  if (loadAllTimer) return;
  loadAllTimer = setTimeout(() => {
    loadAllTimer = null;
    void loadAll().catch(() => {});
  }, 300);
}

// docs 이벤트 — 변경된 문서만 재조회 (전체 로드보다 훨씬 가벼움)
let partialTimer: any = null;
const pendingDocIds = new Set<number>();
function schedulePartialReload(docId: number): void {
  pendingDocIds.add(docId);
  if (partialTimer) return;
  partialTimer = setTimeout(() => {
    partialTimer = null;
    const ids = [...pendingDocIds];
    pendingDocIds.clear();
    // 변경된 문서만 병렬 재조회 — 신규/삭제(404) 시 loadChangedDoc 안에서 전체 로드로 폴백
    void Promise.all(ids.map((id) => loadChangedDoc(id))).catch(() => {});
  }, 300);
}

function emitSSEEvent(data: SSEEvent): void {
  for (const fn of sseListeners) {
    try { fn(data); } catch { /* 한 리스너 실패가 전체를 막지 않음 */ }
  }
  // docs — 변경된 문서만 재조회 (같은 300ms 윈도우의 모든 docId 반영)
  if (data.type === 'docs' && typeof data.docId === 'number') {
    schedulePartialReload(data.docId);
    return;
  }
  // groups/users/stats — 앱 전역 데이터 재조회
  if (data.type === 'groups' || data.type === 'users' || data.type === 'stats') {
    scheduleLoadAll();
  }
}

let visibilityBound = false;

export function startSSE(): void {
  if (sseStarted || typeof EventSource === 'undefined') return;
  sseStarted = true;
  const source = new EventSource('/api/events');
  sseSource = source;
  source.addEventListener('change', (e) => {
    try {
      emitSSEEvent(JSON.parse((e as MessageEvent).data) as SSEEvent);
    } catch { /* 잘못된 SSE 프레임 — 무시 */ }
  });
  source.addEventListener('connected', () => { /* 연결 확인 — no-op */ });
  source.onerror = () => {
    // EventSource 자동 재연결 — 연결이 복구되면 상태 재조회 (오래된 상태일 수 있음)
    // 바로 재조회하지 않고 잠시 후 재조회
    setTimeout(() => { scheduleLoadAll(); }, 500);
  };

  // 모바일: 탭이 백그라운드에 들어갔다가 돌아오면 EventSource가 끊겨 있을 수 있다.
  // 가시성 복귀 시 강제로 재연결 + 상태 재조회 (조용히 — 전체 에러 차단 안 함)
  if (!visibilityBound && typeof document !== 'undefined' && 'visibilitychange' in document) {
    visibilityBound = true;
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible') return;
      // SSE 연결이 끊겨 있으면 재연결
      // 0 = CONNECTING, 1 = OPEN, 2 = CLOSED — CLOSED이면 재연결, CONNECTING은 기다림
      const state = (sseSource as EventSource & { readyState?: number })?.readyState;
      if (state === 2) {
        try { sseSource?.close(); } catch { /* no-op */ }
        sseSource = null;
        sseStarted = false;
        startSSE();
      }
      // 상태 갱신 (조용히 — 데이터 있으면 화면 변경 없음)
      scheduleLoadAll();
    });
  }
}

export function stopSSE(): void {
  sseSource?.close();
  sseSource = null;
  sseStarted = false;
  // visibilitychange 리스너는 한 번만 바인딩 — 정리하지 않음 (앱 수명과 무관)
}

