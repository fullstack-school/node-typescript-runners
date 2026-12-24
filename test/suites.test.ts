// The plain apps' own suites pass on Node 24, Node 26 and tsx, against a real Postgres.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { type Postgres, startPostgres } from '../src/postgres.ts';
import { testRunners } from '../src/runners.ts';
import { runSuite } from '../src/suite.ts';

const apps = ['plain1', 'plain2', 'plain3'];
let pg: Postgres;
before(async () => {
  pg = await startPostgres();
  for (const app of apps) await pg.createDatabase(app);
});
after(() => pg.stop());

// The apps run side by side, each on its own database; one app's runners take turns.
describe('the plain apps', { concurrency: true }, () => {
  for (const app of apps) {
    describe(app, () => {
      for (const runner of testRunners) {
        test(`every test passes on ${runner.id}`, async () => {
          const r = await runSuite(app, runner, pg.url(app));
          assert.ok(r.tests > 80, `${r.tests} tests`);
          assert.equal(r.pass, r.tests, r.out.slice(-1500));
        });
      }
    });
  }
});
