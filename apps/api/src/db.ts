import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema.js';

export type Db = NodePgDatabase<typeof schema>;
export function connect(url: string) {
  const pool = new pg.Pool({
    connectionString: url,
    max: 4,
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 15_000,
    statement_timeout: 8_000,
  });
  pool.on('error', () => console.error('An idle Skeuo database connection closed unexpectedly.'));
  return { db: drizzle(pool, { schema }), pool };
}
