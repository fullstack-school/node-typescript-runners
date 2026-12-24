import { createServer } from 'node:http';
import { createApp } from './app.ts';
import { loadEnvFile, readConfig } from './config.ts';
import { createPool } from './db/pool.ts';

loadEnvFile();
const config = readConfig();
const pool = createPool(config.databaseUrl);
const server = createServer(createApp(pool, config));

server.listen(config.port, () => console.log(`Listening on port ${config.port}`));

function shutdown(): void {
  // Stop accepting connections, let in-flight requests finish, then disconnect.
  server.close(() => void pool.end());
}
process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);
