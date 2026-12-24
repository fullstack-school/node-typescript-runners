import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, test } from 'node:test';
import { migrate } from '../src/db/migrate.ts';
import { createTestDatabase, type TestDatabase } from './helpers.ts';

let db: TestDatabase;
let dir: string;
beforeEach(async () => {
  db = await createTestDatabase();
  dir = await mkdtemp(join(tmpdir(), 'migrations-'));
});
afterEach(async () => {
  await db.drop();
  await rm(dir, { recursive: true });
});

async function tableExists(name: string): Promise<boolean> {
  const { rows } = await db.pool.query('SELECT to_regclass($1) IS NOT NULL AS found', [name]);
  return rows[0].found;
}

describe('migrate', () => {
  test("applies the project's migrations once", async () => {
    assert.deepEqual(await migrate(db.pool), ['001_initial_schema.sql']);
    assert.ok(await tableExists('tasks'));
    assert.deepEqual(await migrate(db.pool), []);
  });

  test('applies files in name order, and later only the new ones', async () => {
    await writeFile(join(dir, '002_b.sql'), 'ALTER TABLE a ADD COLUMN b int;');
    await writeFile(join(dir, '001_a.sql'), 'CREATE TABLE a (id int);');
    await writeFile(join(dir, 'notes.txt'), 'not a migration');
    assert.deepEqual(await migrate(db.pool, dir), ['001_a.sql', '002_b.sql']);
    await writeFile(join(dir, '003_c.sql'), 'CREATE TABLE c (id int);');
    assert.deepEqual(await migrate(db.pool, dir), ['003_c.sql']);
  });

  test('a failure names the file and rolls everything back', async () => {
    await writeFile(join(dir, '001_a.sql'), 'CREATE TABLE a (id int);');
    await writeFile(join(dir, '002_bad.sql'), 'CREATE TABLE b (id int); SELECT nonsense;');
    await assert.rejects(migrate(db.pool, dir), /Migration 002_bad\.sql failed: .*nonsense/);
    assert.equal(await tableExists('a'), false);
    assert.equal(await tableExists('b'), false);

    await writeFile(join(dir, '002_bad.sql'), 'CREATE TABLE b (id int);');
    assert.deepEqual(await migrate(db.pool, dir), ['001_a.sql', '002_bad.sql']);
  });

  test('concurrent runs apply each file once', async () => {
    const runs = await Promise.all([migrate(db.pool), migrate(db.pool), migrate(db.pool)]);
    assert.deepEqual(runs.flat(), ['001_initial_schema.sql']);
  });
});
