import { store } from './state.svelte';
import { fetchJson } from './http';
import { loadAll } from './loadAll';
import type { Me } from './types';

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

