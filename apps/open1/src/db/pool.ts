import pg from 'pg';

export function createPool(connectionString: string, options: pg.PoolConfig = {}): pg.Pool {
  const pool = new pg.Pool({ connectionString, connectionTimeoutMillis: 5000, ...options });
  // Without a listener, a dropped idle connection would crash the process.
  pool.on('error', (err) => console.error('Idle database connection failed', err));
  return pool;
}

/** Name of the constraint a query violated, if that is why it failed. */
export function violatedConstraint(err: unknown): string | undefined {
  return err instanceof pg.DatabaseError && err.code?.startsWith('23') ? err.constraint : undefined;
}
