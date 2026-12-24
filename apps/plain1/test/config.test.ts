import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readServerConfig } from '../src/config.ts';

const valid = { DATABASE_URL: 'postgres://localhost/db', JWT_SECRET: 's'.repeat(32) };

test('applies defaults', () => {
  assert.deepEqual(readServerConfig(valid), {
    databaseUrl: valid.DATABASE_URL,
    port: 3000,
    jwtSecret: valid.JWT_SECRET,
    jwtTtlSeconds: 3600,
  });
});

test('reads numbers', () => {
  const config = readServerConfig({ ...valid, PORT: '8080', JWT_TTL_SECONDS: '60' });
  assert.equal(config.port, 8080);
  assert.equal(config.jwtTtlSeconds, 60);
});

for (const [name, override] of Object.entries({
  DATABASE_URL: undefined,
  JWT_SECRET: 'too-short',
  PORT: '70000',
  JWT_TTL_SECONDS: '1h',
})) {
  test(`names ${name} when it is invalid`, () => {
    assert.throws(() => readServerConfig({ ...valid, [name]: override }), new RegExp(name));
  });
}
