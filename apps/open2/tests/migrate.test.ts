import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runMigrations } from '../src/db/migrate.js';
import { createTestDb, type TestDb } from './helpers.js';

const ALL = ['001_create_users.sql', '002_create_projects.sql', '003_create_tasks.sql'];

let db: TestDb;
let dir: string;
beforeEach(async () => {
  db = await createTestDb();
  dir = await mkdtemp(path.join(tmpdir(), 'migrations-'));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
  await db.drop();
});

const tableExists = async (name: string) =>
  (await db.pool.query('SELECT to_regclass($1) IS NOT NULL AS found', [name])).rows[0].found;

describe('runMigrations', () => {
  it('applies the project migrations in order, once', async () => {
    expect(await runMigrations(db.pool)).toEqual(ALL);
    expect(await runMigrations(db.pool)).toEqual([]);
    for (const table of ['users', 'projects', 'tasks']) expect(await tableExists(table)).toBe(true);
  });

  it('is safe to run concurrently', async () => {
    const runs = await Promise.all([1, 2, 3].map(() => runMigrations(db.pool)));
    expect(runs.flat()).toEqual(ALL);
  });

  it('applies only new files on later runs, ignoring non-SQL files', async () => {
    await writeFile(path.join(dir, '001_a.sql'), 'CREATE TABLE a (id int)');
    await writeFile(path.join(dir, 'README.md'), 'not sql');
    expect(await runMigrations(db.pool, dir)).toEqual(['001_a.sql']);
    await writeFile(path.join(dir, '002_b.sql'), 'CREATE TABLE b (id int)');
    expect(await runMigrations(db.pool, dir)).toEqual(['002_b.sql']);
  });

  it('names the failing file, rolls the whole run back, and can be retried', async () => {
    await writeFile(path.join(dir, '001_a.sql'), 'CREATE TABLE a (id int)');
    await writeFile(path.join(dir, '002_b.sql'), 'CREATE TABLE b (id int); SELECT nonsense;');
    await expect(runMigrations(db.pool, dir)).rejects.toThrow(/002_b\.sql failed.*nonsense/);
    expect(await tableExists('a')).toBe(false);
    expect(await tableExists('b')).toBe(false);

    await writeFile(path.join(dir, '002_b.sql'), 'CREATE TABLE b (id int)');
    expect(await runMigrations(db.pool, dir)).toEqual(['001_a.sql', '002_b.sql']);
  });
});
