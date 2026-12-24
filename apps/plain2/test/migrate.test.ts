import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { beforeEach, test, type TestContext } from 'node:test';
import { migrate } from '../src/db/migrate.ts';
import { createTestSchema } from './helpers.ts';

const { pool } = await createTestSchema();
const ALL = ['001_create_users.sql', '002_create_projects.sql', '003_create_tasks.sql'];

const tables = async (): Promise<string[]> => {
  const { rows } = await pool.query(
    'SELECT tablename FROM pg_tables WHERE schemaname = current_schema() ORDER BY tablename',
  );
  return rows.map((row) => row.tablename);
};

async function migrationDir(t: TestContext, files: Record<string, string>): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), 'migrations-'));
  t.after(() => rm(dir, { recursive: true }));
  for (const [name, sql] of Object.entries(files)) await writeFile(path.join(dir, name), sql);
  return dir;
}

beforeEach(async () => {
  // Only ever touches the throwaway schema this file created.
  for (const table of await tables()) await pool.query(`DROP TABLE "${table}" CASCADE`);
});

test('applies every migration in order, once', async () => {
  assert.deepEqual(await migrate(pool), ALL);
  assert.deepEqual(await tables(), ['projects', 'schema_migrations', 'tasks', 'users']);
  assert.deepEqual(await migrate(pool), []);
});

test('is safe to run concurrently', async () => {
  const runs = await Promise.all([migrate(pool), migrate(pool), migrate(pool)]);
  assert.deepEqual(runs.flat(), ALL);
});

test('applies only the files added since the last run', async (t) => {
  const dir = await migrationDir(t, { '001_a.sql': 'CREATE TABLE a (id int)', 'notes.txt': 'not SQL' });
  assert.deepEqual(await migrate(pool, dir), ['001_a.sql']);
  await writeFile(path.join(dir, '002_b.sql'), 'CREATE TABLE b (id int)');
  assert.deepEqual(await migrate(pool, dir), ['002_b.sql']);
});

test('applies nothing when a migration fails, and names the file', async (t) => {
  const dir = await migrationDir(t, {
    '001_good.sql': 'CREATE TABLE good (id int)',
    '002_bad.sql': 'CREATE TABLE half (id int); SELECT nonsense;',
  });
  await assert.rejects(migrate(pool, dir), /002_bad\.sql failed: column "nonsense" does not exist/);
  assert.deepEqual(await tables(), []);
});
