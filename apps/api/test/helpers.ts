import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { Pool } from 'pg';
import { buildApp, type LogStream } from '../src/app.js';
import { parseConfig, type AppConfig } from '../src/config/env.js';

export const TEST_ORIGIN = 'http://localhost:5173';
export const OTHER_ORIGIN = 'http://127.0.0.1:5173';
export const EVIL_ORIGIN = 'http://evil.example';

export function requireTestDatabaseUrl(): string {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) {
    throw new Error(
      'TEST_DATABASE_URL is required for API integration tests. Copy .env.example to .env and start PostgreSQL.',
    );
  }
  const databaseName = new URL(url).pathname.replace(/^\//, '');
  if (!databaseName.endsWith('_test')) {
    throw new Error(
      `Refusing to run tests against database "${databaseName}": TEST_DATABASE_URL must name a database ending in _test.`,
    );
  }
  return url;
}

export function makeTestConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  const base = parseConfig({
    ...process.env,
    NODE_ENV: 'test',
    DATABASE_URL: requireTestDatabaseUrl(),
    CORS_ORIGINS: `${TEST_ORIGIN},${OTHER_ORIGIN}`,
    COOKIE_NAME: 'skeuo_session',
    COOKIE_SECURE: 'false',
    SESSION_TTL_HOURS: '1',
    LOG_LEVEL: 'info',
    RATE_LIMIT_MAX: '10000',
    AUTH_RATE_LIMIT_MAX: '1000',
  });
  return { ...base, ...overrides };
}

export interface TestApp {
  app: FastifyInstance;
  config: AppConfig;
  pool: Pool;
  reset: () => Promise<void>;
  close: () => Promise<void>;
}

export async function createTestApp(
  overrides: Partial<AppConfig> = {},
  options: { logStream?: LogStream } = {},
): Promise<TestApp> {
  const config = makeTestConfig(overrides);
  const app = await buildApp({ config, logStream: options.logStream });
  const pool = new Pool({ connectionString: config.databaseUrl, max: 2 });
  await app.ready();

  return {
    app,
    config,
    pool,
    async reset() {
      await pool.query('TRUNCATE TABLE sessions, channels, users RESTART IDENTITY CASCADE');
    },
    async close() {
      await app.close();
      await pool.end();
    },
  };
}

export function cookieValue(response: LightMyRequestResponse, name = 'skeuo_session'): string {
  const header = response.headers['set-cookie'];
  const values = Array.isArray(header) ? header : header ? [header] : [];
  const match = values.find((entry) => entry.startsWith(`${name}=`));
  if (!match) throw new Error(`Missing ${name} cookie in response`);
  return match.split(';')[0] ?? '';
}

export function rawSetCookie(response: LightMyRequestResponse, name = 'skeuo_session'): string {
  const header = response.headers['set-cookie'];
  const values = Array.isArray(header) ? header : header ? [header] : [];
  const match = values.find((entry) => entry.startsWith(`${name}=`));
  if (!match) throw new Error(`Missing ${name} cookie in response`);
  return match;
}

export const validRegistration = {
  email: 'ada@example.com',
  password: 'correct-horse-battery-staple',
  displayName: 'Ada Lovelace',
  handle: 'ada_lovelace',
};

export function registerPayload(overrides: Record<string, unknown> = {}) {
  return { ...validRegistration, ...overrides };
}

export async function registerUser(
  app: FastifyInstance,
  overrides: Record<string, unknown> = {},
): Promise<LightMyRequestResponse> {
  return app.inject({
    method: 'POST',
    url: '/api/auth/register',
    headers: { origin: TEST_ORIGIN },
    payload: registerPayload(overrides),
  });
}
