import { loadConfig } from '../config/env.js';
import { runMigrations } from './migrate.js';

async function main(): Promise<void> {
  const config = loadConfig();
  await runMigrations(config.databaseUrl);
  console.log('Database migrations applied.');
}

main().catch((error: unknown) => {
  console.error(
    'Database migration failed:',
    error instanceof Error ? error.message : 'unknown error',
  );
  process.exitCode = 1;
});
