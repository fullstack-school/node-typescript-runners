import { loadEnvFile, readDatabaseUrl } from '../config.js';
import { runMigrations } from '../db/migrate.js';
import { createPool } from '../db/pool.js';

loadEnvFile();
const pool = createPool(readDatabaseUrl());
try {
  const applied = await runMigrations(pool);
  for (const name of applied) console.log(`Applied ${name}`);
  if (applied.length === 0) console.log('Database is up to date');
} catch (err) {
  console.error((err as Error).message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
