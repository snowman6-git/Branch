// 메타태그 주입 — SPA 폴백에서 서버측 메타 주입
import { stripZalgo } from '../../src/lib/text';
import { getDocByTitle, type DocRow } from '../db';

export const PASSWORD_PLACEHOLDER = '비밀번호 입력이 필요한 문서입니다.';
export const MEMBERS_PLACEHOLDER = '로그인이 필요한 문서입니다.';

export function escapeAttr(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// 본문/요약 → plain-text 미리보기
export function previewText(doc: DocRow): string {
  if (doc.visibility === 'password' && doc.password_hash) return PASSWORD_PLACEHOLDER;
  if (doc.visibility === 'members') return MEMBERS_PLACEHOLDER;
  if (doc.summary?.trim()) {
    const clean = stripZalgo(doc.summary.trim());
    if (clean) return clean;
  }
  const text = (doc.body || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^>\s?/gm, '')
    .replace(/^[-*+]\s+/gm, '')
    .replace(/\*\*?([^*]+)\*\*?/g, '$1')
    .replace(/_([^_]+)_/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const clean = stripZalgo(text);
  if (!clean) return doc.title;
  return clean.length > 140 ? clean.slice(0, 140) + '…' : clean;
}

export function defaultMeta(origin: string) {
  return [
    { name: 'description', content: '너와 나, 우리를 기록하는 나무' },
    { property: 'og:title', content: 'Branch' },
    { property: 'og:description', content: '너와 나, 우리를 기록하는 나무' },
    { property: 'og:type', content: 'website' },
    { property: 'og:url', content: `${origin}/` },
    { property: 'og:site_name', content: 'Branch' },
  ];
}

export function docMeta(origin: string, doc: DocRow) {
  const preview = previewText(doc);
  return [
    { name: 'description', content: preview },
    { property: 'og:title', content: `Branch: ${doc.title}` },
    { property: 'og:description', content: preview },
    { property: 'og:type', content: 'article' },
    { property: 'og:url', content: `${origin}/doc/${encodeURIComponent(doc.title)}` },
    { property: 'og:site_name', content: 'Branch' },
  ];
}

export function injectMeta(html: string, meta: Array<{ property?: string; name?: string; content: string }>): string {
  const tags = meta.map((m) => (m.property
    ? `    <meta property="${m.property}" content="${escapeAttr(m.content)}" />`
    : `    <meta name="${m.name}" content="${escapeAttr(m.content)}" />`)).join('\n');
  return html.replace('</head>', `${tags}\n  </head>`);
}

export function metaForPath(path: string, origin: string): Array<{ property?: string; name?: string; content: string }> {
  if (!path.startsWith('/doc/')) return defaultMeta(origin);
  let title = '';
  try { title = decodeURIComponent(path.slice(5)); } catch { title = path.slice(5); }
  const doc = title ? getDocByTitle(title) : undefined;
  if (!doc) return defaultMeta(origin);
  return docMeta(origin, doc);
}
