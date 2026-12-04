// 서버 로그 + 트래픽 통계 — 로그는 메모리 링버퍼, 트래픽 통계는 DB에 영속화.
// 프로세스 재시작에도 누적 요청 수/고유 IP/바이트를 유지한다.
import { db } from './db';

export interface ServerLogEntry {
  id: number;
  ts: string;
  method: string;
  path: string;
  status: number;
  ip: string;
  durationMs: number;
  userAgent: string;
}

export interface TrafficStats {
  total: number;
  today: number;
  totalBytes: number;
  todayBytes: number;
  uniqueIps: number;
  topIps: Array<{ ip: string; count: number }>;
  topToday: Array<{ ip: string; count: number }>;
}

export interface DbStats {
  sizeBytes: number;
  pageCount: number;
  pageSize: number;
}

export interface ServerStats {
  db: DbStats;
  traffic: TrafficStats;
  logs: ServerLogEntry[];
  uptimeSeconds: number;
}

const LOG_CAP = 200;
const startedAt = Date.now();
let nextId = 1;

const logs: ServerLogEntry[] = [];

// ---- 트래픽 통계 영속화 ----
interface TrafficRow {
  total_requests: number;
  total_bytes: number;
  today_key: string;
  today_requests: number;
  today_bytes: number;
  lifetime_ips: string;  // JSON {ip: count}
  today_ips: string;     // JSON {ip: count}
}

function loadTraffic(): TrafficRow | null {
  try {
    const row = db.query('SELECT total_requests, total_bytes, today_key, today_requests, today_bytes, lifetime_ips, today_ips FROM traffic_stats WHERE id = 1').get() as TrafficRow | undefined;
    if (!row) return null;
    return { ...row, lifetime_ips: row.lifetime_ips ?? '{}', today_ips: row.today_ips ?? '{}' };
  } catch {
    return null;
  }
}

function saveTraffic(row: TrafficRow): void {
  try {
    db.query(`
      INSERT INTO traffic_stats (id, total_requests, total_bytes, today_key, today_requests, today_bytes, lifetime_ips, today_ips, updated_at)
      VALUES (1, ?, ?, ?, ?, ?, ?, ?, strftime('%Y-%m-%dT%H:%M:%S','now') || 'Z')
      ON CONFLICT(id) DO UPDATE SET
        total_requests = excluded.total_requests,
        total_bytes = excluded.total_bytes,
        today_key = excluded.today_key,
        today_requests = excluded.today_requests,
        today_bytes = excluded.today_bytes,
        lifetime_ips = excluded.lifetime_ips,
        today_ips = excluded.today_ips,
        updated_at = excluded.updated_at
    `).run(row.total_requests, row.total_bytes, row.today_key, row.today_requests, row.today_bytes, row.lifetime_ips, row.today_ips);
  } catch (e) { /* 저장 실패는 무시 — 메모리 값으로 계속 동작 */ console.warn('[logger] traffic 저장 실패:', (e as Error).message); }
}

const traffic = {
  totalRequests: 0,
  totalBytes: 0,
  todayKey: '',
  todayRequests: 0,
  todayBytes: 0,
  lifetimeIps: new Map<string, number>(),
  todayIps: new Map<string, number>(),
};

// 부팅 시 DB에서 복원
(function initTraffic() {
  try {
    const row = loadTraffic();
    if (row) {
      traffic.totalRequests = row.total_requests;
      traffic.totalBytes = row.total_bytes;
      traffic.todayKey = row.today_key;
      traffic.todayRequests = row.today_requests;
      traffic.todayBytes = row.today_bytes;
      try {
        const m = JSON.parse(row.lifetime_ips) as Record<string, number>;
        for (const [k, v] of Object.entries(m)) traffic.lifetimeIps.set(k, v);
      } catch (e) {
        // 손상된 JSON은 무시 — 복원 실패는 새 값으로 대체
        console.warn('[logger] lifetime_ips JSON parse 실패:', (e as Error).message);
      }
      try {
        const m2 = JSON.parse(row.today_ips) as Record<string, number>;
        for (const [k, v] of Object.entries(m2)) traffic.todayIps.set(k, v);
      } catch (e) {
        console.warn('[logger] today_ips JSON parse 실패:', (e as Error).message);
      }
    }
  } catch { /* 복원 실패는 무시 */ }
})();

function parseToday(): boolean {
  const key = dayKey(Date.now());
  if (key !== traffic.todayKey) {
    traffic.todayKey = key;
    traffic.todayRequests = 0;
    traffic.todayBytes = 0;
    traffic.todayIps.clear();
    return true;
  }
  return false;
}

function persistTraffic(): void {
  saveTraffic({
    total_requests: traffic.totalRequests,
    total_bytes: traffic.totalBytes,
    today_key: traffic.todayKey,
    today_requests: traffic.todayRequests,
    today_bytes: traffic.todayBytes,
    lifetime_ips: JSON.stringify(Object.fromEntries(traffic.lifetimeIps)),
    today_ips: JSON.stringify(Object.fromEntries(traffic.todayIps)),
  });
}

function dayKey(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

export function recordRequest(entry: { method: string; path: string; status: number; ip: string; durationMs: number; userAgent: string; bytes?: number }): void {
  parseToday(); // 날짜 전환 처리 (오늘 요청/바이트/오늘 IP 리셋)

  const now = Date.now();
  const entry2: ServerLogEntry = {
    id: nextId++,
    ts: new Date(now).toISOString(),
    method: entry.method,
    path: entry.path,
    status: entry.status,
    ip: entry.ip,
    durationMs: entry.durationMs,
    userAgent: entry.userAgent.slice(0, 120),
  };
  logs.push(entry2);
  if (logs.length > LOG_CAP) logs.shift();

  const bytes = entry.bytes ?? 0;
  traffic.totalRequests++;
  traffic.totalBytes += bytes;
  traffic.todayRequests++;
  traffic.todayBytes += bytes;
  traffic.lifetimeIps.set(entry2.ip, (traffic.lifetimeIps.get(entry2.ip) ?? 0) + 1);
  traffic.todayIps.set(entry2.ip, (traffic.todayIps.get(entry2.ip) ?? 0) + 1);
  persistTraffic();
}

function dbSizeBytes(): DbStats {
  try {
    const pageCount = (db.query('PRAGMA page_count').get() as { page_count: number } | undefined)?.page_count ?? 0;
    const pageSize = (db.query('PRAGMA page_size').get() as { page_size: number } | undefined)?.page_size ?? 0;
    return { sizeBytes: pageCount * pageSize, pageCount, pageSize };
  } catch {
    return { sizeBytes: 0, pageCount: 0, pageSize: 0 };
  }
}

export function getServerStats(): ServerStats {
  const sorted = [...traffic.lifetimeIps.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([ip, count]) => ({ ip, count }));
  const sortedToday = [...traffic.todayIps.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([ip, count]) => ({ ip, count }));
  return {
    db: dbSizeBytes(),
    traffic: {
      total: traffic.totalRequests,
      today: traffic.todayRequests,
      totalBytes: traffic.totalBytes,
      todayBytes: traffic.todayBytes,
      uniqueIps: traffic.lifetimeIps.size,
      topIps: sorted,
      topToday: sortedToday,
    },
    logs: [...logs].reverse().slice(0, 200),
    uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
  };
}

export function resetLogger(): void {
  logs.length = 0;
  nextId = 1;
  traffic.totalRequests = 0;
  traffic.totalBytes = 0;
  traffic.todayKey = '';
  traffic.todayRequests = 0;
  traffic.todayBytes = 0;
  traffic.lifetimeIps.clear();
  traffic.todayIps.clear();
  try {
    db.query('DELETE FROM traffic_stats WHERE id = 1').run();
  } catch (e) { console.warn('[logger] traffic 삭제 실패:', (e as Error).message); }
}
