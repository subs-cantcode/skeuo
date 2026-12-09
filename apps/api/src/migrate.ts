import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { connect } from './db.js';

const url = process.env.DATABASE_MIGRATION_URL ?? process.env.DATABASE_URL;
if (!url) throw new Error('Set DATABASE_MIGRATION_URL or DATABASE_URL for migrations.');
const { db, pool } = connect(url);
try {
  await migrate(db, { migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)) });
  console.log('Skeuo database migrations applied.');
} finally {
  await pool.end();
}
