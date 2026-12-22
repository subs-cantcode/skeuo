import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import {
  cookieValue,
  createTestApp,
  EVIL_ORIGIN,
  makeTestConfig,
  OTHER_ORIGIN,
  registerUser,
  TEST_ORIGIN,
  type TestApp,
} from './helpers.js';

let ctx: TestApp;

beforeAll(async () => {
  ctx = await createTestApp();
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
});

describe('GET /api/health', () => {
  it('reports process and database health', async () => {
    const response = await ctx.app.inject({ method: 'GET', url: '/api/health' });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ status: 'ok', database: 'ok' });
    expect(Number.isNaN(Date.parse(response.json().timestamp))).toBe(false);
  });

  it('includes security headers', async () => {
    const response = await ctx.app.inject({ method: 'GET', url: '/api/health' });
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(response.headers['referrer-policy']).toBeTruthy();
    expect(response.headers['cache-control']).toBe('no-store');
  });

  it('returns 503 without leaking details when the database is unreachable', async () => {
    const app = await buildApp({
      config: makeTestConfig(),
      database: {
        ping: async () => {
          throw new Error('connection refused for secret-internal-host');
        },
      } as never,
      logStream: { write: () => undefined },
    });
    try {
      const response = await app.inject({ method: 'GET', url: '/api/health' });
      expect(response.statusCode).toBe(503);
      expect(response.json()).toMatchObject({
        status: 'error',
        database: 'unavailable',
      });
      expect(response.body).not.toContain('secret-internal-host');
    } finally {
      await app.close();
    }
  });
});

describe('CORS', () => {
  it('allows configured origins with credentials', async () => {
    for (const origin of [TEST_ORIGIN, OTHER_ORIGIN]) {
      const response = await ctx.app.inject({
        method: 'GET',
        url: '/api/health',
        headers: { origin },
      });
      expect(response.headers['access-control-allow-origin']).toBe(origin);
      expect(response.headers['access-control-allow-credentials']).toBe('true');
    }
  });

  it('does not expose responses to unconfigured origins', async () => {
    const response = await ctx.app.inject({
      method: 'GET',
      url: '/api/health',
      headers: { origin: EVIL_ORIGIN },
    });
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('answers preflight for allowed origins and not for evil ones', async () => {
    const allowed = await ctx.app.inject({
      method: 'OPTIONS',
      url: '/api/auth/login',
      headers: {
        origin: TEST_ORIGIN,
        'access-control-request-method': 'POST',
        'access-control-request-headers': 'content-type',
      },
    });
    expect(allowed.statusCode).toBe(204);
    expect(allowed.headers['access-control-allow-origin']).toBe(TEST_ORIGIN);
    expect(allowed.headers['access-control-allow-credentials']).toBe('true');
    expect(String(allowed.headers['access-control-allow-methods'])).toContain('POST');

    const denied = await ctx.app.inject({
      method: 'OPTIONS',
      url: '/api/auth/login',
      headers: {
        origin: EVIL_ORIGIN,
        'access-control-request-method': 'POST',
      },
    });
    expect(denied.headers['access-control-allow-origin']).toBeUndefined();
  });
});

describe('CSRF origin checks', () => {
  it('blocks logout from another origin and keeps the session active', async () => {
    const registered = await registerUser(ctx.app);
    const cookie = cookieValue(registered);

    const blocked = await ctx.app.inject({
      method: 'POST',
      url: '/api/auth/logout',
      headers: { origin: EVIL_ORIGIN, cookie },
    });
    expect(blocked.statusCode).toBe(403);

    const me = await ctx.app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { cookie },
    });
    expect(me.statusCode).toBe(200);
  });
});

describe('structured logging', () => {
  it('does not write passwords, session tokens, cookies or email addresses to logs', async () => {
    const chunks: string[] = [];
    const loggedCtx = await createTestApp(
      { logLevel: 'info' },
      { logStream: { write: (chunk) => chunks.push(chunk) } },
    );
    try {
      await loggedCtx.reset();
      const registered = await registerUser(loggedCtx.app, {
        email: 'private-person@example.com',
        password: 'super-secret-password-123',
      });
      expect(registered.statusCode).toBe(201);
      const token = cookieValue(registered).split('=')[1] ?? '';
      await loggedCtx.app.inject({
        method: 'GET',
        url: '/api/auth/me',
        headers: { cookie: cookieValue(registered) },
      });

      const logs = chunks.join('');
      expect(logs.length).toBeGreaterThan(0);
      expect(logs).toContain('/api/auth/register');
      expect(logs).not.toContain('super-secret-password-123');
      expect(logs).not.toContain('private-person@example.com');
      expect(logs).not.toContain(token);
      expect(logs).not.toContain('set-cookie');
      expect(logs).not.toContain('$argon2id$');
    } finally {
      await loggedCtx.close();
    }
  });
});
