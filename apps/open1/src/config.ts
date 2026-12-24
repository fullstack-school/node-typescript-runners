import { existsSync } from 'node:fs';
import { z } from 'zod';

const databaseSchema = z.object({
  DATABASE_URL: z.string({ error: 'is required' }).regex(/^postgres(ql)?:\/\//, 'must be a postgres:// URL'),
});

const configSchema = databaseSchema.extend({
  JWT_SECRET: z.string({ error: 'is required' }).min(32, 'must be at least 32 characters'),
  JWT_EXPIRES_IN_SECONDS: z.coerce.number().int().positive().default(3600),
  BCRYPT_ROUNDS: z.coerce.number().int().min(4).max(20).default(12),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
});

export interface Config {
  databaseUrl: string;
  jwtSecret: string;
  jwtExpiresInSeconds: number;
  bcryptRounds: number;
  port: number;
}

/** Loads ./.env if present. Variables already set in the environment win. */
export function loadEnvFile(): void {
  if (existsSync('.env')) process.loadEnvFile('.env');
}

function parseEnv<T extends z.ZodType>(schema: T, env: NodeJS.ProcessEnv): z.output<T> {
  const result = schema.safeParse(env);
  if (!result.success) {
    const problems = result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`);
    throw new Error(`Invalid configuration: ${problems.join('; ')}`);
  }
  return result.data;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = parseEnv(configSchema, env);
  return {
    databaseUrl: parsed.DATABASE_URL,
    jwtSecret: parsed.JWT_SECRET,
    jwtExpiresInSeconds: parsed.JWT_EXPIRES_IN_SECONDS,
    bcryptRounds: parsed.BCRYPT_ROUNDS,
    port: parsed.PORT,
  };
}

/** For scripts that need the database but none of the HTTP settings. */
export function loadDatabaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  return parseEnv(databaseSchema, env).DATABASE_URL;
}
