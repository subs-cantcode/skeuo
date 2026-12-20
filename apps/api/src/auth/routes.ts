import { and, eq, gt, isNull } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { AppConfig } from '../config/env.js';
import type { Database } from '../db/client.js';
import { channels, sessions, users, type ChannelRow, type UserRow } from '../db/schema.js';
import { AppError, unauthorized } from '../lib/errors.js';
import {
  hashPassword,
  verifyPasswordOrDummy,
} from '../lib/password.js';
import {
  clearCookieOptions,
  generateSessionToken,
  hashSessionToken,
  sessionCookieOptions,
} from '../lib/session.js';

export interface AuthContext {
  sessionId: string;
  user: UserRow;
  channel: ChannelRow;
}

declare module 'fastify' {
  interface FastifyRequest {
    auth: AuthContext | null;
  }
}

export interface AuthDeps {
  db: Database['db'];
  config: AppConfig;
}

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, 'Email is too long')
  .email('Enter a valid email address');

const handleSchema = z.preprocess(
  (value) =>
    typeof value === 'string' ? value.trim().replace(/^@/, '') : value,
  z
    .string()
    .min(3, 'Handle must be 3–20 characters')
    .max(20, 'Handle must be 3–20 characters')
    .regex(/^[A-Za-z0-9_]+$/, 'Use letters, numbers or underscores')
    .transform((value) => value.toLowerCase()),
);

const displayNameSchema = z
  .string()
  .trim()
  .min(2, 'Display name must be at least 2 characters')
  .max(60, 'Display name must be at most 60 characters');

const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password must be at most 128 characters');

const registerSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  displayName: displayNameSchema,
  handle: handleSchema,
});

const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Password is required').max(128, 'Password is too long'),
});

type PgErrorLike = { code?: string; constraint?: string };

function findPgError(error: unknown): PgErrorLike | null {
  let current: unknown = error;
  for (let depth = 0; depth < 6 && current && typeof current === 'object'; depth += 1) {
    const candidate = current as PgErrorLike & { cause?: unknown };
    if (typeof candidate.code === 'string' || typeof candidate.constraint === 'string') {
      return candidate;
    }
    current = candidate.cause;
  }
  return null;
}

function uniqueViolationToAppError(error: unknown): AppError | null {
  const pgError = findPgError(error);
  if (!pgError || pgError.code !== '23505') return null;
  if (pgError.constraint === 'users_email_unique') {
    return new AppError(
      409,
      'EMAIL_TAKEN',
      'An account with that email already exists.',
      { email: 'An account with that email already exists.' },
    );
  }
  if (
    pgError.constraint === 'users_handle_unique' ||
    pgError.constraint === 'channels_handle_unique'
  ) {
    return new AppError(
      409,
      'HANDLE_TAKEN',
      'That handle is already taken.',
      { handle: 'That handle is already taken.' },
    );
  }
  return null;
}

function serializeUser(user: UserRow) {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    handle: user.handle,
    createdAt: user.createdAt.toISOString(),
  };
}

function serializeChannel(channel: ChannelRow) {
  return {
    id: channel.id,
    ownerId: channel.ownerId,
    name: channel.name,
    handle: channel.handle,
    bio: channel.bio,
    createdAt: channel.createdAt.toISOString(),
  };
}

function publicSession(user: UserRow, channel: ChannelRow) {
  return { user: serializeUser(user), channel: serializeChannel(channel) };
}

async function selectAuthenticated(
  deps: AuthDeps,
  token: string,
): Promise<AuthContext | null> {
  const rows = await deps.db
    .select({
      sessionId: sessions.id,
      user: users,
      channel: channels,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .innerJoin(channels, eq(channels.ownerId, users.id))
    .where(
      and(
        eq(sessions.tokenHash, hashSessionToken(token)),
        isNull(sessions.revokedAt),
        gt(sessions.expiresAt, new Date()),
      ),
    )
    .limit(1);

  const row = rows[0];
  if (!row) return null;
  return { sessionId: row.sessionId, user: row.user, channel: row.channel };
}

function createAuthenticate(deps: AuthDeps) {
  return async function authenticate(
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<void> {
    const token = request.cookies[deps.config.cookieName];
    if (!token) throw unauthorized();

    const context = await selectAuthenticated(deps, token);
    if (!context) {
      reply.clearCookie(deps.config.cookieName, clearCookieOptions(deps.config));
      throw unauthorized();
    }
    request.auth = context;
  };
}

export function registerAuthRoutes(app: FastifyInstance, deps: AuthDeps): void {
  const { db, config } = deps;
  const authenticate = createAuthenticate(deps);
  const authRateLimit = {
    rateLimit: {
      max: config.authRateLimitMax,
      timeWindow: '1 minute',
    },
  };

  app.post(
    '/api/auth/register',
    { config: authRateLimit },
    async (request, reply) => {
      const body = registerSchema.parse(request.body);
      const passwordHash = await hashPassword(body.password);
      const token = generateSessionToken();
      const expiresAt = new Date(Date.now() + config.sessionTtlSeconds * 1000);

      try {
        const created = await db.transaction(async (tx) => {
          const [user] = await tx
            .insert(users)
            .values({
              email: body.email,
              handle: body.handle,
              displayName: body.displayName,
              passwordHash,
            })
            .returning();
          if (!user) throw new Error('User insert returned no row');

          const [channel] = await tx
            .insert(channels)
            .values({
              ownerId: user.id,
              name: user.displayName,
              handle: user.handle,
              bio: `This is ${user.displayName}'s channel on Skeuo Video.`,
            })
            .returning();
          if (!channel) throw new Error('Channel insert returned no row');

          await tx.insert(sessions).values({
            userId: user.id,
            tokenHash: hashSessionToken(token),
            expiresAt,
          });

          return { user, channel };
        });

        reply.setCookie(config.cookieName, token, sessionCookieOptions(config));
        return reply.code(201).send(publicSession(created.user, created.channel));
      } catch (error) {
        const mapped = uniqueViolationToAppError(error);
        if (mapped) throw mapped;
        throw error;
      }
    },
  );

  app.post(
    '/api/auth/login',
    { config: authRateLimit },
    async (request, reply) => {
      const body = loginSchema.parse(request.body);
      const [user] = await db
        .select()
        .from(users)
        .where(eq(users.email, body.email))
        .limit(1);

      const passwordOk = await verifyPasswordOrDummy(
        user?.passwordHash ?? null,
        body.password,
      );
      if (!user || !passwordOk) {
        throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
      }

      const [channel] = await db
        .select()
        .from(channels)
        .where(eq(channels.ownerId, user.id))
        .limit(1);
      if (!channel) throw new Error('Account is missing its channel');

      const token = generateSessionToken();
      await db.insert(sessions).values({
        userId: user.id,
        tokenHash: hashSessionToken(token),
        expiresAt: new Date(Date.now() + config.sessionTtlSeconds * 1000),
      });

      reply.setCookie(config.cookieName, token, sessionCookieOptions(config));
      return reply.code(200).send(publicSession(user, channel));
    },
  );

  app.post('/api/auth/logout', async (request, reply) => {
    const token = request.cookies[config.cookieName];
    if (token) {
      await db
        .update(sessions)
        .set({ revokedAt: new Date() })
        .where(
          and(
            eq(sessions.tokenHash, hashSessionToken(token)),
            isNull(sessions.revokedAt),
          ),
        );
    }
    reply.clearCookie(config.cookieName, clearCookieOptions(config));
    return reply.code(200).send({ ok: true });
  });

  app.get(
    '/api/auth/me',
    { preHandler: authenticate },
    async (request) => {
      const auth = request.auth;
      if (!auth) throw unauthorized();
      return publicSession(auth.user, auth.channel);
    },
  );
}
