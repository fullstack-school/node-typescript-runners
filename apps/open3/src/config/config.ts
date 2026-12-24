import dotenv from 'dotenv';
import { z } from 'zod';

const envSchema = z.object({
  DATABASE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(32, 'must be at least 32 characters'),
  JWT_EXPIRES_IN_SECONDS: z.coerce.number().int().positive().default(3600),
  PORT: z.coerce.number().int().min(0).max(65535).default(3000),
});

export interface Config {
  databaseUrl: string;
  jwtSecret: string;
  jwtExpiresInSeconds: number;
  port: number;
}

/** Loads .env into process.env. Variables that are already set win. */
export function loadEnvFile(): void {
  dotenv.config({ quiet: true });
}

export function parseConfig(env: NodeJS.ProcessEnv): Config {
  const result = envSchema.safeParse(env);
  if (!result.success) {
    const problems = result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`);
    throw new Error(`Invalid configuration - ${problems.join('; ')}`);
  }
  return {
    databaseUrl: result.data.DATABASE_URL,
    jwtSecret: result.data.JWT_SECRET,
    jwtExpiresInSeconds: result.data.JWT_EXPIRES_IN_SECONDS,
    port: result.data.PORT,
  };
}

/** For scripts and tests that need the database but not the rest of the config. */
export function requireDatabaseUrl(env: NodeJS.ProcessEnv): string {
  if (!env.DATABASE_URL) {
    throw new Error('DATABASE_URL is not set (define it in .env or the environment)');
  }
  return env.DATABASE_URL;
}
