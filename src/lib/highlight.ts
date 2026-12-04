
// 검색 하이라이트 — 안전하게 이스케이프하고 매칭 부분을 <mark>로 감쌈
export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function highlightText(text: string, query: string): string {
  const trimmed = query.trim();
  if (!trimmed) return escapeHtml(text);
  // 쿼리를 HTML 이스케이프된 상태로 변환 (텍스트와 같은 정규화 적용)
  const escapedQuery = escapeHtml(trimmed).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const safe = escapeHtml(text);
  try {
    return safe.replace(new RegExp(`(${escapedQuery})`, 'gi'), '<mark>$1</mark>');
  } catch {
    return safe;
  }
}
