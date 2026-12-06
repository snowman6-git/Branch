import type { Doc, DocType, HistoryItem, RevisionItem } from '../types';
import { store } from './state.svelte';
import { fetchJson } from './http';
import { loadAll } from './loadAll';
import type { DiffLine, DiffPayload, DocVisibility } from './types';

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


export async function fetchHistoryRevisions(docId: number): Promise<import('../types').RevisionItem[]> {
  const body = await fetchJson(`/api/docs/${docId}/revisions`);
  return (body.revisions ?? []) as import('../types').RevisionItem[];
}

export async function fetchDiff(docId: number, revisionId: number): Promise<DiffPayload> {
  const body = await fetchJson(`/api/docs/${docId}/revisions/${revisionId}/diff`);
  return body as DiffPayload;
}

export async function rollbackRevision(docId: number, revisionId: number): Promise<import('../types').Doc> {
  const body = await fetchJson(`/api/docs/${docId}/rollback`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ revisionId }),
  });
  const row = store.docs.find((d) => d.id === docId);
  if (row && body.doc) Object.assign(row, body.doc as import('../types').Doc);
  return body.doc as import('../types').Doc;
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


export interface DocViewer {
  userId: number;
  name: string;
  username: string;
  avatar: string | null;
  viewedAt: string;
}

export async function fetchDocViewers(docId: number): Promise<{ viewers: DocViewer[]; count: number }> {
  const body = await fetchJson(`/api/docs/${docId}/viewers`);
  return { viewers: (body.viewers ?? []) as DocViewer[], count: (body.count as number) ?? 0 };
}

export async function fetchMyViewedDocs(limit = 1, offset = 0): Promise<{ docs: import('../types').Doc[]; total: number; limit: number; offset: number }> {
  const body = await fetchJson(`/api/users/me/viewed-docs?limit=${limit}&offset=${offset}`);
  return {
    docs: (body.docs ?? []) as import('../types').Doc[],
    total: (body.total as number) ?? 0,
    limit: (body.limit as number) ?? limit,
    offset: (body.offset as number) ?? offset,
  };
}
