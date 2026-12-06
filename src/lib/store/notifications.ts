import { fetchJson } from './http';
import type { NotificationItem } from './types';

export async function fetchNotifications(): Promise<{ notifications: NotificationItem[]; unreadCount: number }> {
  const body = await fetchJson('/api/notifications');
  return {
    notifications: (body.notifications ?? []) as NotificationItem[],
    unreadCount: (body.unreadCount as number) ?? 0,
  };
}

export async function markNotificationRead(id: number): Promise<number> {
  const body = await fetchJson(`/api/notifications/${id}/read`, { method: 'PATCH' });
  return (body.unreadCount as number) ?? 0;
}

export async function markAllNotificationsRead(): Promise<number> {
  const body = await fetchJson('/api/notifications/read-all', { method: 'PATCH' });
  return (body.unreadCount as number) ?? 0;
}
