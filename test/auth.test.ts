import { describe, it, expect } from 'bun:test';
import { hashPassword, verifyPassword, signToken, verifyToken } from '../server/auth';

describe('auth', () => {
  it('hashPassword/verifyPassword roundtrip', async () => {
    const hash = await hashPassword('test-password-123');
    expect(hash).toContain('$argon2');
    expect(await verifyPassword('test-password-123', hash)).toBe(true);
    expect(await verifyPassword('wrong-password', hash)).toBe(false);
  });

  it('verifyPassword는 손상된 해시에 false', async () => {
    expect(await verifyPassword('x', 'not-a-hash')).toBe(false);
  });

  it('signToken/verifyToken', () => {
    const secret = 'test-secret';
    const token = signToken(42, secret);
    expect(verifyToken(token, secret)).toBe(42);
    expect(verifyToken(token, 'other-secret')).toBeNull();
    expect(verifyToken(undefined, secret)).toBeNull();
  });
});
