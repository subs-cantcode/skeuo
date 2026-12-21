import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

export type CookieSameSite = 'lax' | 'none' | 'strict';

export interface AppConfig {
  nodeEnv: 'development' | 'test' | 'production';
  host: string;
  port: number;
  databaseUrl: string;
  corsOrigins: string[];
  cookieName: string;
  cookieSecure: boolean;
  cookieSameSite: CookieSameSite;
  sessionTtlSeconds: number;
  logLevel: string;
  rateLimitMax: number;
  authRateLimitMax: number;
  /** Trust X-Forwarded-* headers from a hosting platform proxy. */
  trustProxy: boolean;
}

const booleanString = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.enum(['true', 'false']))
  .transform((value) => value === 'true');

const optionalBooleanString = z.preprocess(
  (value) => (value === '' ? undefined : value),
  booleanString.optional(),
);

const rawEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_HOST: z.string().trim().min(1).default('127.0.0.1'),
  // API_PORT wins when both are set. PORT is the conventional variable injected
  // by hosting platforms such as Render.
  API_PORT: z.coerce.number().int().min(1).max(65535).optional(),
  PORT: z.coerce.number().int().min(1).max(65535).optional(),
  TRUST_PROXY: optionalBooleanString,
  DATABASE_URL: z
    .string()
    .trim()
    .min(1, 'DATABASE_URL is required')
    .refine(
      (value) => value.startsWith('postgresql://') || value.startsWith('postgres://'),
      'DATABASE_URL must be a PostgreSQL connection string',
    ),
  CORS_ORIGINS: z
    .string()
    .trim()
    .default('http://localhost:5173,http://127.0.0.1:5173'),
  COOKIE_NAME: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .regex(/^[A-Za-z0-9_-]+$/, 'COOKIE_NAME may only contain letters, numbers, underscores and dashes')
    .default('skeuo_session'),
  COOKIE_SECURE: optionalBooleanString,
  COOKIE_SAME_SITE: z.enum(['lax', 'none', 'strict']).default('lax'),
  SESSION_TTL_HOURS: z.coerce.number().positive().max(24 * 365).default(168),
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(120),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(10),
});

function parseOrigins(value: string): string[] {
  const origins = value
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      let url: URL;
      try {
        url = new URL(entry);
      } catch {
        throw new Error(`Invalid CORS origin: ${entry}`);
      }
      if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        throw new Error(`CORS origin must use http or https: ${entry}`);
      }
      if (url.origin !== entry.replace(/\/$/, '')) {
        throw new Error(`CORS origin must not include a path, query or fragment: ${entry}`);
      }
      return url.origin;
    });

  if (origins.length === 0) throw new Error('CORS_ORIGINS must include at least one origin');
  return [...new Set(origins)];
}

/** Parse and validate environment values. Throws a readable error on bad input. */
export function parseConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = rawEnvSchema.safeParse(env);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${details}`);
  }

  const raw = parsed.data;
  let corsOrigins: string[];
  try {
    corsOrigins = parseOrigins(raw.CORS_ORIGINS);
  } catch (error) {
    throw new Error(
      `Invalid environment configuration: ${error instanceof Error ? error.message : 'invalid CORS_ORIGINS'}`,
    );
  }

  const cookieSecure = raw.COOKIE_SECURE ?? raw.NODE_ENV === 'production';
  if (raw.NODE_ENV === 'production' && !cookieSecure) {
    throw new Error('Invalid environment configuration: COOKIE_SECURE must be true in production');
  }
  if (raw.COOKIE_SAME_SITE === 'none' && !cookieSecure) {
    throw new Error(
      'Invalid environment configuration: COOKIE_SAME_SITE=none requires COOKIE_SECURE=true',
    );
  }

  return {
    nodeEnv: raw.NODE_ENV,
    host: raw.API_HOST,
    port: raw.API_PORT ?? raw.PORT ?? 3001,
    databaseUrl: raw.DATABASE_URL,
    corsOrigins,
    cookieName: raw.COOKIE_NAME,
    cookieSecure,
    cookieSameSite: raw.COOKIE_SAME_SITE,
    sessionTtlSeconds: Math.round(raw.SESSION_TTL_HOURS * 60 * 60),
    logLevel: raw.LOG_LEVEL,
    rateLimitMax: raw.RATE_LIMIT_MAX,
    authRateLimitMax: raw.AUTH_RATE_LIMIT_MAX,
    trustProxy: raw.TRUST_PROXY ?? false,
  };
}

/** Load the repository root .env without overriding variables already set. */
export function loadDotenv(): void {
  const repoRoot = fileURLToPath(new URL('../../../..', import.meta.url));
  dotenv.config({ path: path.join(repoRoot, '.env'), quiet: true });
}

export function loadConfig(): AppConfig {
  loadDotenv();
  return parseConfig(process.env);
}
