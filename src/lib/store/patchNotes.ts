import { fetchJson } from './http';
import type { PatchNote } from './types';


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

