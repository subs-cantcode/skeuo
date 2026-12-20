import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { hashSessionToken } from '../src/lib/session.js';
import {
  cookieValue,
  createTestApp,
  EVIL_ORIGIN,
  rawSetCookie,
  registerPayload,
  registerUser,
  TEST_ORIGIN,
  type TestApp,
  validRegistration,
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

async function post(
  url: string,
  payload: unknown,
  headers: Record<string, string> = {},
) {
  return ctx.app.inject({
    method: 'POST',
    url,
    headers: { origin: TEST_ORIGIN, ...headers },
    payload: payload as Record<string, unknown>,
  });
}

describe('POST /api/auth/register', () => {
  it('creates a user and channel transactionally and sets a secure session cookie', async () => {
    const response = await registerUser(ctx.app);
    expect(response.statusCode).toBe(201);

    const body = response.json();
    expect(body.user).toMatchObject({
      email: validRegistration.email,
      displayName: validRegistration.displayName,
      handle: validRegistration.handle,
    });
    expect(body.channel).toMatchObject({
      ownerId: body.user.id,
      name: validRegistration.displayName,
      handle: validRegistration.handle,
    });
    expect(body.user.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(body.channel.id).not.toBe(body.user.id);

    const serialized = JSON.stringify(body);
    expect(serialized).not.toContain('password');
    expect(serialized).not.toContain('token');
    expect(serialized).not.toContain(validRegistration.password);
    expect(serialized).not.toContain(cookieValue(response).split('=')[1] ?? 'never');

    const setCookie = rawSetCookie(response);
    expect(setCookie).toMatch(/HttpOnly/i);
    expect(setCookie).toMatch(/SameSite=Lax/i);
    expect(setCookie).toMatch(/Path=\//);
    expect(setCookie).not.toMatch(/;\s*Secure/i);

    const token = decodeURIComponent(cookieValue(response).slice('skeuo_session='.length));
    const sessionResult = await ctx.pool.query(
      'SELECT token_hash, expires_at, revoked_at FROM sessions',
    );
    expect(sessionResult.rows).toHaveLength(1);
    expect(sessionResult.rows[0].token_hash).toBe(hashSessionToken(token));
    expect(sessionResult.rows[0].token_hash).not.toBe(token);
    expect(sessionResult.rows[0].revoked_at).toBeNull();
    expect(new Date(sessionResult.rows[0].expires_at).getTime()).toBeGreaterThan(Date.now());

    const userResult = await ctx.pool.query('SELECT password_hash FROM users');
    expect(userResult.rows[0].password_hash).toMatch(/^\$argon2id\$/);
    expect(userResult.rows[0].password_hash).not.toContain(validRegistration.password);

    const channelResult = await ctx.pool.query('SELECT owner_id FROM channels');
    expect(channelResult.rows).toHaveLength(1);
    expect(channelResult.rows[0].owner_id).toBe(body.user.id);
  });

  it('normalizes email and handle before storing them', async () => {
    const response = await registerUser(ctx.app, {
      email: '  GRACE@Example.COM ',
      handle: '  @Grace_Hopper  ',
      displayName: '  Grace Hopper  ',
    });
    expect(response.statusCode).toBe(201);
    expect(response.json().user).toMatchObject({
      email: 'grace@example.com',
      handle: 'grace_hopper',
      displayName: 'Grace Hopper',
    });
    expect(response.json().channel.handle).toBe('grace_hopper');
  });

  it('rejects duplicate emails case-insensitively without leaving partial rows', async () => {
    expect((await registerUser(ctx.app)).statusCode).toBe(201);

    const duplicate = await registerUser(ctx.app, {
      email: 'ADA@EXAMPLE.COM',
      handle: 'other_handle',
    });
    expect(duplicate.statusCode).toBe(409);
    expect(duplicate.json().error.code).toBe('EMAIL_TAKEN');
    expect(duplicate.json().error.fields.email).toBeTruthy();

    const counts = await ctx.pool.query(
      'SELECT (SELECT count(*) FROM users) AS users, (SELECT count(*) FROM channels) AS channels, (SELECT count(*) FROM sessions) AS sessions',
    );
    expect(counts.rows[0]).toEqual({ users: '1', channels: '1', sessions: '1' });
  });

  it('rejects duplicate handles case-insensitively and rolls back the user insert', async () => {
    expect((await registerUser(ctx.app)).statusCode).toBe(201);

    const duplicate = await registerUser(ctx.app, {
      email: 'someone@example.com',
      handle: 'ADA_LOVELACE',
    });
    expect(duplicate.statusCode).toBe(409);
    expect(duplicate.json().error.code).toBe('HANDLE_TAKEN');
    expect(duplicate.json().error.fields.handle).toBeTruthy();

    const counts = await ctx.pool.query(
      'SELECT (SELECT count(*) FROM users) AS users, (SELECT count(*) FROM channels) AS channels, (SELECT count(*) FROM sessions) AS sessions',
    );
    expect(counts.rows[0]).toEqual({ users: '1', channels: '1', sessions: '1' });
  });

  it('rejects invalid input with field errors and creates nothing', async () => {
    const response = await registerUser(ctx.app, {
      email: 'not-an-email',
      password: 'short',
      handle: 'a',
      displayName: 'A',
    });
    expect(response.statusCode).toBe(400);
    const body = response.json();
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(Object.keys(body.error.fields).sort()).toEqual([
      'displayName',
      'email',
      'handle',
      'password',
    ]);

    const count = await ctx.pool.query('SELECT count(*)::int AS count FROM users');
    expect(count.rows[0].count).toBe(0);
  });
});

describe('POST /api/auth/login', () => {
  it('logs in with normalized email and issues a new hashed session', async () => {
    await registerUser(ctx.app);
    const before = await ctx.pool.query('SELECT count(*)::int AS count FROM sessions');

    const response = await post('/api/auth/login', {
      email: '  ADA@Example.com ',
      password: validRegistration.password,
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().user.email).toBe(validRegistration.email);
    expect(response.json().channel.handle).toBe(validRegistration.handle);
    expect(JSON.stringify(response.json())).not.toContain('password');

    const setCookie = rawSetCookie(response);
    expect(setCookie).toMatch(/HttpOnly/i);
    expect(setCookie).toMatch(/SameSite=Lax/i);

    const after = await ctx.pool.query('SELECT count(*)::int AS count FROM sessions');
    expect(after.rows[0].count).toBe(before.rows[0].count + 1);
  });

  it('returns the same generic error for a wrong password and an unknown email', async () => {
    await registerUser(ctx.app);

    const wrongPassword = await post('/api/auth/login', {
      email: validRegistration.email,
      password: 'this-is-not-the-password',
    });
    const unknownEmail = await post('/api/auth/login', {
      email: 'nobody@example.com',
      password: validRegistration.password,
    });

    expect(wrongPassword.statusCode).toBe(401);
    expect(unknownEmail.statusCode).toBe(401);
    expect(wrongPassword.json()).toEqual(unknownEmail.json());
    expect(wrongPassword.json().error).toEqual({
      code: 'INVALID_CREDENTIALS',
      message: 'Invalid email or password.',
    });
    expect(wrongPassword.headers['set-cookie']).toBeUndefined();
    expect(unknownEmail.headers['set-cookie']).toBeUndefined();

    const sessions = await ctx.pool.query('SELECT count(*)::int AS count FROM sessions');
    expect(sessions.rows[0].count).toBe(1);
  });
});

describe('POST /api/auth/logout and GET /api/auth/me', () => {
  it('restores the authenticated user from the session cookie', async () => {
    const registered = await registerUser(ctx.app);
    const cookie = cookieValue(registered);
    const expected = registered.json();

    const me = await ctx.app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { cookie },
    });
    expect(me.statusCode).toBe(200);
    expect(me.json()).toEqual(expected);
  });

  it('requires a valid session for /api/auth/me', async () => {
    const missing = await ctx.app.inject({ method: 'GET', url: '/api/auth/me' });
    expect(missing.statusCode).toBe(401);
    expect(missing.json().error.code).toBe('UNAUTHENTICATED');

    const invalid = await ctx.app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { cookie: 'skeuo_session=not-a-real-token' },
    });
    expect(invalid.statusCode).toBe(401);
    expect(invalid.json().error.code).toBe('UNAUTHENTICATED');
    expect(rawSetCookie(invalid)).toMatch(/Max-Age=0|Expires=Thu, 01 Jan 1970/i);
  });

  it('revokes the session on logout and clears the cookie', async () => {
    const registered = await registerUser(ctx.app);
    const cookie = cookieValue(registered);

    const logout = await post('/api/auth/logout', {}, { cookie });
    expect(logout.statusCode).toBe(200);
    expect(logout.json()).toEqual({ ok: true });
    const cleared = rawSetCookie(logout);
    expect(cleared).toMatch(/^skeuo_session=;/);
    expect(cleared).toMatch(/HttpOnly/i);
    expect(cleared).toMatch(/SameSite=Lax/i);
    expect(cleared).toMatch(/Max-Age=0|Expires=Thu, 01 Jan 1970/i);

    const revoked = await ctx.pool.query('SELECT revoked_at FROM sessions');
    expect(revoked.rows[0].revoked_at).not.toBeNull();

    const me = await ctx.app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { cookie },
    });
    expect(me.statusCode).toBe(401);

    // Logging out again with the old cookie is idempotent.
    const secondLogout = await post('/api/auth/logout', {}, { cookie });
    expect(secondLogout.statusCode).toBe(200);
  });

  it('rejects an expired session', async () => {
    const registered = await registerUser(ctx.app);
    const cookie = cookieValue(registered);
    await ctx.pool.query(
      "UPDATE sessions SET expires_at = now() - interval '1 second'",
    );

    const me = await ctx.app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { cookie },
    });
    expect(me.statusCode).toBe(401);
    expect(me.json().error.code).toBe('UNAUTHENTICATED');
  });

  it('rejects a revoked session even if its expiry is still in the future', async () => {
    const registered = await registerUser(ctx.app);
    const cookie = cookieValue(registered);
    await ctx.pool.query('UPDATE sessions SET revoked_at = now()');

    const me = await ctx.app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { cookie },
    });
    expect(me.statusCode).toBe(401);
  });
});

describe('cookie security and rate limiting', () => {
  it('marks cookies Secure when configured for HTTPS', async () => {
    const secureCtx = await createTestApp({ cookieSecure: true });
    try {
      await secureCtx.reset();
      const response = await registerUser(secureCtx.app);
      expect(response.statusCode).toBe(201);
      const setCookie = rawSetCookie(response);
      expect(setCookie).toMatch(/;\s*Secure/i);
      expect(setCookie).toMatch(/;\s*HttpOnly/i);
      expect(setCookie).toMatch(/SameSite=Lax/i);
    } finally {
      await secureCtx.close();
    }
  });

  it('rate limits registration and login separately', async () => {
    const limited = await createTestApp({ authRateLimitMax: 2 });
    try {
      await limited.reset();

      for (let index = 0; index < 2; index += 1) {
        const response = await registerUser(limited.app, {
          email: `user${index}@example.com`,
          handle: `user_${index}`,
        });
        expect(response.statusCode).toBe(201);
      }
      const thirdRegister = await registerUser(limited.app, {
        email: 'user2@example.com',
        handle: 'user_2',
      });
      expect(thirdRegister.statusCode).toBe(429);
      expect(thirdRegister.json().error.code).toBe('RATE_LIMITED');

      for (let index = 0; index < 2; index += 1) {
        const response = await limited.app.inject({
          method: 'POST',
          url: '/api/auth/login',
          headers: { origin: TEST_ORIGIN },
          payload: { email: 'user0@example.com', password: 'wrong-password' },
        });
        expect(response.statusCode).toBe(401);
      }
      const thirdLogin = await limited.app.inject({
        method: 'POST',
        url: '/api/auth/login',
        headers: { origin: TEST_ORIGIN },
        payload: { email: 'user0@example.com', password: 'wrong-password' },
      });
      expect(thirdLogin.statusCode).toBe(429);
      expect(thirdLogin.json().error.code).toBe('RATE_LIMITED');
    } finally {
      await limited.close();
    }
  });
});

describe('origin and JSON protections', () => {
  it('rejects cross-origin, missing-origin and bad-referer state changes', async () => {
    const evil = await post('/api/auth/register', registerPayload(), {
      origin: EVIL_ORIGIN,
    });
    expect(evil.statusCode).toBe(403);
    expect(evil.json().error.code).toBe('FORBIDDEN_ORIGIN');

    const missing = await ctx.app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: registerPayload(),
    });
    expect(missing.statusCode).toBe(403);

    const badReferer = await ctx.app.inject({
      method: 'POST',
      url: '/api/auth/register',
      headers: { referer: `${EVIL_ORIGIN}/signin` },
      payload: registerPayload(),
    });
    expect(badReferer.statusCode).toBe(403);

    const count = await ctx.pool.query('SELECT count(*)::int AS count FROM users');
    expect(count.rows[0].count).toBe(0);

    const goodReferer = await ctx.app.inject({
      method: 'POST',
      url: '/api/auth/register',
      headers: { referer: `${TEST_ORIGIN}/signin?mode=register` },
      payload: registerPayload(),
    });
    expect(goodReferer.statusCode).toBe(201);
  });

  it('rejects malformed JSON with a consistent error envelope', async () => {
    const response = await ctx.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      headers: {
        origin: TEST_ORIGIN,
        'content-type': 'application/json',
      },
      payload: '{"email":',
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('INVALID_JSON');
    expect(response.json().error.message).toBe('Request body must be valid JSON.');
  });

  it('rejects oversized bodies without exposing internals', async () => {
    const response = await ctx.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      headers: {
        origin: TEST_ORIGIN,
        'content-type': 'application/json',
      },
      payload: JSON.stringify({ email: 'a@example.com', password: 'x'.repeat(20_000) }),
    });
    expect(response.statusCode).toBe(413);
    expect(response.json().error.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('has a JSON 404 handler for unknown endpoints', async () => {
    const response = await ctx.app.inject({ method: 'GET', url: '/api/nope' });
    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('NOT_FOUND');
  });
});
