import { store } from './state.svelte';
import type { PresenceUser, EditRequestEvent, EditResponseEvent, TypingEvent, Delta } from './types';

// ---- 라이브 투게더 presence (WebSocket) ----
const myId = () => store.me?.id ?? 0;
const presenceByDoc = new Map<number, PresenceUser[]>();
let presenceWs: WebSocket | null = null;
let presenceDocId: number | null = null;
let presencePingTimer: any = null;

// 직접 구독 — 1초 polling 없이 이벤트 기반 갱신
const presenceListeners = new Set<(docId: number) => void>();

export function onPresenceUpdate(fn: (docId: number) => void): () => void {
  presenceListeners.add(fn);
  return () => { presenceListeners.delete(fn); };
}

function emitPresenceUpdate(docId: number): void {
  for (const fn of presenceListeners) {
    try { fn(docId); } catch { /* ignore */ }
  }
}

export function getPresence(docId: number): PresenceUser[] {
  return presenceByDoc.get(docId) ?? [];
}

export function clearPresenceForDoc(docId: number): void {
  presenceByDoc.delete(docId);
}

let lastEditing = false;
export function sendEditingState(docId: number, editing: boolean): void {
  lastEditing = editing;
  try {
    presenceWs?.send(JSON.stringify({ type: 'editing', docId, userId: myId(), userName: '', editing }));
  } catch { /* ignore */ }
}

export function sendEditRequest(docId: number, userName: string): void {
  try {
    presenceWs?.send(JSON.stringify({ type: 'edit_request', docId, userId: myId(), userName }));
  } catch { /* ignore */ }
}

export function sendEditResponse(docId: number, accept: boolean, requesterId: number, userName: string): void {
  try {
    presenceWs?.send(JSON.stringify({ type: 'edit_response', docId, userId: myId(), userName, accept, requesterId }));
  } catch { /* ignore */ }
}

export function sendTyping(docId: number, userName: string, delta: Delta | null, cursor?: number, fullDraft?: string): void {
  try {
    presenceWs?.send(JSON.stringify({
      type: 'typing', docId, userId: myId(), userName,
      delta, cursor: cursor ?? null,
      fullDraft: fullDraft ?? null,
    }));
  } catch { /* ignore */ }
}

let editRequestListeners = new Set<(e: EditRequestEvent) => void>();
let editResponseListeners = new Set<(e: EditResponseEvent) => void>();
let typingListeners = new Set<(e: TypingEvent) => void>();

export function onEditRequest(fn: (e: EditRequestEvent) => void): () => void {
  editRequestListeners.add(fn);
  return () => editRequestListeners.delete(fn);
}

export function onEditResponse(fn: (e: EditResponseEvent) => void): () => void {
  editResponseListeners.add(fn);
  return () => editResponseListeners.delete(fn);
}

export function onTyping(fn: (e: TypingEvent) => void): () => void {
  typingListeners.add(fn);
  return () => typingListeners.delete(fn);
}

export function startPresence(docId: number, userName: string): void {
  // 이미 다른 문서 보고 있으면 먼저 종료
  if (presenceDocId && presenceDocId !== docId && presenceWs) {
    try { presenceWs.close(); } catch { /* ignore */ }
    presenceDocId = null;
  }
  // 같은 문서 + WebSocket 연결됨 — 그대로 유지 (state도 유지)
  if (presenceDocId === docId && presenceWs && presenceWs.readyState === 1) return;
  presenceDocId = docId;
  if (!presenceByDoc.has(docId)) {
    presenceByDoc.set(docId, []);
  }
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const url = `${proto}//${location.host}/api/ws?docId=${docId}`;
  try {
    presenceWs = new WebSocket(url);
  } catch {
    return;
  }
  presenceWs.onmessage = (event) => {
    try {
      const msg = JSON.parse(event.data as string);
      if (msg && msg.type === 'presence' && msg.docId === docId) {
        presenceByDoc.set(docId, (msg.users ?? []) as PresenceUser[]);
        emitPresenceUpdate(docId);
        return;
      }
      if (msg && msg.type === 'edit_request' && msg.docId === docId) {
        for (const fn of editRequestListeners) {
          try { fn({ requesterId: msg.requesterId, requesterName: msg.requesterName, docId: msg.docId }); } catch { /* ignore */ }
        }
        return;
      }
      if (msg && msg.type === 'edit_response' && msg.docId === docId) {
        for (const fn of editResponseListeners) {
          try { fn({ userId: msg.userId, userName: msg.userName, accept: !!msg.accept, docId: msg.docId }); } catch { /* ignore */ }
        }
        return;
      }
      if (msg && msg.type === 'typing' && msg.docId === docId) {
        for (const fn of typingListeners) {
          try { fn({ userId: msg.userId, userName: msg.userName, delta: msg.delta ?? null, fullDraft: typeof msg.fullDraft === 'string' ? msg.fullDraft : null, cursor: typeof msg.cursor === 'number' ? msg.cursor : null, docId: msg.docId }); } catch { /* ignore */ }
        }
        return;
      }
    } catch { /* ignore */ }
  };
  const ws = presenceWs;
  presenceWs.onopen = () => {
    // 즉시 ping해서 서버에 연결 확인
    try { ws.send(JSON.stringify({ type: 'ping', docId, userId: myId(), userName })); } catch { /* ignore */ }
    // 10초마다 ping
    if (presencePingTimer) clearInterval(presencePingTimer);
    presencePingTimer = setInterval(() => {
      try { ws.send(JSON.stringify({ type: 'ping', docId, userId: myId(), userName })); } catch { /* ignore */ }
    }, 10_000);
    // 재연결 — 편집 상태 복원 후 재전송
    try { ws.send(JSON.stringify({ type: 'editing', docId, userId: myId(), userName: '', editing: lastEditing })); } catch { /* ignore */ }
  };
  presenceWs.onclose = () => {
    if (presencePingTimer) clearInterval(presencePingTimer);
    presencePingTimer = null;
    // 연결 끊김 — 같은 문서에 그대로 있으면 잠시 후 자동 재연결
    if (presenceDocId === docId && presenceWs === ws) {
      setTimeout(() => {
        if (presenceDocId === docId) startPresence(docId, userName);
      }, 2000);
    }
  };
  presenceWs.onerror = () => {
    // close 이벤트가 이어서 옴
  };
}

export function stopPresence(): void {
  if (presencePingTimer) clearInterval(presencePingTimer);
  presencePingTimer = null;
  if (presenceWs) {
    try {
      if (presenceWs.readyState === 1) {
        presenceWs.send(JSON.stringify({ type: 'leave', docId: presenceDocId, userId: myId(), userName: '' }));
      }
      presenceWs.close();
    } catch { /* ignore */ }
    presenceWs = null;
  }
  if (presenceDocId) {
    presenceByDoc.delete(presenceDocId);
  }
  presenceDocId = null;
}

