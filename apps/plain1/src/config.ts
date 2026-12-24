import { join } from 'node:path';
import { z } from 'zod';

const integer = (min: number, max: number) =>
  z.string().regex(/^\d+$/, 'must be a whole number').transform(Number).pipe(z.number().min(min).max(max));

const databaseSchema = z.object({
  DATABASE_URL: z.string().min(1),
});

const serverSchema = databaseSchema.extend({
  PORT: integer(0, 65535).default(3000),
  JWT_SECRET: z.string().min(32, 'must be at least 32 characters'),
  JWT_TTL_SECONDS: integer(1, 60 * 60 * 24 * 365).default(3600),
});

/** Loads the project's .env file if there is one. Variables that are already set win. */
export function loadEnvFile(): void {
  try {
    process.loadEnvFile(join(import.meta.dirname, '../.env'));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
}

function parseEnv<T>(schema: z.ZodType<T>, env: NodeJS.ProcessEnv): T {
  const result = schema.safeParse(env);
  if (!result.success) {
    throw new Error(`Invalid configuration:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}

export function readDatabaseUrl(env: NodeJS.ProcessEnv): string {
  return parseEnv(databaseSchema, env).DATABASE_URL;
}

export function readServerConfig(env: NodeJS.ProcessEnv) {
  const values = parseEnv(serverSchema, env);
  return {
    databaseUrl: values.DATABASE_URL,
    port: values.PORT,
    jwtSecret: values.JWT_SECRET,
    jwtTtlSeconds: values.JWT_TTL_SECONDS,
  };
}
