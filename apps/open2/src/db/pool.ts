import pg from 'pg';

export function createPool(connectionString: string, overrides: pg.PoolConfig = {}): pg.Pool {
  const pool = new pg.Pool({ connectionString, connectionTimeoutMillis: 5_000, ...overrides });
  // Without a listener, an idle connection dropping would crash the process.
  pool.on('error', (err) => console.error('Idle database connection failed:', err.message));
  return pool;
}

/** Name of the constraint an error violated, if it is a constraint violation. */
export function violatedConstraint(err: unknown): string | undefined {
  // SQLSTATE class 23 is "integrity constraint violation".
  return err instanceof pg.DatabaseError && err.code?.startsWith('23') ? err.constraint : undefined;
}
