import pg from 'pg';

export interface PoolOptions {
  /** Resolve unqualified table names in this schema instead of the default. */
  schema?: string;
}

export function createPool(databaseUrl: string, { schema }: PoolOptions = {}): pg.Pool {
  const pool = new pg.Pool({
    connectionString: databaseUrl,
    connectionTimeoutMillis: 5_000,
    ...(schema ? { options: `-c search_path=${schema}` } : {}),
  });
  // Without a listener, a dropped idle connection would crash the process.
  pool.on('error', (err) => console.error('Idle database connection failed:', err.message));
  return pool;
}

/** True if `err` is a Postgres violation of the named constraint. */
export function violatesConstraint(err: unknown, constraint: string): boolean {
  return err instanceof pg.DatabaseError && err.constraint === constraint;
}
