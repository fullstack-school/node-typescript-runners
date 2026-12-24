import { loadDatabaseUrl, loadEnvFile } from '../config.js';
import { runMigrations } from '../db/migrate.js';
import { createPool } from '../db/pool.js';

loadEnvFile();
const pool = createPool(loadDatabaseUrl());
try {
  const applied = await runMigrations(pool);
  console.log(applied.length ? `Applied:\n  ${applied.join('\n  ')}` : 'Already up to date.');
} finally {
  await pool.end();
}
