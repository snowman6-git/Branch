import { fetchJson } from './http';
import type { FeedbackComment } from './types';

export async function fetchComments(feedbackId: number): Promise<FeedbackComment[]> {
  const body = await fetchJson(`/api/feedback/${feedbackId}/comments`);
  return (body.comments ?? []) as FeedbackComment[];
}

export async function addComment(feedbackId: number, body: string): Promise<FeedbackComment> {
  const res = await fetchJson(`/api/feedback/${feedbackId}/comments`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ body }),
  });
  return res.comment as FeedbackComment;
}

export async function deleteComment(commentId: number): Promise<void> {
  await fetchJson(`/api/feedback/comments/${commentId}`, { method: 'DELETE' });
}
