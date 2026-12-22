import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEFAULT_MIGRATIONS_FOLDER } from '../src/db/migrate.js';
import { requireTestDatabaseUrl } from './helpers.js';

const testDatabaseUrl = requireTestDatabaseUrl();
let pool: Pool;

beforeAll(() => {
  pool = new Pool({ connectionString: testDatabaseUrl, max: 2 });
});

afterAll(async () => {
  await pool.end();
});

describe('database migrations', () => {
  it('created the expected tables, constraints and indexes', async () => {
    const tables = await pool.query<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
       ORDER BY table_name`,
    );
    expect(tables.rows.map((row) => row.table_name)).toEqual([
      'channels',
      'sessions',
      'users',
    ]);

    const constraints = await pool.query<{ constraint_name: string }>(
      `SELECT conname AS constraint_name FROM pg_constraint
       WHERE connamespace = 'public'::regnamespace`,
    );
    const names = constraints.rows.map((row) => row.constraint_name);
    expect(names).toEqual(
      expect.arrayContaining([
        'users_email_unique',
        'users_handle_unique',
        'users_email_lowercase',
        'users_handle_lowercase',
        'channels_owner_id_unique',
        'channels_handle_unique',
        'sessions_token_hash_unique',
      ]),
    );

    const indexes = await pool.query<{ indexname: string }>(
      `SELECT indexname FROM pg_indexes WHERE schemaname = 'public'`,
    );
    const indexNames = indexes.rows.map((row) => row.indexname);
    expect(indexNames).toEqual(
      expect.arrayContaining([
        'sessions_user_id_idx',
        'sessions_expires_at_idx',
        'sessions_token_hash_unique',
      ]),
    );

    const foreignKeys = await pool.query<{ delete_rule: string }>(
      `SELECT rc.delete_rule
       FROM information_schema.referential_constraints rc
       JOIN information_schema.table_constraints tc
         ON tc.constraint_name = rc.constraint_name
        AND tc.constraint_schema = rc.constraint_schema
       WHERE tc.table_schema = 'public'`,
    );
    expect(foreignKeys.rows).toHaveLength(2);
    expect(foreignKeys.rows.every((row) => row.delete_rule === 'CASCADE')).toBe(true);
  });

  it('applies cleanly to an empty schema and is idempotent', async () => {
    const schemaName = `migration_test_${Date.now()}`;
    await pool.query(`CREATE SCHEMA "${schemaName}"`);
    const migrationPool = new Pool({
      connectionString: testDatabaseUrl,
      max: 1,
      options: `-c search_path=${schemaName}`,
    });

    try {
      const db = drizzle(migrationPool);
      await migrate(db, {
        migrationsFolder: DEFAULT_MIGRATIONS_FOLDER,
        migrationsSchema: schemaName,
      });
      await migrate(db, {
        migrationsFolder: DEFAULT_MIGRATIONS_FOLDER,
        migrationsSchema: schemaName,
      });

      const tables = await migrationPool.query<{ table_name: string }>(
        `SELECT table_name FROM information_schema.tables
         WHERE table_schema = $1 AND table_type = 'BASE TABLE'
         ORDER BY table_name`,
        [schemaName],
      );
      expect(tables.rows.map((row) => row.table_name)).toEqual([
        '__drizzle_migrations',
        'channels',
        'sessions',
        'users',
      ]);

      const applied = await migrationPool.query<{ count: string }>(
        `SELECT count(*)::text AS count FROM "${schemaName}"."__drizzle_migrations"`,
      );
      expect(applied.rows[0]?.count).toBe('1');

      // Confirm SQL works inside the migrated schema.
      await migrationPool.query(
        `INSERT INTO users (email, handle, display_name, password_hash)
         VALUES ('schema@example.com', 'schema_user', 'Schema User', 'hash')`,
      );
      const result = await migrationPool.query<{ email: string }>(
        'SELECT email FROM users WHERE handle = $1',
        ['schema_user'],
      );
      expect(result.rows[0]?.email).toBe('schema@example.com');
      const deleted = await migrationPool.query('DELETE FROM users');
      expect(deleted.rowCount).toBe(1);
      await migrationPool.query('SELECT 1');
    } finally {
      await migrationPool.end();
      await pool.query(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
    }
  });
});
