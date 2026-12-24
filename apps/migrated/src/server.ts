import { createApp } from './app.ts';
import { loadEnvFile, parseConfig } from './config/config.ts';
import { createPool } from './db/pool.ts';

loadEnvFile();
const config = parseConfig(process.env);
const pool = createPool(config.databaseUrl);
const app = createApp({ pool, ...config });

const server = app.listen(config.port, (err) => {
  if (err) throw err;
  console.log(`Listening on port ${config.port}`);
});

function shutDown(): void {
  server.close(() => void pool.end());
}
process.once('SIGINT', shutDown);
process.once('SIGTERM', shutDown);
