import { createApp } from './app.js';
import { loadEnvFile, readConfig, type Config } from './config.js';
import { createPool } from './db/pool.js';

function loadConfigOrExit(): Config {
  try {
    loadEnvFile();
    return readConfig();
  } catch (err) {
    console.error((err as Error).message);
    process.exit(1);
  }
}

const config = loadConfigOrExit();
const pool = createPool(config.databaseUrl);

const server = createApp(pool, config).listen(config.port, (err?: Error) => {
  if (err) {
    console.error(`Could not listen on port ${config.port}: ${err.message}`);
    process.exit(1);
  }
  console.log(`Listening on port ${config.port}`);
});

// Finish in-flight requests, then close the database pool so the process exits.
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    server.close(() => void pool.end());
  });
}
