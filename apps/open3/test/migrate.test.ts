import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runMigrations } from '../src/db/migrate.js';
import { createTestDb, type TestDb } from './helpers.js';

let db: TestDb;
let dir: string;
beforeEach(async () => {
  db = await createTestDb();
  dir = await mkdtemp(path.join(tmpdir(), 'migrations-'));
});
afterEach(async () => {
  await db?.drop();
  if (dir) await rm(dir, { recursive: true });
});

const write = (name: string, sql: string) => writeFile(path.join(dir, name), sql);

async function tableExists(name: string): Promise<boolean> {
  const { rows } = await db.pool.query('SELECT to_regclass($1) IS NOT NULL AS found', [name]);
  return rows[0].found;
}

describe('runMigrations', () => {
  it("applies the project's migrations once, in order", async () => {
    expect(await runMigrations(db.pool)).toEqual([
      '001_create_users.sql',
      '002_create_projects.sql',
      '003_create_tasks.sql',
    ]);
    expect(await runMigrations(db.pool)).toEqual([]);
  });

  it('is safe to run concurrently', async () => {
    const runs = await Promise.all([1, 2, 3].map(() => runMigrations(db.pool)));
    expect(runs.map((r) => r.length).sort()).toEqual([0, 0, 3]);
  });

  it('applies only new files on later runs', async () => {
    await write('001_a.sql', 'CREATE TABLE a (id int)');
    await runMigrations(db.pool, dir);
    await write('002_b.sql', 'CREATE TABLE b (id int)');
    expect(await runMigrations(db.pool, dir)).toEqual(['002_b.sql']);
  });

  it('rolls back a failing file, keeps earlier ones and can be retried', async () => {
    await write('001_a.sql', 'CREATE TABLE a (id int)');
    await write('002_b.sql', 'CREATE TABLE b (id int); SELECT * FROM missing;');
    await expect(runMigrations(db.pool, dir)).rejects.toThrow(/002_b\.sql failed/);
    expect(await tableExists('a')).toBe(true);
    expect(await tableExists('b')).toBe(false);

    await write('002_b.sql', 'CREATE TABLE b (id int)');
    expect(await runMigrations(db.pool, dir)).toEqual(['002_b.sql']);
  });

  it('refuses to continue when an applied file was edited', async () => {
    await write('001_a.sql', 'CREATE TABLE a (id int)');
    await runMigrations(db.pool, dir);
    await write('001_a.sql', 'CREATE TABLE a (id bigint)');
    await expect(runMigrations(db.pool, dir)).rejects.toThrow(/changed after it was applied/);
  });
});
