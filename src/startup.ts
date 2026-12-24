// Time from spawning the process to the server printing "Listening", with no request sent.
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { freePort } from './postgres.ts';
import { type Runner, root } from './runners.ts';

export const serverEnv = {
  DATABASE_URL: 'postgres://postgres:postgres@localhost:5432/unused', // the pool connects on first query
  JWT_SECRET: 'x'.repeat(40),
};

export async function startOnce(
  app: string,
  runner: Runner,
  entry = 'src/server.ts',
): Promise<number> {
  const PORT = String(await freePort()); // two of the apps refuse PORT=0
  return new Promise((resolve, reject) => {
    const t0 = performance.now();
    const child = spawn(runner.node, [...runner.flags, entry], {
      cwd: join(root, 'apps', app),
      env: { ...process.env, ...serverEnv, PORT, ...runner.env },
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: true, // its own process group, so tsx's child is stopped with it
    });
    let ms = 0;
    let err = '';
    child.stderr.on('data', (d) => {
      err += d;
    });
    child.stdout.on('data', (d) => {
      if (ms || !String(d).includes('Listening')) return;
      ms = performance.now() - t0;
      process.kill(-(child.pid as number), 'SIGKILL');
    });
    child.on('close', () => (ms ? resolve(ms) : reject(new Error(err.slice(0, 2000)))));
  });
}
