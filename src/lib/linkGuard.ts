/**
 * 링크 분류 — 문서 안의 모든 <a> 클릭은 App에서 한 번 가로채서
 * 외부 링크는 모달로 경고하고, XSS/JS성 링크는 차단한다.
 */

export type LinkKind = 'external' | 'internal' | 'blocked' | 'empty';

/** javascript:, data:, vbscript:, file:, about:, blob: 등 스크립트/확장성 스킴은 차단 */
const BLOCKED_PROTOCOL = /^(?:javascript|data|vbscript|file|about|blob|ftp|chrome|edge|moz-extension):/i;
/** 외부 링크 — http(s)/mailto/tel */
const EXTERNAL_PROTOCOL = /^(?:https?:|mailto:|tel:)/i;
/** 내부 링크 — 절대 경로 / 앵커 / 쿼리 / 상대 경로 */
const INTERNAL = /^(?:\/|#|\?)/;
/** 이 앱의 자체 사이트 호스트 — 서버 allowlist와 동일 기준 */
const APP_HOST = /^(?:branch\.aa2\.uk|localhost|127\.0\.0\.1|192\.168\.\d+\.\d+)(:\d+)?$/i;

/**
 * 링크 정규화
 * - "/https://..." → "https://..." (사용자 입력의 선행 슬래시 제거)
 * - 같은 사이트 절대 URL → 루트 상대 경로 (/doc/... 로 통일, 접미사 슬래시 제거)
 */
export function normalizeLink(href: string): string {
  const trimmed = (href || '').trim();
  if (!trimmed) return '';
  const m = trimmed.match(/^\/(https?:\/\/.+)$/i);
  const stripped = m ? m[1] : trimmed;
  if (/^https?:\/\//i.test(stripped)) {
    try {
      const u = new URL(stripped);
      if (APP_HOST.test(u.host)) {
        const path = decodeURIComponent(u.pathname).replace(/\/+$/, '') || '/';
        return path + u.search + u.hash;
      }
    } catch { /* 파싱 실패 — 원본 유지 */ }
  }
  return stripped;
}

export function classifyLink(href: string): LinkKind {
  const trimmed = normalizeLink(href).trim();
  if (!trimmed) return 'empty';
  if (BLOCKED_PROTOCOL.test(trimmed)) return 'blocked';
  if (EXTERNAL_PROTOCOL.test(trimmed)) return 'external';
  if (INTERNAL.test(trimmed)) return 'internal';
  if (!trimmed.includes(':')) return 'internal';
  return 'blocked';
}
