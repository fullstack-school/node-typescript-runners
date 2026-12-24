import { describe, expect, it } from 'vitest';
import { readConfig, readDatabaseUrl } from '../src/config.js';

const valid = {
  DATABASE_URL: 'postgres://user:pass@localhost:5432/db',
  JWT_SECRET: 'x'.repeat(32),
};

describe('readConfig', () => {
  it('applies defaults', () => {
    expect(readConfig(valid)).toEqual({
      port: 3000,
      databaseUrl: valid.DATABASE_URL,
      jwtSecret: valid.JWT_SECRET,
      jwtExpiresInSeconds: 3600,
      bcryptRounds: 12,
    });
  });

  it('converts numeric settings', () => {
    const env = { ...valid, PORT: '8080', JWT_EXPIRES_IN_SECONDS: '60', BCRYPT_ROUNDS: '10' };
    expect(readConfig(env)).toMatchObject({ port: 8080, jwtExpiresInSeconds: 60, bcryptRounds: 10 });
  });

  it('reports every problem at once', () => {
    expect(() => readConfig({ PORT: 'abc' })).toThrow(/PORT[^]*DATABASE_URL[^]*JWT_SECRET/);
  });

  it.each([
    ['JWT_SECRET', 'too-short'],
    ['DATABASE_URL', 'mysql://localhost/db'],
    ['PORT', '70000'],
    ['BCRYPT_ROUNDS', '4'],
  ])('rejects %s=%s', (name, value) => {
    expect(() => readConfig({ ...valid, [name]: value })).toThrow(name);
  });
});

describe('readDatabaseUrl', () => {
  it('does not need the other settings', () => {
    expect(readDatabaseUrl({ DATABASE_URL: valid.DATABASE_URL })).toBe(valid.DATABASE_URL);
    expect(() => readDatabaseUrl({})).toThrow('DATABASE_URL');
  });
});
