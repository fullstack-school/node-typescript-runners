import pg from 'pg';

// By default pg turns DATE into a Date at local midnight, which can shift the
// day once serialised as UTC. Keep it as the YYYY-MM-DD string instead.
pg.types.setTypeParser(pg.types.builtins.DATE, (value) => value);

export function createPool(connectionString: string): pg.Pool {
  const pool = new pg.Pool({ connectionString, connectionTimeoutMillis: 5000 });
  // Without a listener, a dropped idle connection would crash the process.
  pool.on('error', (err) => console.error('Idle database connection failed:', err.message));
  return pool;
}

/** Name of the constraint a query violated, if that is why it failed. */
export function violatedConstraint(err: unknown): string | undefined {
  return err instanceof pg.DatabaseError ? err.constraint : undefined;
}
