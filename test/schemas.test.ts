import { describe, it, expect } from 'bun:test';
import { signupSchema, createDocSchema, validate } from '../server/schemas';

describe('schemas', () => {
  it('signupSchema valid', () => {
    const r = signupSchema.safeParse({ username: 'test_user', name: '테스터', password: 'abcd' });
    expect(r.success).toBe(true);
  });

  it('signupSchema rejects short username/password', () => {
    expect(signupSchema.safeParse({ username: 'ab', name: '테스터', password: 'abcd' }).success).toBe(false);
    expect(signupSchema.safeParse({ username: 'test_user', name: '테스터', password: 'abc' }).success).toBe(false);
  });

  it('createDocSchema valid + defaults', () => {
    const r = createDocSchema.safeParse({ title: '새 문서', body: '본문' });
    expect(r.success).toBe(true);
  });

  it('createDocSchema rejects empty title', () => {
    expect(createDocSchema.safeParse({ title: '' }).success).toBe(false);
  });

  it('validate returns error message on failure', () => {
    const r = validate(signupSchema, { username: 'ab', name: '', password: 'x' });
    expect(r.success).toBe(false);
    if (!r.success) expect(typeof r.error).toBe('string');
  });
});
