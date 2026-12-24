import type { AddressInfo } from 'node:net';
import { createApp } from './app.ts';
import { loadEnvFile, readServerConfig } from './config.ts';
import { createPool } from './db/pool.ts';

loadEnvFile();
const config = readServerConfig(process.env);
const pool = createPool(config.databaseUrl);
const app = createApp({ pool, jwt: { secret: config.jwtSecret, ttlSeconds: config.jwtTtlSeconds } });

const server = app.listen(config.port, (error) => {
  if (error) throw error;
  console.log(`Listening on port ${(server.address() as AddressInfo).port}`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  // Finish in-flight requests, then let the process exit. A second signal kills it immediately.
  process.once(signal, () => server.close(() => void pool.end()));
}
