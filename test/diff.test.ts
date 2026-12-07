import { describe, it, expect } from 'bun:test';
import { lineDiff, summarizeChange } from '../server/diff';

describe('diff', () => {
  it('lineDiff counts added/removed lines', () => {
    const d = lineDiff('a\nb\nc', 'a\nx\nc');
    expect(d.added).toBe(1);
    expect(d.removed).toBe(1);
    expect(d.summary).toBe('+1줄 -1줄');
  });

  it('lineDiff identical text', () => {
    const d = lineDiff('a\nb', 'a\nb');
    expect(d.added).toBe(0);
    expect(d.removed).toBe(0);
  });

  it('summarizeChange includes body diff', () => {
    const s = summarizeChange(['본문 수정'], { body: 'a\nb' }, { body: 'a\nc' });
    expect(s).toContain('본문');
  });
});
