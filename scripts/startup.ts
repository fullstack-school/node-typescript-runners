// npm run startup [-- rounds]: the median start of two apps on every runner, one start at a time.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { median, type Runner, root, runners } from '../src/runners.ts';
import { startOnce } from '../src/startup.ts';

const rounds = Number(process.argv[2] ?? 15);
execFileSync('npm', ['run', '-s', 'build'], { cwd: join(root, 'apps/migrated') });
const compiled: Runner = { id: 'compiled JS, Node 24', node: process.execPath, flags: [], env: {} };

const results = [];
for (const app of ['migrated', 'plain1']) {
  const ways = app === 'migrated' ? [...runners, compiled] : runners;
  const times = ways.map(() => [] as number[]);
  // One unrecorded pass first, so every file is in the page cache; then rotate who goes first.
  for (let round = -1; round < rounds; round++) {
    for (let i = 0; i < ways.length; i++) {
      const w = (i + round + ways.length) % ways.length;
      const ms = await startOnce(app, ways[w], ways[w] === compiled ? 'dist/server.js' : undefined);
      if (round >= 0) times[w].push(ms);
    }
  }
  for (const [w, way] of ways.entries()) {
    const [ms, min, max] = [median(times[w]), Math.min(...times[w]), Math.max(...times[w])].map(
      Math.round,
    );
    results.push({ app, runner: way.id, ms, min, max });
    console.log(`${app.padEnd(10)}${way.id.padEnd(24)}${ms} ms  (${min} to ${max})`);
  }
}
writeFileSync(
  join(root, 'results/startup.json'),
  `${JSON.stringify({ rounds, results }, null, 2)}\n`,
);
