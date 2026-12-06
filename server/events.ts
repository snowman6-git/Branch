/**
 * 인메모리 이벤트 허브 — API 변경 시 publish → SSE 클라이언트에 push.
 * 프로세스 내 브로드캐스트 — 서버 재시작 시 초기화 (SSE 연결은 재연결로 복구).
 */

export type EventType = 'docs' | 'groups' | 'pending' | 'history' | 'stats' | 'users' | 'announcement' | 'feedback' | 'notification';

export interface SSENotification { id: number; user_id: number; type: string; body: string; actor_id: number | null; actor_name: string | null; feedback_id: number | null; read: number; created_at: string; }

export interface SSEData { type: EventType; docId?: number; groupId?: number; userId?: number; feedbackId?: number; notification?: SSENotification; }

const listeners = new Set<(d: SSEData) => void>();

export function subscribeEvents(fn: (d: SSEData) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function publishEvent(type: EventType, data?: Omit<SSEData, 'type'>): void {
  const payload: SSEData = { type, ...data };
  for (const fn of listeners) {
    try { fn(payload); } catch { /* 한 리스너 실패가 전체를 막지 않음 */ }
  }
}
