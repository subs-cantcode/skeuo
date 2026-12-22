import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword, verifyPasswordOrDummy } from '../src/lib/password.js';
import {
  clearCookieOptions,
  generateSessionToken,
  hashSessionToken,
  sessionCookieOptions,
} from '../src/lib/session.js';

describe('password hashing', () => {
  it('produces an Argon2id hash and verifies the correct password', async () => {
    const hash = await hashPassword('correct horse battery staple');
    expect(hash.startsWith('$argon2id$')).toBe(true);
    expect(await verifyPassword(hash, 'correct horse battery staple')).toBe(true);
    expect(await verifyPassword(hash, 'wrong password')).toBe(false);
  });

  it('salts every hash', async () => {
    const first = await hashPassword('same password');
    const second = await hashPassword('same password');
    expect(first).not.toBe(second);
  });

  it('rejects malformed hashes without throwing', async () => {
    expect(await verifyPassword('not-a-hash', 'password')).toBe(false);
  });

  it('returns false for a missing account without leaking an exception', async () => {
    expect(await verifyPasswordOrDummy(null, 'password')).toBe(false);
  });
});

describe('session tokens', () => {
  it('generates unpredictable tokens and stores only their SHA-256 hash', () => {
    const first = generateSessionToken();
    const second = generateSessionToken();
    expect(first).not.toBe(second);
    expect(first.length).toBeGreaterThanOrEqual(40);

    const hash = hashSessionToken(first);
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
    expect(hash).not.toBe(first);
    expect(hash).toBe(hashSessionToken(first));
  });

  it('builds restrictive HttpOnly, SameSite=Lax cookie options', () => {
    const insecure = sessionCookieOptions({
      cookieSecure: false,
      cookieSameSite: 'lax',
      sessionTtlSeconds: 3600,
    });
    expect(insecure).toMatchObject({
      httpOnly: true,
      secure: false,
      sameSite: 'lax',
      path: '/',
      maxAge: 3600,
    });

    const secure = sessionCookieOptions({
      cookieSecure: true,
      cookieSameSite: 'lax',
      sessionTtlSeconds: 60,
    });
    expect(secure.secure).toBe(true);
    expect(clearCookieOptions({ cookieSecure: true, cookieSameSite: 'lax' })).toMatchObject({
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/',
    });
  });

  it('can opt into SameSite=None for a separate API origin', () => {
    expect(
      sessionCookieOptions({
        cookieSecure: true,
        cookieSameSite: 'none',
        sessionTtlSeconds: 60,
      }),
    ).toMatchObject({ httpOnly: true, secure: true, sameSite: 'none' });
    expect(clearCookieOptions({ cookieSecure: true, cookieSameSite: 'none' })).toMatchObject({
      httpOnly: true,
      secure: true,
      sameSite: 'none',
    });
  });
});
