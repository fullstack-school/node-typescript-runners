import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { migrate } from '../src/db/migrate.ts';
import { createTestSchema } from './helpers.ts';

async function migrationsDir(files: Record<string, string>): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'migrations-'));
  after(() => rm(dir, { recursive: true }));
  for (const [name, sql] of Object.entries(files)) await writeFile(join(dir, name), sql);
  return dir;
}

test('applies files in order, once, and picks up new ones', async () => {
  const { pool } = await createTestSchema();
  const dir = await migrationsDir({
    '002_b.sql': 'ALTER TABLE a ADD COLUMN n int',
    '001_a.sql': 'CREATE TABLE a ()',
    'notes.txt': 'not sql',
  });
  assert.deepEqual(await migrate(pool, dir), ['001_a.sql', '002_b.sql']);
  assert.deepEqual(await migrate(pool, dir), []);
  await writeFile(join(dir, '003_c.sql'), 'INSERT INTO a VALUES (1)');
  assert.deepEqual(await migrate(pool, dir), ['003_c.sql']);
});

test('rolls back a failing file completely, keeping earlier ones', async () => {
  const { pool } = await createTestSchema();
  const dir = await migrationsDir({
    '001_ok.sql': 'CREATE TABLE ok ()',
    '002_bad.sql': 'CREATE TABLE half (); SELECT * FROM missing;',
  });
  await assert.rejects(migrate(pool, dir), /002_bad\.sql failed.*missing/);
  const { rows } = await pool.query(
    `SELECT to_regclass('ok') IS NOT NULL AS ok, to_regclass('half') IS NOT NULL AS half`,
  );
  assert.deepEqual(rows, [{ ok: true, half: false }]);

  await writeFile(join(dir, '002_bad.sql'), 'CREATE TABLE half ()');
  assert.deepEqual(await migrate(pool, dir), ['002_bad.sql']);
});

test('concurrent runs apply each file once', async () => {
  const { pool } = await createTestSchema();
  const dir = await migrationsDir({ '001_a.sql': 'CREATE TABLE a ()' });
  const results = await Promise.all([migrate(pool, dir), migrate(pool, dir), migrate(pool, dir)]);
  assert.deepEqual(results.flat(), ['001_a.sql']);
});
