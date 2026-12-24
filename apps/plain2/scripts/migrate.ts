import { loadEnvFile, readDatabaseUrl } from '../src/config.ts';
import { migrate } from '../src/db/migrate.ts';
import { createPool } from '../src/db/pool.ts';

loadEnvFile();
const pool = createPool(readDatabaseUrl(process.env));
try {
  const applied = await migrate(pool);
  for (const name of applied) console.log(`Applied ${name}`);
  if (applied.length === 0) console.log('Already up to date');
} finally {
  await pool.end();
}
