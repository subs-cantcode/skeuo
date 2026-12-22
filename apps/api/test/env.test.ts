import { describe, expect, it } from 'vitest';
import { parseConfig } from '../src/config/env.js';

const validEnv = {
  NODE_ENV: 'development',
  DATABASE_URL: 'postgresql://skeuo:pass@localhost:5432/skeuo_video',
  CORS_ORIGINS: 'http://localhost:5173, http://127.0.0.1:5173/',
};

describe('environment configuration', () => {
  it('parses valid values and normalizes origins', () => {
    const config = parseConfig(validEnv);
    expect(config.port).toBe(3001);
    expect(config.corsOrigins).toEqual([
      'http://localhost:5173',
      'http://127.0.0.1:5173',
    ]);
    expect(config.cookieSecure).toBe(false);
    expect(config.cookieSameSite).toBe('lax');
    expect(config.trustProxy).toBe(false);
    expect(config.sessionTtlSeconds).toBe(168 * 60 * 60);
  });

  it('accepts a hosting platform PORT and lets API_PORT take precedence', () => {
    expect(parseConfig({ ...validEnv, PORT: '10000' }).port).toBe(10000);
    expect(parseConfig({ ...validEnv, PORT: '10000', API_PORT: '4000' }).port).toBe(4000);
  });

  it('can trust platform proxy headers and use SameSite=None securely', () => {
    const config = parseConfig({
      ...validEnv,
      NODE_ENV: 'production',
      TRUST_PROXY: 'true',
      COOKIE_SAME_SITE: 'none',
    });
    expect(config.trustProxy).toBe(true);
    expect(config.cookieSameSite).toBe('none');
    expect(config.cookieSecure).toBe(true);
  });

  it('rejects SameSite=None without a Secure cookie', () => {
    expect(() =>
      parseConfig({ ...validEnv, COOKIE_SAME_SITE: 'none', COOKIE_SECURE: 'false' }),
    ).toThrow(/COOKIE_SAME_SITE=none/);
  });

  it('requires DATABASE_URL', () => {
    expect(() => parseConfig({})).toThrow(/DATABASE_URL/);
  });

  it('rejects a non-PostgreSQL DATABASE_URL', () => {
    expect(() =>
      parseConfig({ ...validEnv, DATABASE_URL: 'mysql://localhost/db' }),
    ).toThrow(/PostgreSQL/);
  });

  it('rejects invalid CORS origins', () => {
    expect(() =>
      parseConfig({ ...validEnv, CORS_ORIGINS: 'http://localhost:5173/path' }),
    ).toThrow(/CORS origin/);
    expect(() => parseConfig({ ...validEnv, CORS_ORIGINS: 'not-a-url' })).toThrow(
      /Invalid CORS origin/,
    );
  });

  it('defaults secure cookies on in production and rejects explicitly disabling them', () => {
    const config = parseConfig({ ...validEnv, NODE_ENV: 'production' });
    expect(config.cookieSecure).toBe(true);

    expect(() =>
      parseConfig({ ...validEnv, NODE_ENV: 'production', COOKIE_SECURE: 'false' }),
    ).toThrow(/COOKIE_SECURE/);
  });

  it('accepts explicit cookie and rate limit overrides', () => {
    const config = parseConfig({
      ...validEnv,
      COOKIE_SECURE: 'true',
      SESSION_TTL_HOURS: '12',
      RATE_LIMIT_MAX: '50',
      AUTH_RATE_LIMIT_MAX: '5',
    });
    expect(config.cookieSecure).toBe(true);
    expect(config.sessionTtlSeconds).toBe(12 * 60 * 60);
    expect(config.rateLimitMax).toBe(50);
    expect(config.authRateLimitMax).toBe(5);
  });
});
