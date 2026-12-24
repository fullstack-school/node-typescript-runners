import { config as loadDotenv } from 'dotenv';
import { z } from 'zod';

const databaseUrl = z
  .string({ error: 'is required' })
  .regex(/^postgres(ql)?:\/\//, 'must be a postgres:// URL');

const databaseSchema = z.object({ DATABASE_URL: databaseUrl });

const configSchema = z.object({
  PORT: z.coerce.number().int().min(0).max(65535).default(3000),
  DATABASE_URL: databaseUrl,
  JWT_SECRET: z.string({ error: 'is required' }).min(32, 'must be at least 32 characters'),
  JWT_EXPIRES_IN_SECONDS: z.coerce.number().int().positive().default(3600),
  BCRYPT_ROUNDS: z.coerce.number().int().min(10).max(15).default(12),
});

export interface Config {
  port: number;
  databaseUrl: string;
  jwtSecret: string;
  jwtExpiresInSeconds: number;
  bcryptRounds: number;
}

/** Loads .env into process.env. Variables that are already set win. */
export function loadEnvFile(): void {
  loadDotenv({ quiet: true });
}

function parseEnv<T>(schema: z.ZodType<T>, env: NodeJS.ProcessEnv): T {
  const result = schema.safeParse(env);
  if (!result.success) {
    const problems = result.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Invalid configuration:\n${problems.join('\n')}`);
  }
  return result.data;
}

export function readConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = parseEnv(configSchema, env);
  return {
    port: parsed.PORT,
    databaseUrl: parsed.DATABASE_URL,
    jwtSecret: parsed.JWT_SECRET,
    jwtExpiresInSeconds: parsed.JWT_EXPIRES_IN_SECONDS,
    bcryptRounds: parsed.BCRYPT_ROUNDS,
  };
}

/** For scripts that only need the database, so they don't demand a JWT secret. */
export function readDatabaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  return parseEnv(databaseSchema, env).DATABASE_URL;
}
