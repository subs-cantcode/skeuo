import { createHash, randomBytes } from 'node:crypto';
import type { CookieSerializeOptions } from '@fastify/cookie';
import type { AppConfig } from '../config/env.js';

const SESSION_TOKEN_BYTES = 32;

export function generateSessionToken(): string {
  return randomBytes(SESSION_TOKEN_BYTES).toString('base64url');
}

/** Store only a one-way hash of the session token in PostgreSQL. */
export function hashSessionToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

export function sessionCookieOptions(
  config: Pick<AppConfig, 'cookieSecure' | 'cookieSameSite' | 'sessionTtlSeconds'>,
): CookieSerializeOptions {
  return {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: config.cookieSameSite,
    path: '/',
    maxAge: config.sessionTtlSeconds,
  };
}

export function clearCookieOptions(
  config: Pick<AppConfig, 'cookieSecure' | 'cookieSameSite'>,
): CookieSerializeOptions {
  return {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: config.cookieSameSite,
    path: '/',
  };
}
