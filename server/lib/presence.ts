// 라이브 투게더 presence — 인메모리 세션 추적 (서버 재시작 시 초기화)

export interface PresenceEntry {
  userId: number;
  name: string;
  avatar: string | null;
  color: string;
  lastSeen: number;
  editing: boolean;
  guest?: boolean;
}

export interface PresenceState {
  docId: number;
  users: PresenceEntry[];
}

const presenceByDoc = new Map<number, Map<number, PresenceEntry>>();
const STALE_MS = 90_000; // 90초 이상 못 본 유저는 정리 (백그라운드 탭은 ping이 1분 단위로 스로틀될 수 있음)
const GUEST_STALE_MS = 30_000; // 게스트는 30초로 더 빨리 정리 (노이즈 감소)
const PRESENCE_COLORS = [
  '#e07a5f', // 코랄
  '#81b29a', // 세이지
  '#6d9dc5', // 스카이
  '#d4a843', // 골드
  '#a77db8', // 라벤더
  '#5bc0de', // 시안
  '#ff6b8a', // 핑크
  '#7fd1b9', // 민트
];

function colorForUser(userId: number): string {
  return PRESENCE_COLORS[userId % PRESENCE_COLORS.length];
}

export function joinPresence(docId: number, userId: number, name: string, avatar: string | null = null, opts?: { guest?: boolean }): PresenceEntry {
  let map = presenceByDoc.get(docId);
  if (!map) {
    map = new Map();
    presenceByDoc.set(docId, map);
  }
  const entry: PresenceEntry = { userId, name, avatar, color: colorForUser(userId), lastSeen: Date.now(), editing: false, guest: opts?.guest === true ? true : undefined };
  map.set(userId, entry);
  return entry;
}

export function leavePresence(docId: number, userId: number): void {
  const map = presenceByDoc.get(docId);
  if (map) {
    map.delete(userId);
    if (map.size === 0) presenceByDoc.delete(docId);
  }
}

export function setEditing(docId: number, userId: number, editing: boolean): void {
  const map = presenceByDoc.get(docId);
  if (map) {
    const entry = map.get(userId);
    if (entry) {
      entry.editing = editing;
      entry.lastSeen = Date.now();
    }
  }
}

export function pingPresence(docId: number, userId: number): void {
  const map = presenceByDoc.get(docId);
  if (map) {
    const entry = map.get(userId);
    if (entry) entry.lastSeen = Date.now();
  }
}

export function pruneStalePresence(): Array<{ docId: number; removed: number[] }> {
  const now = Date.now();
  const removed: Array<{ docId: number; removed: number[] }> = [];
  for (const [docId, map] of presenceByDoc.entries()) {
    const toRemove: number[] = [];
    for (const [userId, entry] of map.entries()) {
      const limit = entry.guest ? GUEST_STALE_MS : STALE_MS;
      if (now - entry.lastSeen > limit) toRemove.push(userId);
    }
    if (toRemove.length > 0) {
      for (const uid of toRemove) map.delete(uid);
      removed.push({ docId, removed: toRemove });
      if (map.size === 0) presenceByDoc.delete(docId);
    }
  }
  return removed;
}

export function getPresence(docId: number): PresenceEntry[] {
  const map = presenceByDoc.get(docId);
  if (!map) return [];
  pruneStalePresence();
  const map2 = presenceByDoc.get(docId);
  if (!map2) return [];
  return [...map2.values()];
}

export function getPresenceMap(): Map<number, PresenceEntry[]> {
  pruneStalePresence();
  const out = new Map<number, PresenceEntry[]>();
  for (const [docId, map] of presenceByDoc.entries()) {
    if (map.size > 0) out.set(docId, [...map.values()]);
  }
  return out;
}

export function resetPresence(): void {
  presenceByDoc.clear();
}
