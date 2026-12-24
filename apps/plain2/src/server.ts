import type { AddressInfo } from 'node:net';
import { createApp } from './app.ts';
import { loadEnvFile, readConfig } from './config.ts';
import { createPool } from './db/pool.ts';

loadEnvFile();
const config = readConfig(process.env);
const pool = createPool(config.databaseUrl);

const server = createApp(pool, config).listen(config.port, (err) => {
  if (err) throw err;
  console.log(`Listening on port ${(server.address() as AddressInfo).port}`);
});

function shutDown(): void {
  // Stops accepting connections and lets in-flight requests finish first.
  server.close(() => void pool.end());
}
process.once('SIGINT', shutDown);
process.once('SIGTERM', shutDown);
