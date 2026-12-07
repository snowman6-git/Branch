import { db } from './db';

export interface RateLimitConfig {
  windowSec: number;
  categories: {
    signup: number;
    login: number;
    dbWrite: number;
    dbRead: number;
    default: number;
  };
}

const DEFAULT_CONFIG: RateLimitConfig = {
  windowSec: 60,
  categories: {
    signup: 5,
    login: 10,
    dbWrite: 30,
    dbRead: 120,
    default: 200,
  },
};

// 로컬 개발용 IP — 레이트리밋 제외 (배포 시 제거 가능)
// EXCLUDED_IPS env (쉼표 구분)로 오버라이드 가능
export const EXCLUDED_IPS = (process.env.EXCLUDED_IPS ?? '127.0.0.1,::1')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

// socket IP — 서버 fetch 핸들러가 주입 (TRUST_PROXY 미설정 시 사용)
let socketIp: string | null = null;
export function setSocketIp(ip: string | null): void {
  // IPv4-mapped IPv6 (::ffff:127.0.0.1) → 127.0.0.1 정규화
  if (ip && ip.startsWith('::ffff:')) ip = ip.slice(7);
  socketIp = ip;
}

export function isExcludedIp(ip: string): boolean {
  return EXCLUDED_IPS.includes(ip);
}

export function getExcludedIps(): string[] {
  return [...EXCLUDED_IPS];
}

// in-memory fixed-window counters
const counters = new Map<string, { count: number; windowStart: number }>();

// load settings from DB (lazy, cached) — re-read on each call for simplicity
function loadConfig(): RateLimitConfig {
  try {
    const row = db.query('SELECT config FROM rate_limit_settings WHERE id = 1').get() as { config: string } | undefined;
    if (row?.config) {
      const parsed = JSON.parse(row.config) as Partial<RateLimitConfig>;
      return {
        windowSec: typeof parsed.windowSec === 'number' && parsed.windowSec > 0 ? parsed.windowSec : DEFAULT_CONFIG.windowSec,
        categories: {
          signup: typeof parsed.categories?.signup === 'number' ? parsed.categories.signup : DEFAULT_CONFIG.categories.signup,
          login: typeof parsed.categories?.login === 'number' ? parsed.categories.login : DEFAULT_CONFIG.categories.login,
          dbWrite: typeof parsed.categories?.dbWrite === 'number' ? parsed.categories.dbWrite : DEFAULT_CONFIG.categories.dbWrite,
          dbRead: typeof parsed.categories?.dbRead === 'number' ? parsed.categories.dbRead : DEFAULT_CONFIG.categories.dbRead,
          default: typeof parsed.categories?.default === 'number' ? parsed.categories.default : DEFAULT_CONFIG.categories.default,
        },
      };
    }
  } catch {
    // no settings table or corrupt JSON — fall back to defaults
  }
  return DEFAULT_CONFIG;
}

export function getRateLimitConfig(): RateLimitConfig {
  return loadConfig();
}

export function saveRateLimitConfig(config: RateLimitConfig): void {
  db.query(`
    INSERT INTO rate_limit_settings (id, config, updated_at)
    VALUES (1, ?, strftime('%Y-%m-%dT%H:%M:%S','now') || 'Z')
    ON CONFLICT(id) DO UPDATE SET config = excluded.config, updated_at = excluded.updated_at
  `).run(JSON.stringify(config));
}

export function resetRateLimitCounters(): void {
  counters.clear();
}

export type RateLimitCategory = 'signup' | 'login' | 'dbWrite' | 'dbRead' | 'default';

function cleanup(now: number, windowSec: number) {
  const currentStart = Math.floor(now / (windowSec * 1000)) * windowSec * 1000;
  for (const [key, val] of counters) {
    if (val.windowStart < currentStart) counters.delete(key);
  }
}

export function checkRateLimit(ip: string, category: RateLimitCategory): { ok: boolean; retryAfter: number; remaining: number } {
  const cfg = loadConfig();
  const windowSec = cfg.windowSec;
  const max = cfg.categories[category];
  const now = Date.now();
  const windowStart = Math.floor(now / (windowSec * 1000)) * windowSec * 1000;
  const key = `${ip}:${category}:${windowStart}`;

  // occasional cleanup
  if (Math.random() < 0.1) cleanup(now, windowSec);

  const entry = counters.get(key);
  const count = entry ? entry.count + 1 : 1;
  counters.set(key, { count, windowStart });

  const retryAfter = Math.max(1, Math.ceil((windowStart + windowSec * 1000 - now) / 1000));
  if (count > max) {
    return { ok: false, retryAfter, remaining: 0 };
  }
  return { ok: true, retryAfter, remaining: Math.max(0, max - count) };
}

export function getClientIp(c: { req: { header: (n: string) => string | undefined } }): string {
  // x-forwarded-for/x-real-ip는 프록시 설정(TRUST_PROXY)이 있을 때만 신뢰
  if (process.env.TRUST_PROXY) {
    const fwd = c.req.header('x-forwarded-for');
    if (fwd) return fwd.split(',')[0].trim();
    const real = c.req.header('x-real-ip');
    if (real) return real.trim();
  }
  return socketIp ?? '127.0.0.1';
}

// 엔드포인트 카테고리 判定
export function categoryFor(method: string, path: string): RateLimitCategory {
  // auth — signup/login
  if (path === '/api/auth/signup') return 'signup';
  if (path === '/api/auth/login') return 'login';
  // uploads + avatar — write-heavy (DB/fs)
  if (path === '/api/uploads' || path === '/api/me/avatar') return 'dbWrite';
  // documents
  if (path.startsWith('/api/docs')) {
    if (method === 'GET') return 'dbRead';
    return 'dbWrite';
  }
  // groups + admin + pending — read unless method != GET
  if (path.startsWith('/api/admin') || path === '/api/groups') {
    if (method === 'GET') return 'dbRead';
    return 'dbWrite';
  }
  if (method === 'GET') return 'dbRead';
  return 'default';
}
