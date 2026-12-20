import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.js';

export interface Database {
  pool: Pool;
  db: ReturnType<typeof drizzle<typeof schema>>;
  ping: () => Promise<void>;
  close: () => Promise<void>;
}

export interface CreateDatabaseOptions {
  maxConnections?: number;
  onPoolError?: (error: Error) => void;
}

export function createDatabase(
  databaseUrl: string,
  options: CreateDatabaseOptions = {},
): Database {
  const pool = new Pool({
    connectionString: databaseUrl,
    max: options.maxConnections ?? 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    application_name: 'skeuo-api',
  });

  pool.on('error', (error) => {
    if (options.onPoolError) options.onPoolError(error);
    else console.error('PostgreSQL pool error:', error.message);
  });

  const db = drizzle(pool, { schema });

  return {
    pool,
    db,
    async ping() {
      await pool.query('SELECT 1');
    },
    async close() {
      await pool.end();
    },
  };
}
