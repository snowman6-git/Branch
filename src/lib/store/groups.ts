import type { Group, GroupUser } from '../types';
import { fetchJson } from './http';
import { store } from './state.svelte';
import type { AdminGroups, PendingUser, Me } from './types';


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



export async function rejectUser(id: number): Promise<PendingUser> {
  const body = await fetchJson(`/api/admin/users/${id}/reject`, { method: 'POST' });
  return body.me as PendingUser;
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
