import pg from 'pg';

export function createPool(databaseUrl: string, options?: string): pg.Pool {
  const pool = new pg.Pool({ connectionString: databaseUrl, connectionTimeoutMillis: 5000, options });
  // Without a listener, an idle connection dropping would crash the process.
  pool.on('error', (error) => console.error('Idle database connection failed:', error.message));
  return pool;
}

/** True when `error` is Postgres rejecting a write because of the named constraint. */
export function violatesConstraint(error: unknown, constraint: string): boolean {
  return error instanceof pg.DatabaseError && error.constraint === constraint;
}
