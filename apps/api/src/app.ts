import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import Fastify, {
  type FastifyInstance,
  type FastifyServerOptions,
} from 'fastify';
import { ZodError } from 'zod';
import { registerAuthRoutes } from './auth/routes.js';
import type { AppConfig } from './config/env.js';
import { createDatabase, type Database } from './db/client.js';
import { AppError, errorBody } from './lib/errors.js';

export interface LogStream {
  write(chunk: string): void;
}

export interface BuildAppOptions {
  config: AppConfig;
  database?: Database;
  logStream?: LogStream;
}

const UNSAFE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function buildLogger(
  config: AppConfig,
  stream?: LogStream,
): FastifyServerOptions['logger'] {
  if (!stream && config.nodeEnv === 'test') return false;
  return {
    level: config.logLevel === 'silent' ? 'silent' : config.logLevel,
    redact: {
      paths: [
        'req.headers.cookie',
        'req.headers.authorization',
        'res.headers["set-cookie"]',
        'cookie',
        'token',
        'password',
        'passwordHash',
      ],
      censor: '[redacted]',
    },
    ...(stream ? { stream } : {}),
  };
}

export async function buildApp(options: BuildAppOptions): Promise<FastifyInstance> {
  const { config } = options;
  const app = Fastify({
    logger: buildLogger(config, options.logStream),
    trustProxy: config.trustProxy,
    bodyLimit: 16 * 1024,
  });

  const database =
    options.database ??
    createDatabase(config.databaseUrl, {
      onPoolError: (error) => app.log.error({ err: error }, 'PostgreSQL pool error'),
    });
  const ownsDatabase = !options.database;

  app.addHook('onClose', async () => {
    if (ownsDatabase) await database.close();
  });

  const allowedOrigins = new Set(config.corsOrigins);

  await app.register(helmet);
  await app.register(cookie);
  await app.register(cors, {
    origin: (origin, callback) => {
      if (!origin) {
        callback(null, true);
        return;
      }
      callback(null, allowedOrigins.has(origin));
    },
    credentials: true,
    methods: ['GET', 'POST', 'OPTIONS'],
    allowedHeaders: ['Content-Type'],
    maxAge: 600,
  });
  await app.register(rateLimit, {
    global: true,
    max: config.rateLimitMax,
    timeWindow: '1 minute',
    errorResponseBuilder: (_request, context) =>
      new AppError(
        429,
        'RATE_LIMITED',
        `Too many requests. Try again in ${Math.max(1, Math.ceil(context.ttl / 1000))} seconds.`,
      ),
  });

  // Auth responses carry session state and must never be stored by a browser or
  // an upstream CDN/proxy (including Vercel rewrites to the API).
  app.addHook('onSend', async (request, reply) => {
    if (request.url.startsWith('/api')) {
      reply.header('Cache-Control', 'no-store');
    }
  });

  app.decorateRequest('auth', null);

  app.addHook('onRequest', async (request, reply) => {
    if (!UNSAFE_METHODS.has(request.method) || !request.url.startsWith('/api')) {
      return;
    }

    const originHeader = request.headers.origin;
    const refererHeader = request.headers.referer;
    let requestOrigin: string | null = null;

    if (typeof originHeader === 'string' && originHeader !== 'null') {
      requestOrigin = originHeader;
    } else if (!originHeader && typeof refererHeader === 'string') {
      try {
        requestOrigin = new URL(refererHeader).origin;
      } catch {
        requestOrigin = null;
      }
    }

    if (!requestOrigin || !allowedOrigins.has(requestOrigin)) {
      return reply
        .code(403)
        .send(errorBody('FORBIDDEN_ORIGIN', 'Request origin is not allowed.'));
    }
  });

  app.get('/api/health', { config: { rateLimit: false } }, async (request, reply) => {
    const timestamp = new Date().toISOString();
    try {
      await database.ping();
      return reply.code(200).send({ status: 'ok', database: 'ok', timestamp });
    } catch (error) {
      request.log.error({ err: error }, 'Database health check failed');
      return reply
        .code(503)
        .send({ status: 'error', database: 'unavailable', timestamp });
    }
  });

  registerAuthRoutes(app, { db: database.db, config });

  app.setNotFoundHandler((_request, reply) => {
    return reply.code(404).send(errorBody('NOT_FOUND', 'The requested endpoint was not found.'));
  });

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof ZodError) {
      const fields: Record<string, string> = {};
      for (const issue of error.issues) {
        const key = issue.path.join('.') || '_';
        if (!(key in fields)) fields[key] = issue.message;
      }
      return reply
        .code(400)
        .send(errorBody('VALIDATION_ERROR', 'Please check the highlighted fields.', fields));
    }

    if (error instanceof AppError) {
      return reply
        .code(error.statusCode)
        .send(errorBody(error.code, error.message, error.fields));
    }

    const statusCode =
      typeof error === 'object' && error !== null && 'statusCode' in error
        ? (error as { statusCode?: number }).statusCode
        : undefined;
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? (error as { code?: string }).code
        : undefined;

    if (statusCode === 400 && code === 'FST_ERR_CTP_INVALID_JSON_BODY') {
      return reply
        .code(400)
        .send(errorBody('INVALID_JSON', 'Request body must be valid JSON.'));
    }

    if (statusCode === 413 || code === 'FST_ERR_CTP_BODY_TOO_LARGE') {
      return reply
        .code(413)
        .send(errorBody('PAYLOAD_TOO_LARGE', 'Request body is too large.'));
    }

    request.log.error({ err: error }, 'Unhandled request error');
    return reply
      .code(500)
      .send(errorBody('INTERNAL_ERROR', 'An unexpected error occurred.'));
  });

  return app;
}
