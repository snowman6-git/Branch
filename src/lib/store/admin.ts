import { fetchJson } from './http';
import type { RateLimitConfig, RateLimitResult, ServerLogEntry, TrafficStats, DbStats, ServerStats, OrphanImage, OrphanImagesResult } from './types';


export async function fetchRateLimits(): Promise<RateLimitResult> {
  const body = await fetchJson('/api/admin/rate-limits');
  return {
    config: body.config as RateLimitConfig,
    excludedIps: (body.excludedIps ?? []) as string[],
  };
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

