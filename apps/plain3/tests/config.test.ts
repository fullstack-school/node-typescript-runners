import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { readConfig, readDatabaseUrl } from '../src/config.ts';

const env = { DATABASE_URL: 'postgres://localhost/x', JWT_SECRET: 's'.repeat(32) };

describe('readConfig', () => {
  test('applies defaults', () => {
    assert.deepEqual(readConfig(env), {
      databaseUrl: env.DATABASE_URL,
      jwtSecret: env.JWT_SECRET,
      port: 3000,
      jwtExpiresInSeconds: 3600,
    });
  });

  test('reads numbers from strings', () => {
    const config = readConfig({ ...env, PORT: '8080', JWT_EXPIRES_IN_SECONDS: '60' });
    assert.equal(config.port, 8080);
    assert.equal(config.jwtExpiresInSeconds, 60);
  });

  for (const [label, overrides, variable] of [
    ['a missing DATABASE_URL', { DATABASE_URL: undefined }, 'DATABASE_URL'],
    ['a missing JWT_SECRET', { JWT_SECRET: undefined }, 'JWT_SECRET'],
    ['a short JWT_SECRET', { JWT_SECRET: 'short' }, 'JWT_SECRET'],
    ['an invalid PORT', { PORT: 'http' }, 'PORT'],
    ['a zero token lifetime', { JWT_EXPIRES_IN_SECONDS: '0' }, 'JWT_EXPIRES_IN_SECONDS'],
  ] as const) {
    test(`rejects ${label}, naming the variable`, () => {
      assert.throws(() => readConfig({ ...env, ...overrides }), new RegExp(`${variable}: `));
    });
  }

  test('readDatabaseUrl does not need the web settings', () => {
    assert.equal(readDatabaseUrl({ DATABASE_URL: 'postgres://db' }), 'postgres://db');
  });
});
