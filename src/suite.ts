// One of the plain apps' own node:test suites, on one runner.
import { execFile } from 'node:child_process';
import { globSync } from 'node:fs';
import { join } from 'node:path';
import { type Runner, root } from './runners.ts';

export async function runSuite(app: string, runner: Runner, databaseUrl: string) {
  const cwd = join(root, 'apps', app);
  const files = globSync('test{,s}/**/*.test.ts', { cwd }).sort();
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    ...runner.env,
    DATABASE_URL: databaseUrl,
    JWT_SECRET: 'x'.repeat(40),
  };
  delete env.NODE_TEST_CONTEXT; // set when this runs inside node --test; the child would report to us
  const t0 = performance.now();
  const args = [...runner.flags, '--test', '--test-reporter=spec', ...files];
  const out = await new Promise<string>((resolve) => {
    execFile(runner.node, args, { cwd, env, maxBuffer: 1e8 }, (_error, stdout, stderr) =>
      resolve(stdout + stderr),
    );
  });
  const seconds = Math.round((performance.now() - t0) / 100) / 10;
  const n = (key: string) => Number(out.match(new RegExp(`^ℹ ${key} (\\d+)`, 'm'))?.[1] ?? 0);
  return {
    app,
    runner: runner.id,
    tests: n('tests'),
    pass: n('pass'),
    seconds,
    out,
  };
}
