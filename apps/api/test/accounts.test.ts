import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { buildApp } from '../src/app.js';
import type { Db } from '../src/db.js';
import * as schema from '../src/schema.js';
import { digest } from '../src/security.js';

const origin = 'https://skeuo.test';
const data = {
  name: 'Studio Test',
  handle: 'Studio_Test',
  email: 'STUDIO@example.com',
  password: 'a-test-only-password',
};
const pg = new PGlite();
const db = drizzle(pg, { schema });
let app: ReturnType<typeof buildApp>;
const headers = { origin };
const getCookie = (response: { cookies: { name: string; value: string }[] }) =>
  response.cookies[0].name + '=' + response.cookies[0].value;

beforeAll(async () => {
  await migrate(db, { migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)) });
  // Both PostgreSQL adapters use the same schema and query surface; only the transport differs.
  app = buildApp({ db: db as unknown as Db, publicOrigin: origin, secureCookies: true });
  await app.ready();
}, 20_000);
afterAll(async () => {
  await app?.close();
  await pg.close();
});

test('migrations support the full registration, persistence, and session lifecycle', async () => {
  expect((await app.inject('/api/health')).json()).toEqual({ status: 'ok' });
  expect((await app.inject('/api/auth/me')).json()).toEqual({ user: null });
  const registration = await app.inject({ method: 'POST', url: '/api/auth/register', headers, payload: data });
  expect(registration.statusCode).toBe(201);
  expect(registration.headers['set-cookie']).toMatch(/__Host-skeuo_session=.*HttpOnly.*Secure/i);
  expect(registration.headers['set-cookie']).toMatch(/SameSite=Lax/i);
  const credentials = getCookie(registration);
  const { user } = registration.json();
  expect(user).toMatchObject({ name: data.name, handle: 'studio_test', email: 'studio@example.com' });
  expect(user).not.toHaveProperty('passwordHash');
  const rows = await db.select().from(schema.users).where(eq(schema.users.id, user.id));
  expect(rows[0].passwordHash).toMatch(/^scrypt-v1:/);
  expect(rows[0].passwordHash).not.toContain(data.password);
  const token = registration.cookies[0].value;
  const stored = await db.select().from(schema.sessions).where(eq(schema.sessions.userId, user.id));
  expect(stored[0].tokenHash).toBe(digest(token));
  expect(stored[0].tokenHash).not.toBe(token);
  expect((await app.inject({ url: '/api/auth/me', headers: { cookie: credentials } })).json()).toEqual({ user });
  const channelResponse = await app.inject('/api/channels/studio_test');
  const { channel } = channelResponse.json();
  expect(channel).toMatchObject({ handle: user.handle, name: user.name });
  expect(channel).not.toHaveProperty('email');
  expect(channel).not.toHaveProperty('userId');
  expect((await app.inject('/api/channels')).json().channels).toContainEqual(channel);
  const logout = await app.inject({ method: 'POST', url: '/api/auth/logout', headers: { ...headers, cookie: credentials } });
  expect(logout.statusCode).toBe(204);
  expect((await app.inject({ url: '/api/auth/me', headers: { cookie: credentials } })).json()).toEqual({ user: null });
  const login = await app.inject({ method: 'POST', url: '/api/auth/login', headers, payload: { email: data.email, password: data.password } });
  expect(login.statusCode).toBe(200);
  expect(login.json()).toEqual({ user });
  const renewedCookie = getCookie(login);
  expect(renewedCookie).not.toBe(credentials);
  const relogin = await app.inject({ method: 'POST', url: '/api/auth/login', headers: { ...headers, cookie: renewedCookie }, payload: { email: data.email, password: data.password } });
  expect(relogin.statusCode).toBe(200);
  expect((await app.inject({ url: '/api/auth/me', headers: { cookie: renewedCookie } })).json()).toEqual({ user: null });
  const reloginCookie = getCookie(relogin);
  await db.update(schema.sessions).set({ expiresAt: new Date(0) }).where(eq(schema.sessions.userId, user.id));
  expect((await app.inject({ url: '/api/auth/me', headers: { cookie: reloginCookie } })).json()).toEqual({ user: null });
  expect((await app.inject('/api/channels/studio_test')).json()).toEqual({ channel });
}, 15_000);

test('rejects cross-origin writes, schema errors, reserved handles and duplicates', async () => {
  const post = (payload: object, origin?: string) => app.inject({
    method: 'POST', url: '/api/auth/register', headers: { origin: origin ?? 'https://other.test' }, payload,
  });
  expect((await post(data)).statusCode).toBe(403);
  expect((await post({ ...data, password: 'short' }, origin)).statusCode).toBe(400);
  expect((await post({ ...data, unrecognized: true }, origin)).statusCode).toBe(400);
  expect((await post({ ...data, handle: 'NorthlightFilms' }, origin)).statusCode).toBe(400);
  expect((await post({ ...data, handle: 'different' }, origin)).statusCode).toBe(409);
  expect((await post({ ...data, email: 'other@example.com' }, origin)).statusCode).toBe(409);
  expect((await app.inject('/api/channels/does_not_exist')).statusCode).toBe(404);
});

test('uses a generic login error and a shared, atomic attempt limit', async () => {
  const login = (email: string) => app.inject({
    method: 'POST', url: '/api/auth/login', headers, payload: { email, password: 'incorrect' },
  });
  const wrong = await login(data.email);
  const absent = await login('not-present@example.com');
  expect(wrong.statusCode).toBe(401);
  expect(absent.statusCode).toBe(401);
  expect(wrong.json()).toEqual(absent.json());
  for (let i = 0; i < 7; i++) expect((await login('not-present@example.com')).statusCode).toBe(401);
  const blocked = await login('not-present@example.com');
  expect(blocked.statusCode).toBe(429);
  expect(blocked.headers['retry-after']).toBeDefined();
}, 15_000);
