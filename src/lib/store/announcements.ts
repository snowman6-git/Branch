import { fetchJson } from './http';
import type { Announcement } from './types';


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

