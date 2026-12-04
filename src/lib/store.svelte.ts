import type { Doc, DocType, HistoryItem, Group, GroupUser } from './types';

export type DocVisibility = 'public' | 'password' | 'members';

export interface Me {
  id: number;
  username: string;
  name: string;
  role: string;
  status: 'pending' | 'approved' | 'rejected';
  initial: string;
  avatar: string | null;
  theme: 'light' | 'dark';
  default_visibility: 'public' | 'password' | 'members';
  default_groups: Array<{ id: number; name: string }>;
  primary_group: { id: number; name: string } | null;
  groups: Array<{ id: number; name: string }>;
}

export interface Stats {
  total: number;
  root: number;
  branch: number;
  fork: number;
  users: number;
}

export const store = $state({
  docs: [] as Doc[],
  me: null as Me | null,
  stats: { total: 0, root: 0, branch: 0, fork: 0, users: 0 } as Stats,
  loaded: false,
  loadError: null as string | null,
});

export async function signup(input: { username: string; name: string; password: string; keep?: boolean }): Promise<Me> {
  const body = await fetchJson('/api/auth/signup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  store.me = body.me as Me;
  // 로그인 후 잠금 상태를 갱신 — 게스트 상태로 불러온 문서(locked)를 재조회
  await loadAll();
  return store.me;
}

export async function login(input: { username: string; password: string; keep?: boolean }): Promise<Me> {
  const body = await fetchJson('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  store.me = body.me as Me;
  // 로그인 후 잠금 상태를 갱신 — 게스트 상태로 불러온 문서(locked)를 재조회
  await loadAll();
  return store.me;
}

export async function uploadImage(file: File): Promise<string> {
  const form = new FormData();
  form.append('file', file);
  const res = await fetch('/api/uploads', { method: 'POST', body: form });
  if (!res.ok) {
    let msg = `${res.status}`;
    try {
      const b = await res.json();
      if (b?.error) msg = b.error;
    } catch {}
    throw new Error(msg);
  }
  const body = await res.json();
  return body.url as string;
}

export async function setMeName(name: string): Promise<Me> {
  const body = await fetchJson('/api/me/name', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
  });
  store.me = body.me as Me;
  return store.me;
}

export async function setMeTheme(theme: 'light' | 'dark'): Promise<Me> {
  const body = await fetchJson('/api/me/theme', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ theme }),
  });
  store.me = body.me as Me;
  return store.me;
}

export async function setMeDefaults(input: { visibility?: 'public' | 'password' | 'members'; groups?: number[] }): Promise<Me> {
  const body = await fetchJson('/api/me/defaults', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  store.me = body.me as Me;
  return store.me;
}

export async function setPrimaryGroup(groupId: number | null): Promise<Me> {
  const body = await fetchJson('/api/me/primary-group', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ groupId }),
  });
  store.me = body.me as Me;
  return store.me;
}

export async function setAvatar(url: string | null): Promise<Me> {
  const body = await fetchJson('/api/me/avatar', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url }),
  });
  store.me = body.me as Me;
  return store.me;
}

export async function logout(): Promise<void> {
  await fetchJson('/api/auth/logout', { method: 'POST' });
  store.me = null;
}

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

let fetching: Promise<void> | null = null;

const FETCH_TIMEOUT_MS = 10000;

async function fetchJson(url: string, init?: RequestInit) {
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

export async function loadAll(): Promise<void> {
  if (fetching) return fetching;
  fetching = (async () => {
    // 이미 데이터가 있으면(백그라운드/전면 전환 후 조용한 갱신) 에러를 페이지 전체를 대체하지 않게 한다
    const hasExistingData = store.loaded && store.docs.length > 0;
    try {
      const [docsRes, meRes, statsRes] = await Promise.all([
        fetchJson('/api/docs'),
        fetchJson('/api/me'),
        fetchJson('/api/stats').catch(() => ({ total: 0, root: 0, branch: 0, fork: 0, users: 0 })),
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
      fetching = null;
    }
  })();
  return fetching;
}

export async function createDoc(input: { title: string; parent?: string | null; type?: DocType; visibility?: DocVisibility; groups?: number[]; password?: string; body?: string; summary?: string; memo?: string }): Promise<Doc> {
  const body = await fetchJson('/api/docs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  await loadAll();
  return body.doc as Doc;
}

export async function fetchGroups(): Promise<Array<{ id: number; name: string }>> {
  const body = await fetchJson('/api/groups');
  return (body.groups ?? []) as Array<{ id: number; name: string }>;
}

export async function updateDoc(id: number, input: { title?: string; summary?: string; body?: string; visibility?: DocVisibility; groups?: number[]; password?: string; memo?: string; expectedVersion?: number }): Promise<Doc> {
  const body = await fetchJson(`/api/docs/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const row = store.docs.find((d) => d.id === id);
  if (row) Object.assign(row, body.doc as Doc);
  return body.doc as Doc;
}

export async function deleteDoc(id: number): Promise<void> {
  await fetchJson(`/api/docs/${id}`, { method: 'DELETE' });
  store.docs = store.docs.filter((d) => d.id !== id);
}

export async function unlockDoc(id: number, password: string): Promise<Doc> {
  const body = await fetchJson(`/api/docs/${id}/unlock`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  });
  const row = store.docs.find((d) => d.id === id);
  if (row) Object.assign(row, body.doc as Doc);
  return body.doc as Doc;
}

export async function setDocPassword(id: number, password: string | null): Promise<Doc> {
  const body = await fetchJson(`/api/docs/${id}/password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  });
  const row = store.docs.find((d) => d.id === id);
  if (row) Object.assign(row, body.doc as Doc);
  return body.doc as Doc;
}

export async function removeDocPassword(id: number): Promise<Doc> {
  const body = await fetchJson(`/api/docs/${id}/password`, { method: 'DELETE' });
  const row = store.docs.find((d) => d.id === id);
  if (row) Object.assign(row, body.doc as Doc);
  return body.doc as Doc;
}

export interface AdminGroups {
  groups: Group[];
}

export interface PendingUser {
  id: number;
  username: string;
  name: string;
  role: string;
  initial: string;
  avatar: string | null;
  primary_group: { id: number; name: string } | null;
  groups: Array<{ id: number; name: string }>;
}

export async function fetchPendingUsers(): Promise<PendingUser[]> {
  const body = await fetchJson('/api/admin/pending-users');
  return (body.users ?? []) as PendingUser[];
}

export async function approveUser(id: number, groupId?: number): Promise<PendingUser> {
  const body = await fetchJson(`/api/admin/users/${id}/approve`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(groupId ? { groupId } : {}),
  });
  return body.me as PendingUser;
}

export interface PatchNote {
  id: number;
  author_id: number;
  category: 'bug' | 'feature' | 'security' | 'optimization';
  body: string;
  created_at: string;
  updated_at: string;
  author_name: string;
  author_username: string;
  author_avatar: string | null;
  author_primary_group: string | null;
}

export async function fetchPatchNotes(): Promise<PatchNote[]> {
  const body = await fetchJson('/api/patch-notes');
  return (body.patchNotes ?? []) as PatchNote[];
}

export async function addPatchNote(category: 'bug' | 'feature' | 'security' | 'optimization', body: string): Promise<PatchNote> {
  const res = await fetchJson('/api/patch-notes', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ category, body }),
  });
  return res.patchNote as PatchNote;
}

export async function deletePatchNote(id: number): Promise<void> {
  await fetchJson(`/api/patch-notes/${id}`, { method: 'DELETE' });
}

export interface Announcement {
  id: number;
  author_id: number;
  body: string;
  is_active: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  author_name: string;
  author_username: string;
  author_avatar: string | null;
}

export async function fetchAnnouncements(): Promise<Announcement[]> {
  const body = await fetchJson('/api/announcements');
  return (body.announcements ?? []) as Announcement[];
}

export async function createAnnouncement(body: string): Promise<Announcement> {
  const res = await fetchJson('/api/announcements', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ body }),
  });
  return res.announcement as Announcement;
}

export async function deleteAnnouncement(id: number): Promise<void> {
  await fetchJson(`/api/announcements/${id}`, { method: 'DELETE' });
}

export interface FeedbackItem {
  id: number;
  author_id: number;
  body: string;
  status: 'unverified' | 'done' | 'progress' | 'pending' | 'rejected';
  created_at: string;
  updated_at: string;
  author_name: string;
  author_username: string;
  author_avatar: string | null;
  author_primary_group: string | null;
  likes: number;
  dislikes: number;
  my_vote: 'like' | 'dislike' | null;
}

export async function fetchFeedback(): Promise<FeedbackItem[]> {
  const body = await fetchJson('/api/feedback');
  return (body.feedback ?? []) as FeedbackItem[];
}

export async function addFeedback(body: string): Promise<FeedbackItem> {
  const res = await fetchJson('/api/feedback', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ body }),
  });
  return res.feedback as FeedbackItem;
}

export async function setFeedbackStatus(id: number, status: 'unverified' | 'done' | 'progress' | 'pending' | 'rejected'): Promise<FeedbackItem> {
  const body = await fetchJson(`/api/feedback/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status }),
  });
  return body.feedback as FeedbackItem;
}

export async function deleteFeedback(id: number): Promise<void> {
  await fetchJson(`/api/feedback/${id}`, { method: 'DELETE' });
}

export async function submitVote(id: number, vote: 'like' | 'dislike'): Promise<FeedbackItem> {
  const body = await fetchJson(`/api/feedback/${id}/vote`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ vote }),
  });
  return body.feedback as FeedbackItem;
}

export async function rejectUser(id: number): Promise<PendingUser> {
  const body = await fetchJson(`/api/admin/users/${id}/reject`, { method: 'POST' });
  return body.me as PendingUser;
}

export interface RateLimitConfig {
  windowSec: number;
  categories: {
    signup: number;
    login: number;
    dbWrite: number;
    dbRead: number;
    default: number;
  };
}

export interface RateLimitResult {
  config: RateLimitConfig;
  excludedIps: string[];
}

export async function fetchRateLimits(): Promise<RateLimitResult> {
  const body = await fetchJson('/api/admin/rate-limits');
  return {
    config: body.config as RateLimitConfig,
    excludedIps: (body.excludedIps ?? []) as string[],
  };
}

export interface ServerLogEntry {
  id: number;
  ts: string;
  method: string;
  path: string;
  status: number;
  ip: string;
  durationMs: number;
  userAgent: string;
}

export interface TrafficStats {
  total: number;
  today: number;
  totalBytes: number;
  todayBytes: number;
  uniqueIps: number;
  topIps: Array<{ ip: string; count: number }>;
  topToday: Array<{ ip: string; count: number }>;
}

export interface DbStats {
  sizeBytes: number;
  pageCount: number;
  pageSize: number;
}

export interface ServerStats {
  db: DbStats;
  traffic: TrafficStats;
  logs: ServerLogEntry[];
  uptimeSeconds: number;
}

export interface OrphanImage {
  filename: string;
  sizeBytes: number;
  mtimeMs: number;
  recent: boolean;
}

export interface OrphanImagesResult {
  orphans: OrphanImage[];
  totalBytes: number;
  count: number;
  deleted?: number;
  freedBytes?: number;
}

export async function fetchServerStats(): Promise<ServerStats> {
  return await fetchJson('/api/admin/server-stats') as ServerStats;
}

export async function fetchOrphanImages(): Promise<OrphanImagesResult> {
  return await fetchJson('/api/admin/orphan-images') as OrphanImagesResult;
}

export async function deleteOrphanImage(filename: string): Promise<OrphanImagesResult> {
  const body = await fetchJson(`/api/admin/orphan-images/${encodeURIComponent(filename)}`, { method: 'DELETE' });
  return body as OrphanImagesResult;
}

export async function deleteAllOrphanImages(): Promise<OrphanImagesResult> {
  const body = await fetchJson('/api/admin/orphan-images', { method: 'DELETE' });
  return body as OrphanImagesResult;
}

export async function updateRateLimits(input: { windowSec?: number; categories?: Partial<RateLimitConfig['categories']> }): Promise<RateLimitResult> {
  const body = await fetchJson('/api/admin/rate-limits', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  return {
    config: body.config as RateLimitConfig,
    excludedIps: (body.excludedIps ?? []) as string[],
  };
}

export async function fetchAdminGroups(): Promise<AdminGroups> {
  const body = await fetchJson('/api/admin/groups');
  return { groups: (body.groups ?? []) as Group[] };
}

export async function fetchAdminUsers(): Promise<GroupUser[]> {
  const body = await fetchJson('/api/admin/users');
  return (body.users ?? []) as GroupUser[];
}

export async function fetchGroupMembers(groupId: number): Promise<Array<{ userId: number; name: string; username: string; role: string; avatar: string | null; primaryGroup: string | null }>> {
  const body = await fetchJson(`/api/admin/groups/${groupId}/members`);
  return (body.members ?? []) as Array<{ userId: number; name: string; username: string; role: string; avatar: string | null; primaryGroup: string | null }>;
}

export async function createGroup(name: string): Promise<Group> {
  const body = await fetchJson('/api/admin/groups', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
  });
  return body.group as Group;
}

export async function updateGroup(id: number, name: string): Promise<Group> {
  const body = await fetchJson(`/api/admin/groups/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
  });
  return body.group as Group;
}

export async function removeGroup(id: number): Promise<void> {
  await fetchJson(`/api/admin/groups/${id}`, { method: 'DELETE' });
}

export async function addGroupMember(groupId: number, userId: number): Promise<void> {
  await fetchJson(`/api/admin/groups/${groupId}/members`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId }),
  });
}

export async function removeGroupMember(groupId: number, userId: number): Promise<void> {
  await fetchJson(`/api/admin/groups/${groupId}/members/${userId}`, { method: 'DELETE' });
}

export async function setUserRole(userId: number, role: string): Promise<Me> {
  const body = await fetchJson(`/api/admin/users/${userId}/role`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ role }),
  });
  // 내 역할이 바뀐 경우 반영
  if (store.me?.id === userId && body.me) store.me = body.me as Me;
  return body.me as Me;
}

export async function fetchDocHistory(docId: number): Promise<HistoryItem[]> {
  const body = await fetchJson(`/api/docs/${docId}/history`);
  return (body.history ?? []) as HistoryItem[];
}

export async function addDocHistoryEntry(docId: number, action: string, changes: string): Promise<HistoryItem[]> {
  const body = await fetchJson(`/api/docs/${docId}/history`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, changes }),
  });
  return (body.history ?? []) as HistoryItem[];
}

export async function updateDocHistoryEntry(docId: number, historyId: number, changes: string): Promise<HistoryItem[]> {
  const body = await fetchJson(`/api/docs/${docId}/history/${historyId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ changes }),
  });
  return (body.history ?? []) as HistoryItem[];
}

export interface SSEEvent {
  type: 'docs' | 'groups' | 'pending' | 'history' | 'stats' | 'users' | 'announcement';
  docId?: number;
  groupId?: number;
  userId?: number;
}

// ---- 라이브 투게더 presence (WebSocket) ----
export interface PresenceUser {
  userId: number;
  name: string;
  avatar: string | null;
  color: string;
  lastSeen: number;
  editing: boolean;
}

const presenceByDoc = new Map<number, PresenceUser[]>();
let presenceWs: WebSocket | null = null;
let presenceDocId: number | null = null;
let presencePingTimer: any = null;

export function getPresence(docId: number): PresenceUser[] {
  return presenceByDoc.get(docId) ?? [];
}

export function clearPresenceForDoc(docId: number): void {
  presenceByDoc.delete(docId);
}

export interface EditRequestEvent {
  requesterId: number;
  requesterName: string;
  docId: number;
}

export interface EditResponseEvent {
  userId: number;
  userName: string;
  accept: boolean;
  docId: number;
}

let lastEditing = false;
export function sendEditingState(docId: number, editing: boolean): void {
  lastEditing = editing;
  try {
    presenceWs?.send(JSON.stringify({ type: 'editing', docId, userId: 0, userName: '', editing }));
  } catch { /* ignore */ }
}

export function sendEditRequest(docId: number, userName: string): void {
  try {
    presenceWs?.send(JSON.stringify({ type: 'edit_request', docId, userId: 0, userName }));
  } catch { /* ignore */ }
}

export function sendEditResponse(docId: number, accept: boolean, requesterId: number, userName: string): void {
  try {
    presenceWs?.send(JSON.stringify({ type: 'edit_response', docId, userId: 0, userName, accept, requesterId }));
  } catch { /* ignore */ }
}

export function sendTyping(docId: number, userName: string, text: string): void {
  try {
    presenceWs?.send(JSON.stringify({ type: 'typing', docId, userId: 0, userName, text }));
  } catch { /* ignore */ }
}

let editRequestListeners = new Set<(e: EditRequestEvent) => void>();
let editResponseListeners = new Set<(e: EditResponseEvent) => void>();
export type TypingEvent = { userId: number; userName: string; text: string; docId: number };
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
          try { fn({ userId: msg.userId, userName: msg.userName, text: msg.text ?? '', docId: msg.docId }); } catch { /* ignore */ }
        }
        return;
      }
    } catch { /* ignore */ }
  };
  const ws = presenceWs;
  presenceWs.onopen = () => {
    // 즉시 ping해서 서버에 연결 확인
    try { ws.send(JSON.stringify({ type: 'ping', docId, userId: 0, userName })); } catch { /* ignore */ }
    // 10초마다 ping
    if (presencePingTimer) clearInterval(presencePingTimer);
    presencePingTimer = setInterval(() => {
      try { ws.send(JSON.stringify({ type: 'ping', docId, userId: 0, userName })); } catch { /* ignore */ }
    }, 10_000);
    // 재연결 — 편집 상태 복원 후 재전송
    try { ws.send(JSON.stringify({ type: 'editing', docId, userId: 0, userName: '', editing: lastEditing })); } catch { /* ignore */ }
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
        presenceWs.send(JSON.stringify({ type: 'leave', docId: presenceDocId, userId: 0, userName: '' }));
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

function emitSSEEvent(data: SSEEvent): void {
  for (const fn of sseListeners) {
    try { fn(data); } catch { /* 한 리스너 실패가 전체를 막지 않음 */ }
  }
  // docs/groups/users/stats — 앱 전역 데이터 재조회
  if (data.type === 'docs' || data.type === 'groups' || data.type === 'users' || data.type === 'stats') {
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

export async function fetchHistoryRevisions(docId: number): Promise<import('./types').RevisionItem[]> {
  const body = await fetchJson(`/api/docs/${docId}/revisions`);
  return (body.revisions ?? []) as import('./types').RevisionItem[];
}

export interface DiffLine { type: 'add' | 'remove' | 'context'; line: string; }
export interface DiffPayload { lines: DiffLine[]; overflow: number; summary: string | null; }

export async function fetchDiff(docId: number, revisionId: number): Promise<DiffPayload> {
  const body = await fetchJson(`/api/docs/${docId}/revisions/${revisionId}/diff`);
  return body as DiffPayload;
}

export async function rollbackRevision(docId: number, revisionId: number): Promise<import('./types').Doc> {
  const body = await fetchJson(`/api/docs/${docId}/rollback`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ revisionId }),
  });
  const row = store.docs.find((d) => d.id === docId);
  if (row && body.doc) Object.assign(row, body.doc as import('./types').Doc);
  return body.doc as import('./types').Doc;
}

export async function viewDoc(id: number): Promise<void> {
  try {
    const body = await fetchJson(`/api/docs/${id}/view`, { method: 'POST' });
    const row = store.docs.find((d) => d.id === id);
    if (row) Object.assign(row, body.doc as Doc);
  } catch {
    // 뷰 증가 실패는 조용히 무시 — 문서 이동은 이미 반영됨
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
