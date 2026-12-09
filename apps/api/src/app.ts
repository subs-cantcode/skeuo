import Fastify, { type FastifyRequest } from 'fastify';
import cookie from '@fastify/cookie';
import { and, desc, eq, gt, lte, sql } from 'drizzle-orm';
import type { Db } from './db.js';
import { authLimits, channels, sessions, users } from './schema.js';
import { checkPassword, digest, hashPassword, makeToken, validToken } from './security.js';

const sessionMs = 7 * 24 * 60 * 60 * 1000;
const limitMs = 15 * 60 * 1000;
const reserved = new Set([
  'me', 'admin', 'support', 'skeuo', 'northlight', 'northlightfilms',
  'circuits', 'circuitsandstrings', 'workbench', 'theworkbench',
  'pixelpasture', 'citydesk', 'slowcoast', 'backlot', 'backlotcomedy',
]);
const publicUser = {
  id: users.id, name: users.name, handle: users.handle, email: users.email, createdAt: users.createdAt,
};
const publicChannel = {
  id: channels.id, handle: channels.handle, name: channels.name, bio: channels.bio, createdAt: channels.createdAt,
};
const emailField = { type: 'string', format: 'email', maxLength: 254 };
const loginBody = {
  type: 'object', additionalProperties: false, required: ['email', 'password'],
  properties: { email: emailField, password: { type: 'string', minLength: 1, maxLength: 128 } },
};
const registerBody = {
  type: 'object', additionalProperties: false, required: ['email', 'password', 'name', 'handle'],
  properties: {
    email: emailField,
    password: { type: 'string', minLength: 12, maxLength: 128 },
    name: { type: 'string', minLength: 1, maxLength: 60 },
    handle: { type: 'string', pattern: '^[A-Za-z0-9_]{3,20}$' },
  },
};
type Login = { email: string; password: string };
type Register = Login & { name: string; handle: string };
type ResultUser = typeof users.$inferSelect;
const serializeUser = ({ id, name, handle, email, createdAt }: Omit<ResultUser, 'passwordHash'>) =>
  ({ id, name, handle, email, createdAt });
const error = (code: string, message: string) => ({ error: code, message });

export function buildApp({ db, publicOrigin, secureCookies, logger = false }: {
  db: Db; publicOrigin: string; secureCookies: boolean; logger?: boolean;
}) {
  const origin = new URL(publicOrigin);
  if (origin.origin !== publicOrigin || !['http:', 'https:'].includes(origin.protocol) ||
      (secureCookies && origin.protocol !== 'https:')) {
    throw new Error('PUBLIC_ORIGIN must be an exact HTTP origin; hosted deployments require HTTPS.');
  }
  const app = Fastify({
    logger, bodyLimit: 8_192,
    disableRequestLogging: true,
    ajv: { customOptions: { coerceTypes: false, removeAdditional: false } },
  });
  const cookieName = secureCookies ? '__Host-skeuo_session' : 'skeuo_session';
  const cookieOptions = { path: '/', httpOnly: true, secure: secureCookies, sameSite: 'lax' as const };
  app.register(cookie);

  app.addHook('onRequest', async (request, reply) => {
    reply.header('X-Content-Type-Options', 'nosniff').header('Cache-Control', 'no-store');
    if (request.method === 'POST' && request.headers.origin !== publicOrigin) {
      await reply.code(403).send(error('BAD_ORIGIN', 'Open Skeuo Video directly and try again.'));
    }
  });

  app.setErrorHandler((problem, request, reply) => {
    const cause = problem as { validation?: unknown; statusCode?: number; code?: string };
    if (cause.validation || cause.statusCode === 400) return reply.code(400).send(error('INVALID_INPUT', 'Check the form fields and try again.'));
    if (cause.statusCode === 413) return reply.code(413).send(error('TOO_LARGE', 'The request is too large.'));
    if (cause.statusCode === 415) return reply.code(415).send(error('UNSUPPORTED_MEDIA', 'Send the request as JSON.'));
    request.log.error({ code: cause.code ?? 'UNKNOWN' }, 'Skeuo API request failed');
    return reply.code(500).send(error('SERVER_ERROR', 'Something went wrong. Try again later.'));
  });
  app.setNotFoundHandler((_request, reply) => reply.code(404).send(error('NOT_FOUND', 'Not found.')));

  // Atomic, database-backed counters also work across multiple API instances.
  // Auth logs/counters do not store the raw submitted email or client address.
  async function allow(bucket: string, subject: string, limit: number, now: Date) {
    const boundaries = Math.floor(now.getTime() / limitMs) * limitMs;
    const expiresAt = new Date(boundaries + limitMs);
    const key = digest(bucket + '\n' + subject + '\n' + boundaries);
    const [row] = await db.insert(authLimits).values({ key, expiresAt, attempts: 1 })
      .onConflictDoUpdate({ target: authLimits.key, set: { attempts: sql`${authLimits.attempts} + 1` } })
      .returning({ attempts: authLimits.attempts });
    return row.attempts <= limit;
  }
  const clientAddress = (request: FastifyRequest) =>
    process.env.VERCEL === '1' && typeof request.headers['x-vercel-forwarded-for'] === 'string'
      ? request.headers['x-vercel-forwarded-for'].split(',')[0].trim()
      : request.ip;

  function previousToken(request: FastifyRequest) {
    const token = request.cookies[cookieName];
    return validToken(token) ? digest(token) : null;
  }
  async function newSession(userId: string, previous: string | null) {
    const token = makeToken();
    const now = new Date();
    await db.transaction(async (tx) => {
      if (previous) await tx.delete(sessions).where(eq(sessions.tokenHash, previous));
      await tx.insert(sessions).values({ userId, tokenHash: digest(token), expiresAt: new Date(now.getTime() + sessionMs) });
    });
    return token;
  }
  async function purge(now: Date) {
    await db.delete(authLimits).where(lte(authLimits.expiresAt, now));
    await db.delete(sessions).where(lte(sessions.expiresAt, now));
  }
  app.get('/api/health', async (_request, reply) => {
    try {
      // Include an application relation so the check fails before migrations.
      await db.select({ id: users.id }).from(users).limit(0);
      return { status: 'ok' };
    } catch {
      return reply.code(503).send(error('UNAVAILABLE', 'The database is not ready.'));
    }
  });
  app.post<{ Body: Register }>('/api/auth/register', { schema: { body: registerBody } }, async (request, reply) => {
    const { password } = request.body;
    const email = request.body.email.toLowerCase();
    const name = request.body.name.trim();
    const handle = request.body.handle.toLowerCase();
    if (!name || reserved.has(handle)) return reply.code(400).send(error('INVALID_PROFILE', 'Choose a display name and an available handle.'));
    const now = new Date();
    if (!await allow('register-ip', clientAddress(request), 8, now)) {
      return reply.header('Retry-After', '900').code(429).send(error('RATE_LIMIT', 'Too many attempts. Try again later.'));
    }
    await purge(now);
    const passwordHash = await hashPassword(password);
    const token = makeToken();
    const previous = previousToken(request);
    const user = await db.transaction(async (tx) => {
      const [user] = await tx.insert(users).values({ name, handle, email, passwordHash })
        .onConflictDoNothing().returning(publicUser);
      if (!user) return null;
      await tx.insert(channels).values({ userId: user.id, handle, name });
      if (previous) await tx.delete(sessions).where(eq(sessions.tokenHash, previous));
      await tx.insert(sessions).values({ userId: user.id, tokenHash: digest(token), expiresAt: new Date(now.getTime() + sessionMs) });
      return user;
    });
    if (!user) return reply.code(409).send(error('ACCOUNT_UNAVAILABLE', 'This account could not be created with those details.'));
    return reply.setCookie(cookieName, token, { ...cookieOptions, maxAge: sessionMs / 1000 })
      .code(201).send({ user });
  });
  app.post<{ Body: Login }>('/api/auth/login', { schema: { body: loginBody } }, async (request, reply) => {
    const email = request.body.email.toLowerCase();
    const ip = clientAddress(request);
    const now = new Date();
    if (!await allow('login-ip', ip, 30, now) || !await allow('login-account-ip', email + '\n' + ip, 8, now)) {
      return reply.header('Retry-After', '900').code(429).send(error('RATE_LIMIT', 'Too many attempts. Try again later.'));
    }
    await purge(now);
    const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
    const valid = await checkPassword(request.body.password, user?.passwordHash);
    if (!user || !valid) return reply.code(401).send(error('INVALID_CREDENTIALS', 'Email or password is incorrect.'));
    const token = await newSession(user.id, previousToken(request));
    return reply.setCookie(cookieName, token, { ...cookieOptions, maxAge: sessionMs / 1000 })
      .send({ user: serializeUser(user) });
  });
  app.get('/api/auth/me', async (request) => {
    const hash = previousToken(request);
    if (!hash) return { user: null };
    const [user] = await db.select(publicUser).from(sessions)
      .innerJoin(users, eq(users.id, sessions.userId))
      .where(and(eq(sessions.tokenHash, hash), gt(sessions.expiresAt, new Date()))).limit(1);
    return { user: user ?? null };
  });
  app.post('/api/auth/logout', async (request, reply) => {
    const hash = previousToken(request);
    if (hash) await db.delete(sessions).where(eq(sessions.tokenHash, hash));
    return reply.clearCookie(cookieName, cookieOptions).code(204).send();
  });
  app.get('/api/channels', async () => ({
    channels: await db.select(publicChannel).from(channels).orderBy(desc(channels.createdAt)).limit(100),
  }));
  app.get<{ Params: { handle: string } }>('/api/channels/:handle', async (request, reply) => {
    const handle = request.params.handle.toLowerCase();
    if (!/^[a-z0-9_]{3,20}$/.test(handle)) return reply.code(404).send(error('NOT_FOUND', 'Channel not found.'));
    const [channel] = await db.select(publicChannel).from(channels).where(eq(channels.handle, handle)).limit(1);
    if (!channel) return reply.code(404).send(error('NOT_FOUND', 'Channel not found.'));
    return { channel };
  });
  return app;
}
