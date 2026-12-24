import { loadEnvFile, requireDatabaseUrl } from '../config/config.ts';
import { runMigrations } from '../db/migrate.ts';
import { createPool } from '../db/pool.ts';

loadEnvFile();
const pool = createPool(requireDatabaseUrl(process.env));
try {
  const applied = await runMigrations(pool);
  console.log(applied.length ? `Applied: ${applied.join(', ')}` : 'Database is up to date');
} catch (err) {
  console.error((err as Error).message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
