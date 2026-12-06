import { fetchJson } from './http';
import type { FeedbackItem } from './types';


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

export function getFeedbackSeen(userId: number): number {
  try { return Number(localStorage.getItem(`branch-feedback-seen-${userId}`) ?? 0) || 0; } catch { return 0; }
}

export function setFeedbackSeen(userId: number, ms: number): void {
  try { localStorage.setItem(`branch-feedback-seen-${userId}`, String(ms)); } catch { /* ignore */ }
}

export async function submitVote(id: number, vote: 'like' | 'dislike'): Promise<FeedbackItem> {
  const body = await fetchJson(`/api/feedback/${id}/vote`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ vote }),
  });
  return body.feedback as FeedbackItem;
}

