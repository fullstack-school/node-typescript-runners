import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { runMigrations } from '../src/db/migrate.js';
import { useSchema } from './helpers.js';

const { pool, schema } = useSchema();
const dirs: string[] = [];

async function migrationDir(files: Record<string, string>): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), 'migrations-'));
  dirs.push(dir);
  for (const [name, sql] of Object.entries(files)) await writeFile(path.join(dir, name), sql);
  return dir;
}

async function tables(): Promise<string[]> {
  const { rows } = await pool.query<{ tablename: string }>(
    'SELECT tablename FROM pg_tables WHERE schemaname = $1 ORDER BY tablename',
    [schema],
  );
  return rows.map((r) => r.tablename);
}

beforeEach(async () => {
  await pool.query(`DROP SCHEMA ${schema} CASCADE`);
  await pool.query(`CREATE SCHEMA ${schema}`);
});

afterAll(async () => {
  await Promise.all(dirs.map((d) => rm(d, { recursive: true })));
});

describe('runMigrations', () => {
  it('creates the schema, and does nothing the second time', async () => {
    expect(await runMigrations(pool)).toEqual([
      '001_create_users.sql',
      '002_create_projects.sql',
      '003_create_tasks.sql',
    ]);
    expect(await tables()).toEqual(['projects', 'schema_migrations', 'tasks', 'users']);
    expect(await runMigrations(pool)).toEqual([]);
  });

  it('applies files in name order and ignores other files', async () => {
    const dir = await migrationDir({
      '002_b.sql': 'ALTER TABLE a ADD COLUMN y int;',
      '001_a.sql': 'CREATE TABLE a (x int);',
      'README.md': 'not sql',
    });
    expect(await runMigrations(pool, dir)).toEqual(['001_a.sql', '002_b.sql']);
  });

  it('applies only files added since the last run', async () => {
    const dir = await migrationDir({ '001_a.sql': 'CREATE TABLE a (x int);' });
    await runMigrations(pool, dir);
    await writeFile(path.join(dir, '002_b.sql'), 'CREATE TABLE b (x int);');
    expect(await runMigrations(pool, dir)).toEqual(['002_b.sql']);
  });

  it('rolls back a failing file, keeps earlier ones and can resume', async () => {
    const dir = await migrationDir({
      '001_a.sql': 'CREATE TABLE a (x int);',
      '002_b.sql': 'CREATE TABLE b (x int); SELECT * FROM missing;',
    });
    await expect(runMigrations(pool, dir)).rejects.toThrow(/002_b\.sql failed.*missing/);
    expect(await tables()).toEqual(['a', 'schema_migrations']);

    await writeFile(path.join(dir, '002_b.sql'), 'CREATE TABLE b (x int);');
    expect(await runMigrations(pool, dir)).toEqual(['002_b.sql']);
  });

  it('applies each file once when run concurrently', async () => {
    const runs = await Promise.all([runMigrations(pool), runMigrations(pool), runMigrations(pool)]);
    expect(runs.flat()).toHaveLength(3);
  });
});
