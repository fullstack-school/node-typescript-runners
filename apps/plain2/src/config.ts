import { existsSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';

const ENV_FILE = path.join(import.meta.dirname, '..', '.env');

const databaseSchema = z.object({
  DATABASE_URL: z.string().min(1),
});

const configSchema = databaseSchema.extend({
  JWT_SECRET: z.string().min(32),
  JWT_TTL_SECONDS: z.coerce.number().int().positive().default(3600),
  PORT: z.coerce.number().int().min(0).max(65535).default(3000),
});

export interface Config {
  databaseUrl: string;
  jwtSecret: string;
  jwtTtlSeconds: number;
  port: number;
}

/** Loads .env from the project root. Variables that are already set win. */
export function loadEnvFile(): void {
  if (existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);
}

function parseEnv<T extends z.ZodType>(schema: T, env: NodeJS.ProcessEnv): z.output<T> {
  const result = schema.safeParse(env);
  if (!result.success) {
    throw new Error(`Invalid configuration:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}

export function readConfig(env: NodeJS.ProcessEnv): Config {
  const parsed = parseEnv(configSchema, env);
  return {
    databaseUrl: parsed.DATABASE_URL,
    jwtSecret: parsed.JWT_SECRET,
    jwtTtlSeconds: parsed.JWT_TTL_SECONDS,
    port: parsed.PORT,
  };
}

/** For scripts that need the database but none of the server settings. */
export function readDatabaseUrl(env: NodeJS.ProcessEnv): string {
  return parseEnv(databaseSchema, env).DATABASE_URL;
}
