// npm run suites [-- rounds]: the three plain apps' own test suites on every runner.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startPostgres } from '../src/postgres.ts';
import { median, root, testRunners as runners } from '../src/runners.ts';
import { runSuite } from '../src/suite.ts';

const rounds = Number(process.argv[2] ?? 3);
const postgres = await startPostgres();
const results = [];
try {
  for (const app of ['plain1', 'plain2', 'plain3']) {
    await postgres.createDatabase(app);
    const runs = runners.map(() => [] as Awaited<ReturnType<typeof runSuite>>[]);
    for (let round = 0; round < rounds; round++) {
      for (let i = 0; i < runners.length; i++) {
        const w = (i + round) % runners.length;
        runs[w].push(await runSuite(app, runners[w], postgres.url(app)));
      }
    }
    for (const [w, runner] of runners.entries()) {
      const { tests } = runs[w][0];
      const pass = Math.min(...runs[w].map((r) => r.pass));
      const seconds = median(runs[w].map((r) => r.seconds));
      results.push({
        app,
        runner: runner.id,
        tests,
        pass,
        seconds,
        all: runs[w].map((r) => r.seconds),
      });
      console.log(`${app}  ${runner.id.padEnd(24)}${pass} of ${tests}  ${seconds} s`);
      if (pass < tests || !tests) console.log(runs[w][0].out.slice(-1500));
    }
  }
} finally {
  await postgres.stop();
}
writeFileSync(
  join(root, 'results/suites.json'),
  `${JSON.stringify({ rounds, results }, null, 2)}\n`,
);
