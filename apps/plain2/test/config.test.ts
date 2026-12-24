import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readConfig } from '../src/config.ts';

const valid = { DATABASE_URL: 'postgres://localhost/db', JWT_SECRET: 'x'.repeat(32) };

test('applies defaults', () => {
  assert.deepEqual(readConfig(valid), {
    databaseUrl: 'postgres://localhost/db',
    jwtSecret: 'x'.repeat(32),
    jwtTtlSeconds: 3600,
    port: 3000,
  });
});

test('converts numeric settings', () => {
  const config = readConfig({ ...valid, PORT: '8080', JWT_TTL_SECONDS: '60' });
  assert.equal(config.port, 8080);
  assert.equal(config.jwtTtlSeconds, 60);
});

const invalid: [string, NodeJS.ProcessEnv][] = [
  ['DATABASE_URL', { DATABASE_URL: undefined }],
  ['JWT_SECRET', { JWT_SECRET: undefined }],
  ['JWT_SECRET', { JWT_SECRET: 'too short' }],
  ['PORT', { PORT: 'http' }],
  ['JWT_TTL_SECONDS', { JWT_TTL_SECONDS: '0' }],
];
for (const [name, override] of invalid) {
  test(`rejects ${name}=${override[name]}`, () => {
    assert.throws(() => readConfig({ ...valid, ...override }), new RegExp(name));
  });
}
