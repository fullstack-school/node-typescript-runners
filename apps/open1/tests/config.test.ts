import { describe, expect, it } from 'vitest';
import { loadConfig, loadDatabaseUrl } from '../src/config.js';

const valid = { DATABASE_URL: 'postgres://localhost/db', JWT_SECRET: 'x'.repeat(32) };

describe('loadConfig', () => {
  it('applies defaults', () => {
    expect(loadConfig(valid)).toEqual({
      databaseUrl: valid.DATABASE_URL,
      jwtSecret: valid.JWT_SECRET,
      jwtExpiresInSeconds: 3600,
      bcryptRounds: 12,
      port: 3000,
    });
  });

  it('reads numbers from strings', () => {
    const config = loadConfig({ ...valid, PORT: '8080', JWT_EXPIRES_IN_SECONDS: '60', BCRYPT_ROUNDS: '10' });
    expect(config).toMatchObject({ port: 8080, jwtExpiresInSeconds: 60, bcryptRounds: 10 });
  });

  it('names every missing variable', () => {
    expect(() => loadConfig({})).toThrow(/DATABASE_URL: is required.*JWT_SECRET: is required/);
  });

  it.each([
    ['JWT_SECRET', 'short'],
    ['DATABASE_URL', 'mysql://localhost/db'],
    ['PORT', 'http'],
    ['PORT', '70000'],
    ['BCRYPT_ROUNDS', '1'],
  ])('rejects %s=%s', (name, value) => {
    expect(() => loadConfig({ ...valid, [name]: value })).toThrow(name);
  });
});

it('loadDatabaseUrl does not need the HTTP settings', () => {
  expect(loadDatabaseUrl({ DATABASE_URL: valid.DATABASE_URL })).toBe(valid.DATABASE_URL);
});
