import { attachDatabasePool } from '@vercel/functions';
import { buildApp } from './app.js';
import { connect } from './db.js';

export function deployedApp() {
  const url = process.env.DATABASE_URL;
  const host = process.env.VERCEL_ENV === 'production'
    ? (process.env.VERCEL_PROJECT_PRODUCTION_URL ?? process.env.VERCEL_URL)
    : process.env.VERCEL_URL;
  const origin = process.env.PUBLIC_ORIGIN ?? (host ? 'https://' + host : undefined);
  if (!url || !origin) return null;
  const { db, pool } = connect(url);
  if (process.env.VERCEL === '1') attachDatabasePool(pool);
  const app = buildApp({ db, publicOrigin: origin, secureCookies: true, logger: true });
  app.addHook('onClose', async () => { await pool.end(); });
  return app;
}
