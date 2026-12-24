import { describe, expect, it } from 'vitest';
import { parseConfig, requireDatabaseUrl } from '../src/config/config.js';
import { hashPassword, verifyPassword } from '../src/services/password.js';

describe('parseConfig', () => {
  const env = { DATABASE_URL: 'postgres://localhost/x', JWT_SECRET: 's'.repeat(32) };

  it('applies defaults', () => {
    expect(parseConfig(env)).toEqual({
      databaseUrl: env.DATABASE_URL,
      jwtSecret: env.JWT_SECRET,
      jwtExpiresInSeconds: 3600,
      port: 3000,
    });
  });

  it('reads numbers from strings', () => {
    expect(parseConfig({ ...env, PORT: '8080', JWT_EXPIRES_IN_SECONDS: '60' })).toMatchObject({
      port: 8080,
      jwtExpiresInSeconds: 60,
    });
  });

  it.each([
    ['DATABASE_URL', undefined],
    ['JWT_SECRET', undefined],
    ['JWT_SECRET', 'too short'],
    ['PORT', 'abc'],
    ['JWT_EXPIRES_IN_SECONDS', '0'],
  ])('names %s when it is %s', (key, value) => {
    expect(() => parseConfig({ ...env, [key]: value })).toThrow(key);
  });

  it('requires DATABASE_URL for scripts', () => {
    expect(() => requireDatabaseUrl({})).toThrow('DATABASE_URL');
  });
});

describe('password hashing', () => {
  it('verifies the right password and rejects others', async () => {
    const hash = await hashPassword('pässword');
    expect(await verifyPassword('pässword', hash)).toBe(true);
    expect(await verifyPassword('password', hash)).toBe(false);
  });

  it('compares the whole of a long password', async () => {
    const hash = await hashPassword('x'.repeat(100) + 'a');
    expect(await verifyPassword('x'.repeat(100) + 'b', hash)).toBe(false);
  });

  it('rejects a stored value it does not recognise', async () => {
    expect(await verifyPassword('x', 'plaintext')).toBe(false);
  });
});
