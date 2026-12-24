import { loadEnvFile, readDatabaseUrl } from '../config.ts';
import { migrate } from '../db/migrate.ts';
import { createPool } from '../db/pool.ts';

loadEnvFile();
const pool = createPool(readDatabaseUrl(process.env));
try {
  const applied = await migrate(pool);
  for (const name of applied) console.log(`Applied ${name}`);
  if (applied.length === 0) console.log('Database is up to date');
} finally {
  await pool.end();
}
