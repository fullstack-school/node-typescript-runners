import { createApp } from './app.js';
import { loadConfig, loadEnvFile } from './config.js';
import { createPool } from './db/pool.js';

loadEnvFile();
const config = loadConfig();
const pool = createPool(config.databaseUrl);

const server = createApp(pool, config).listen(config.port, (err) => {
  if (err) throw err;
  console.log(`Listening on port ${config.port}`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    server.close(() => void pool.end());
  });
}
