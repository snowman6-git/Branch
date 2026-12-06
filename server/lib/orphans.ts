// 고아 이미지 감지 + 삭제 — 소스(문서 본문 + 프로필 아바타)에서 참조하는 파일을 집합으로 구하고, 없는 파일을 고아로 판정.
import { readdirSync, statSync, unlinkSync } from 'node:fs';
import { resolve } from 'node:path';
import { UPLOADS_DIR } from './uploads';
import { listDocs, db, listPatchNotes } from '../db';

export interface OrphanImage {
  filename: string;
  sizeBytes: number;
  mtimeMs: number;
  recent: boolean; // 60초 이내 업로드 — 초안 진행 중일 수 있어 삭제 보류
}

function collectReferencedFiles(): Set<string> {
  const referenced = new Set<string>();
  // 문서 본문에서
  const docs = listDocs();
  for (const d of docs) {
    const matches = d.body.match(/!\[[^\]]*\]\(([^)]+)\)/g) ?? [];
    for (const m of matches) {
      const url = m.match(/\(([^)]+)\)/)?.[1];
      if (url?.startsWith('/api/uploads/')) {
        referenced.add(url.replace('/api/uploads/', ''));
      }
    }
  }
  // 패치노트 본문에서도
  const patchNotes = listPatchNotes();
  for (const n of patchNotes) {
    const matches = n.body.match(/!\[[^\]]*\]\(([^)]+)\)/g) ?? [];
    for (const m of matches) {
      const url = m.match(/\(([^)]+)\)/)?.[1];
      if (url?.startsWith('/api/uploads/')) {
        referenced.add(url.replace('/api/uploads/', ''));
      }
    }
  }
  // 프로필 아바타에서
  const avatars = db.query('SELECT avatar FROM users WHERE avatar IS NOT NULL').all() as Array<{ avatar: string }>;
  for (const a of avatars) {
    if (a.avatar?.startsWith('/api/uploads/')) {
      referenced.add(a.avatar.replace('/api/uploads/', ''));
    }
  }
  return referenced;
}

export function getOrphanImages(): OrphanImage[] {
  const referenced = collectReferencedFiles();
  let files: string[];
  try {
    files = readdirSync(UPLOADS_DIR);
  } catch {
    return [];
  }
  const now = Date.now();
  const orphans: OrphanImage[] = [];
  for (const f of files) {
    if (referenced.has(f)) continue;
    try {
      const stat = statSync(resolve(UPLOADS_DIR, f));
      orphans.push({
        filename: f,
        sizeBytes: stat.size,
        mtimeMs: stat.mtimeMs,
        recent: now - stat.mtimeMs < 60_000,
      });
    } catch {
      // 못 읽는 파일은 건너뜀
    }
  }
  orphans.sort((a, b) => b.sizeBytes - a.sizeBytes);
  return orphans;
}

export function deleteOrphanImage(filename: string): { ok: boolean; reason?: string } {
  if (!/^[\w.-]+$/.test(filename) || filename.includes('..')) {
    return { ok: false, reason: '잘못된 파일명이에요.' };
  }
  const filePath = resolve(UPLOADS_DIR, filename);
  if (!filePath.startsWith(UPLOADS_DIR)) {
    return { ok: false, reason: '잘못된 파일명이에요.' };
  }
  try {
    unlinkSync(filePath);
    return { ok: true };
  } catch {
    return { ok: false, reason: '파일을 찾을 수 없어요.' };
  }
}

// ---- 주기적 삭제 조건 ----
import { statfsSync } from 'node:fs';

const ONE_HOUR_MS = 60 * 60 * 1000;
const ONE_DAY_MS = 24 * ONE_HOUR_MS;
const DISK_LOW_THRESHOLD = 0.10; // 빈 공간이 10% 미만이면 "용량 부족"으로 판정
const UPLOADS_ABS = UPLOADS_DIR;

let lastDailyCleanup = 0;
let lastHourlyCheck = 0;

function isDiskFull(): boolean {
  try {
    // 업로드 경로의 파일시스템 — 한정적인 작은 디스크면 10%도 컷됨
    const stat = statfsSync(UPLOADS_ABS);
    const free = stat.bavail * stat.bsize;
    const total = stat.blocks * stat.bsize;
    if (total <= 0) return false;
    return free / total < DISK_LOW_THRESHOLD;
  } catch {
    return false;
  }
}

/**
 * 고아 이미지 정리 — 최근 60초 이내 업로드는 건너뜀.
 * 호출 트리거 조건:
 *  - 1시간 경과 (시간 조건)
 *  - 하루 1회 (일 조건)
 *  - 디스크 거의 없음 (용량 조건)
 *  - 문서 삭제 시 (문서 삭제시) — triggerCleanupOnDelete() 호출
 */
export function cleanupOrphans(): { deleted: number; freedBytes: number } {
  const orphans = getOrphanImages();
  let deleted = 0;
  let freedBytes = 0;
  for (const o of orphans) {
    if (o.recent) continue;
    const result = deleteOrphanImage(o.filename);
    if (result.ok) {
      deleted++;
      freedBytes += o.sizeBytes;
    }
  }
  lastDailyCleanup = Date.now();
  lastHourlyCheck = Date.now();
  return { deleted, freedBytes };
}

/**
 * 주기 체크 — 1시간마다 실행, 하루 1회만 실제 삭제 (없으면 스킵).
 * 디스크가 거의 없으면 무시
 */
export function maybeCleanupOrphanImages(): void {
  const now = Date.now();
  // 1시간 이내 체크면 스킵
  if (now - lastHourlyCheck < ONE_HOUR_MS) return;
  // 1일 이내 정리했으면 스킵 (하루한번)
  if (now - lastDailyCleanup < ONE_DAY_MS && !isDiskFull()) return;
  const result = cleanupOrphans();
  if (result.deleted > 0) {
    console.log(`[orphans] 정리 완료 — ${result.deleted}건 삭제, ${(result.freedBytes / 1024).toFixed(1)} KB 해제`);
  }
}

/**
 * 문서 삭제시 즉시 정리
 */
export function triggerCleanupOnDelete(): void {
  const result = cleanupOrphans();
  if (result.deleted > 0) {
    console.log(`[orphans] 문서 삭제 후 정리 — ${result.deleted}건 삭제, ${(result.freedBytes / 1024).toFixed(1)} KB 해제`);
  }
}

/** 1시간 주기 타이머 시작 — 프로세스 종료 시 자동으로 정리됨 */
export function startOrphanCleanupScheduler(): void {
  setInterval(maybeCleanupOrphanImages, ONE_HOUR_MS).unref?.();
  // 부팅 직후 한 번 (이미 1일 지났으면 즉시)
  setTimeout(() => maybeCleanupOrphanImages(), 5_000).unref?.();
}
