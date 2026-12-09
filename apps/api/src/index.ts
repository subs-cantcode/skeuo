import { attachDatabasePool } from '@vercel/functions';
import { buildApp } from './app.js';
import { connect } from './db.js';

const deployed = process.env.VERCEL === '1';
const secure = process.env.NODE_ENV === 'production' || deployed;
const url = process.env.DATABASE_URL;
const origin = process.env.PUBLIC_ORIGIN;
if (!url || !origin) throw new Error('Set DATABASE_URL and PUBLIC_ORIGIN before starting Skeuo API.');

const { db, pool } = connect(url);
if (deployed) attachDatabasePool(pool);
const app = buildApp({ db, publicOrigin: origin, secureCookies: secure, logger: true });
app.addHook('onClose', async () => { await pool.end(); });
if (!deployed) {
  for (const signal of ['SIGTERM', 'SIGINT'] as const) {
    process.once(signal, () => { void app.close().catch(() => { process.exitCode = 1; }); });
  }
}
await app.listen({ host: process.env.HOST ?? '127.0.0.1', port: Number(process.env.PORT ?? 3001) });
