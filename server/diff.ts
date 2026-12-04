/**
 * 라인 단위 DIFF — 변경 이력에 기록할 때 사용.
 * 반환값은 사람이 읽을 수 있는 요약("+N줄 -M줄") — 줄 수가 적을 때만 정확하게.
 * O(n*m) LCS — 일반 문서 크기(수백 줄)에 적합.
 */
export interface LineDiff {
  added: number;
  removed: number;
  summary: string;
}

export function lineDiff(before: string, after: string): LineDiff {
  const a = before.split('\n');
  const b = after.split('\n');
  const n = a.length, m = b.length;

  // LCS — 역방향 2D table
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      if (a[i] === b[j]) dp[i][j] = dp[i + 1][j + 1] + 1;
      else dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }

  let added = 0, removed = 0;
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) { removed++; i++; }
    else { added++; j++; }
  }
  while (i < n) { removed++; i++; }
  while (j < m) { added++; j++; }

  const summary = `+${added}줄 -${removed}줄`;
  return { added, removed, summary };
}

export function summarizeChange(changes: string[], before: { title?: string; summary?: string; body?: string; visibility?: string }, after: { title?: string; summary?: string; body?: string; visibility?: string }): string {
  // 구조화된 변경 요약 — 각 필드별 요약
  const parts: string[] = [];
  if (changes.includes('본문 수정') || changes.includes('본문 추가')) {
    if (before.body !== undefined && after.body !== undefined) {
      const d = lineDiff(before.body, after.body);
      parts.push(`본문 ${d.summary}`);
    }
  }
  if (changes.includes('제목 수정')) parts.push('제목 수정');
  if (changes.includes('요약 수정')) parts.push('요약 수정');
  if (changes.includes('공개 유형 변경')) parts.push('공개 유형 변경');
  if (changes.includes('그룹 변경')) parts.push('그룹 변경');
  if (changes.includes('비밀번호 설정') || changes.includes('비밀번호 변경')) parts.push('비밀번호 변경');
  if (changes.includes('비밀번호 해제')) parts.push('비밀번호 해제');
  return parts.join(' · ') || changes.join(', ');
}

/**
 * 라인 단위 structured diff — 실제 바뀐 줄을 보여줄 때 사용.
 * 결과는 화면에서 +/- 마커를 붙여 그릴 수 있는 구조.
 * 긴 본문은 capDiffLines 이내로 축소 — 그 외에는 줄 수만 보여준다.
 */
export interface DiffLine { type: 'add' | 'remove' | 'context'; line: string; }

export function lineDiffStructured(before: string, after: string): DiffLine[] {
  const a = before ? before.split('\n') : [];
  const b = after ? after.split('\n') : [];
  const n = a.length, m = b.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      if (a[i] === b[j]) dp[i][j] = dp[i + 1][j + 1] + 1;
      else dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const lines: DiffLine[] = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { lines.push({ type: 'context', line: a[i] }); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) { lines.push({ type: 'remove', line: a[i] }); i++; }
    else { lines.push({ type: 'add', line: b[j] }); j++; }
  }
  while (i < n) { lines.push({ type: 'remove', line: a[i] }); i++; }
  while (j < m) { lines.push({ type: 'add', line: b[j] }); j++; }
  // 컨텍스트 줄 압축 — 10줄 연속 context는 압축
  const collapsed: DiffLine[] = [];
  let ctxRun = 0;
  for (let idx = 0; idx < lines.length; idx++) {
    const ln = lines[idx];
    if (ln.type === 'context') {
      ctxRun++;
      if (ctxRun <= 1) collapsed.push(ln);
      else if (ctxRun === 2) collapsed[collapsed.length - 1] = { type: 'context', line: '…' };
    } else {
      ctxRun = 0;
      collapsed.push(ln);
    }
  }
  return collapsed;
}

export function capDiffLines(lines: DiffLine[], maxLines: number): { lines: DiffLine[]; overflow: number } {
  if (lines.length <= maxLines) return { lines, overflow: 0 };
  return { lines: lines.slice(0, maxLines), overflow: lines.length - maxLines };
}
