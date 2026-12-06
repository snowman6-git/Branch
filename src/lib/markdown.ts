// 마크다운 파서 공유 유틸 — toc/plain-text/각주/slugify

// 인라인 각주 [*내용] → [^fn{n}] 참조 + 문서 끝에 정의 추가
// 괄호/대괄호가 중첩된 경우도 처리 — 닫는 괄호 직전까지 깊이를 세고 건너뜀
// 펜스드 코드 블록 안의 각주는 변환하지 않는다 — 코드 블록은 그대로 보존
export function preprocessInlineFootnotes(source: string): string {
  if (!source.includes('[*')) return source;
  const content: string[] = [];
  const result: string[] = [];
  let i = 0;
  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;
  while (i < source.length) {
    const lineEnd = source.indexOf('\n', i);
    const line = lineEnd === -1 ? source.slice(i) : source.slice(i, lineEnd);
    const next = lineEnd === -1 ? source.length : lineEnd + 1;
    const trimmed = line.trim();
    const m = trimmed.match(/^(`{3,}|~{3,})/);
    if (m) {
      const markers = m[1];
      const ch = markers[0];
      const len = markers.length;
      const rest = trimmed.slice(len).trim();
      if (!inFence) {
        inFence = true;
        fenceChar = ch;
        fenceLen = len;
      } else if (ch === fenceChar && len >= fenceLen && rest === '') {
        inFence = false;
        fenceChar = '';
        fenceLen = 0;
      }
      result.push(line + (lineEnd === -1 ? '' : '\n'));
      i = next;
      continue;
    }
    if (inFence) {
      result.push(line + (lineEnd === -1 ? '' : '\n'));
      i = next;
      continue;
    }
    // not in fence — process line by line for footnotes
    let lineI = 0;
    while (lineI < line.length) {
      if (line.startsWith('[*', lineI)) {
        let depth = 1;
        let j = lineI + 2;
        while (j < line.length && depth > 0) {
          if (line[j] === '[' || line[j] === '(') depth++;
          else if (line[j] === ']' || line[j] === ')') depth--;
          j++;
        }
        // pad the text to include any chars beyond the line
        const text = line.slice(lineI + 2, j - 1).trim();
        if (text) {
          content.push(text);
          result.push(`[^fn${content.length}]`);
        } else {
          result.push(line.slice(lineI, j));
        }
        lineI = j;
      } else {
        result.push(line[lineI]);
        lineI++;
      }
    }
    // push the trailing newline of the line so blank lines and line breaks are preserved
    result.push(lineEnd === -1 ? '' : '\n');
    i = next;
  }
  if (content.length === 0) return source;
  const definitions = content.map((text, i) => `[^fn${i + 1}]: ${text}`).join('\n');
  return result.join('') + '\n\n' + definitions;
}

// 마크다운 → 평문 (목차/스니펫/og 메타에 사용)
// [[link|text]], [text](url), ![alt](url), 각주 ref, 제목/목록/인용 마커, *_`~ 기호 제거
export function stripMarkdown(raw: string): string {
  return raw
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[\[([^\]]+?)\]\]/g, (_m, inner: string) => {
      const pipeIdx = inner.indexOf('|');
      return pipeIdx >= 0 ? inner.slice(pipeIdx + 1).trim() : inner.trim();
    })
    .replace(/\[([^\]]+?)\]\([^)]*\)/g, '$1')
    .replace(/\[\^([^\]]+)\]/g, '')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*\d+\.\s+/gm, '')
    .replace(/^\s*>\s+/gm, '')
    .replace(/[*_`~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// heading id — 소문자 + 공백 → - + 한글/CJK 보존
function slugify(text: string): string {
  return text.toLowerCase().replace(/\s+/g, '-').replace(/[^\w가-힣ㄱ-ㅎㅏ-ㅣ_-]/g, '');
}

// TOC 추출 — 헤딩 레벨 카운터(1.x.y-x) + 평문 텍스트 + 앵커 id
export interface TocItem { level: number; text: string; id: string; number: string }

export function deriveToc(source: string): TocItem[] {
  // source는 이미 프리프로세스된 것 (preprocessInlineFootnotes 적용됨)
  const items: TocItem[] = [];
  const counters = [0, 0, 0];
  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;
  for (const line of source.split('\n')) {
    const trimmed = line.trim();
    const fm = trimmed.match(/^(`{3,}|~{3,})/);
    if (fm) {
      const markers = fm[1];
      const ch = markers[0];
      const len = markers.length;
      const rest = trimmed.slice(len).trim();
      if (!inFence) {
        inFence = true;
        fenceChar = ch;
        fenceLen = len;
      } else if (ch === fenceChar && len >= fenceLen && rest === '') {
        inFence = false;
        fenceChar = '';
        fenceLen = 0;
      }
      continue;
    }
    if (inFence) continue;
    const m = line.match(/^(#{1,3})\s+(.+)$/);
    if (!m) continue;
    const level = m[1].length;
    const rawText = m[2].trim();
    const text = stripMarkdown(rawText);
    // 더 깊은 레벨 카운터 초기화
    for (let i = level; i < counters.length; i++) counters[i] = 0;
    counters[level - 1]++;
    // 상위 레벨이 없는 경우(예: # 없이 ## 만 있는 문서)는 비어있지 않은 카운터만 표시
    const number = counters.slice(0, level).filter((n, i) => i === level - 1 || n > 0).join('.');
    items.push({ level, text, id: slugify(rawText), number });
  }
  return items;
}
