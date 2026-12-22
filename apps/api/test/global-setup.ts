import { loadDotenv } from '../src/config/env.js';
import { runMigrations } from '../src/db/migrate.js';
import { requireTestDatabaseUrl } from './helpers.js';

export default async function setup(): Promise<void> {
  loadDotenv();
  await runMigrations(requireTestDatabaseUrl());
}
