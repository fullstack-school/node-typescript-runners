import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const databaseSchema = z.object({
  DATABASE_URL: z.string().min(1),
});

const configSchema = databaseSchema.extend({
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  JWT_SECRET: z.string().min(32, 'must be at least 32 characters'),
  JWT_EXPIRES_IN_SECONDS: z.coerce.number().int().min(1).default(3600),
});

export interface Config {
  databaseUrl: string;
  port: number;
  jwtSecret: string;
  jwtExpiresInSeconds: number;
}

/** Loads the project's .env file if there is one. Variables already set win. */
export function loadEnvFile(): void {
  try {
    process.loadEnvFile(fileURLToPath(new URL('../.env', import.meta.url)));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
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
    databaseUrl: parsed.DATABASE_URL,
    port: parsed.PORT,
    jwtSecret: parsed.JWT_SECRET,
    jwtExpiresInSeconds: parsed.JWT_EXPIRES_IN_SECONDS,
  };
}

/** For scripts that need the database but not the web server's settings. */
export function readDatabaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  return parseEnv(databaseSchema, env).DATABASE_URL;
}
