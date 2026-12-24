import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Pool } from 'pg';

// Same relative location from src/db and dist/db.
const DEFAULT_DIR = fileURLToPath(new URL('../../migrations', import.meta.url));
// Arbitrary key that stops concurrent runs from interleaving.
const LOCK_KEY = 727_401_113;

/**
 * Applies pending .sql files in filename order, each in its own transaction.
 * Returns the names of the files that were applied.
 */
export async function runMigrations(pool: Pool, dir = DEFAULT_DIR): Promise<string[]> {
  const files = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort();
  const client = await pool.connect();
  let failure: Error | undefined;
  try {
    await client.query('SELECT pg_advisory_lock($1)', [LOCK_KEY]);
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        name       text PRIMARY KEY,
        checksum   text NOT NULL,
        applied_at timestamptz NOT NULL DEFAULT now()
      )`);
    const { rows } = await client.query<{ name: string; checksum: string }>(
      'SELECT name, checksum FROM schema_migrations',
    );
    const done = new Map(rows.map((r) => [r.name, r.checksum]));

    const applied: string[] = [];
    for (const name of files) {
      const sql = await readFile(path.join(dir, name), 'utf8');
      const checksum = createHash('sha256').update(sql).digest('hex');
      const previous = done.get(name);
      if (previous === checksum) continue;
      if (previous !== undefined) {
        throw new Error(`Migration ${name} was changed after it was applied; add a new one instead`);
      }
      try {
        await client.query('BEGIN');
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations (name, checksum) VALUES ($1, $2)', [
          name,
          checksum,
        ]);
        await client.query('COMMIT');
      } catch (cause) {
        await client.query('ROLLBACK');
        throw new Error(`Migration ${name} failed: ${(cause as Error).message}`, { cause });
      }
      applied.push(name);
    }
    await client.query('SELECT pg_advisory_unlock($1)', [LOCK_KEY]);
    return applied;
  } catch (err) {
    failure = err as Error;
    throw err;
  } finally {
    // On failure, close the connection, which also releases the lock.
    client.release(failure);
  }
}
