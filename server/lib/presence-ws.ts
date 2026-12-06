// 라이브 투게더 WS — presence 브로드캐스트 + 편집 요청 인계 + 연결 추적
import { createHash } from 'node:crypto';
import { joinPresence, leavePresence, pingPresence, setEditing, pruneStalePresence, getPresence } from './presence';
import { getSessionUserId, getUserById } from '../db';

// ---- presence 클라이언트 추적 ----
export const presenceClients = new Map<string, { ws: any; docId: number; userId: number }>();
export function registerPresenceClient(docId: number, userId: number, ws: any): void {
  presenceClients.set(`${docId}:${userId}`, { ws, docId, userId });
}
export function removePresenceClient(docId: number, userId: number, ws?: any): void {
  const key = `${docId}:${userId}`;
  const current = presenceClients.get(key);
  if (!current) return;
  if (ws && current.ws !== ws) return; // 교체된 연결의 close는 무시
  presenceClients.delete(key);
}

export function broadcastToUser(docId: number, targetUserId: number, payload: string) {
  for (const [, client] of presenceClients.entries()) {
    if (client.docId !== docId) continue;
    if (client.userId !== targetUserId) continue;
    try { client.ws.send(payload); } catch { /* skip dead connections */ }
  }
}

export function broadcastEditRequest(docId: number, requesterId: number, requesterName: string, targetUserId?: number | null) {
  const payload = JSON.stringify({
    type: 'edit_request',
    docId,
    requesterId,
    requesterName,
  });
  // 2인 이상 편집 중이면 첫 번째 편집자에게만 요청 (옵션 B)
  const firstEditor = getPresence(docId).find((u) => u.editing && u.userId !== requesterId);
  const target = targetUserId !== undefined ? targetUserId : (firstEditor?.userId ?? null);
  for (const [, client] of presenceClients.entries()) {
    if (client.docId !== docId) continue;
    if (client.userId === requesterId) continue;
    if (target !== null && client.userId !== target) continue;
    try { client.ws.send(payload); } catch { /* skip dead connections */ }
  }
}

// ---- 진행 중인 편집 요청 — 첫 편집자가 나가면 다음 편집자에게 인계 ----
const pendingEditRequests = new Map<string, { docId: number; requesterId: number; requesterName: string; targetUserId: number }>();

export function setPendingEditRequest(docId: number, requesterId: number, targetUserId: number, requesterName: string): void {
  pendingEditRequests.set(`${docId}:${requesterId}`, { docId, requesterId, requesterName, targetUserId });
}
export function clearPendingEditRequest(docId: number, requesterId: number): void {
  pendingEditRequests.delete(`${docId}:${requesterId}`);
}
export function handoffPendingRequest(docId: number, departedUserId: number): void {
  for (const [key, pending] of pendingEditRequests.entries()) {
    if (pending.docId !== docId) continue;
    if (pending.targetUserId !== departedUserId) continue;
    // 다음 편집자에게 인계
    const nextEditor = getPresence(docId).find((u) => u.editing && u.userId !== pending.requesterId);
    if (!nextEditor) { clearPendingEditRequest(docId, pending.requesterId); continue; }
    pending.targetUserId = nextEditor.userId;
    pendingEditRequests.set(key, pending);
    const payload = JSON.stringify({
      type: 'edit_request',
      docId,
      requesterId: pending.requesterId,
      requesterName: pending.requesterName,
    });
    for (const [, client] of presenceClients.entries()) {
      if (client.docId !== docId) continue;
      if (client.userId !== nextEditor.userId) continue;
      try { client.ws.send(payload); } catch { /* skip dead connections */ }
    }
  }
}

// ---- 사용자당 WS 연결 수 추적 — flood 시 커넥션 누수 방지 ----
const connectionsPerUser = new Map<number, Set<any>>();
const MAX_CONNECTIONS_PER_USER = 10;

export function trackConnection(userId: number, ws: any): boolean {
  let set = connectionsPerUser.get(userId);
  if (!set) { set = new Set(); connectionsPerUser.set(userId, set); }
  if (set.size >= MAX_CONNECTIONS_PER_USER) return false;
  set.add(ws);
  return true;
}
export function untrackConnection(userId: number, ws: any): void {
  const set = connectionsPerUser.get(userId);
  if (!set) return;
  set.delete(ws);
  if (set.size === 0) connectionsPerUser.delete(userId);
}

// ---- 세션에서 사용자 해석 (WS 핸드셰이크 공유) ----
// 식별 — 로그인 세션 우선, 없으면 게스트 쿠키 (branch_guest)
export function fetchSessionUser(headerCookie: string | undefined, ip?: string): { userId: number; name: string; avatar: string | null; guest: boolean; ip: string | null } | null {
  if (!headerCookie && !ip) return null;
  // 1) 로그인 세션
  if (headerCookie) {
    const m = headerCookie.match(/(?:^|;\s*)branch_session=([^;]+)/);
    if (m) {
      const token = decodeURIComponent(m[1]);
      if (token) {
        const tokenHash = createHash('sha256').update(token).digest('hex');
        const uid = getSessionUserId(tokenHash);
        if (uid) {
          const user = getUserById(uid);
          if (user) return { userId: uid, name: user.name, avatar: user.avatar ?? null, guest: false, ip: null };
        }
      }
    }
    // 2) 게스트 쿠키 — 브라우저당 1개 — 해시로 정수 ID 변환 (안정적, 같은 브라우저면 같은 ID)
    const gm = headerCookie.match(/(?:^|;\s*)branch_guest=([^;]+)/);
    if (gm) {
      const guestId = decodeURIComponent(gm[1]);
      if (guestId) {
        const h = createHash('sha256').update(guestId).digest('hex');
        const numericId = parseInt(h.slice(0, 8), 16); // 32비트 정수 — 유저 ID와 충돌 안 함
        return { userId: numericId, name: '게스트', avatar: null, guest: true, ip: ip ?? null };
      }
    }
  }
  // 3) 쿠키 없으면 IP 해시 — 안정적 ephemeral ID (같은 사람 같은 IP = 같은 ID)
  if (ip) {
    const h = createHash('sha256').update('ip:' + ip).digest('hex');
    const numericId = parseInt(h.slice(0, 8), 16);
    return { userId: numericId, name: '게스트', avatar: null, guest: true, ip };
  }
  return null;
}

export function broadcastPresence(docId: number, excludeWs?: any) {
  const users = getPresence(docId);
  const payload = JSON.stringify({ type: 'presence', docId, users });
  for (const [, client] of presenceClients.entries()) {
    if (excludeWs && client.ws === excludeWs) continue;
    if (client.docId !== docId) continue;
    try { client.ws.send(payload); } catch { /* skip dead connections */ }
  }
  if (excludeWs) {
    // 발신 클라이언트도 자기 presence를 보게
    const selfPayload = JSON.stringify({ type: 'presence', docId, users });
    try { excludeWs.send(selfPayload); } catch { /* skip dead connections */ }
  }
}

export function prunePresenceInterval() {
  // 제거된 docId만 브로드캐스트 — 변경 없으면 아무것도 보내지 않음
  const pruned = pruneStalePresence();
  for (const { docId } of pruned) {
    broadcastPresence(docId);
  }
}

export { joinPresence, leavePresence, pingPresence, setEditing, pruneStalePresence, getPresence };
