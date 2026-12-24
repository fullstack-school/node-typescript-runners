// Each app keeps the package.json and lockfile its agent wrote; install each one as it is.
// Node 26 goes to .tools/ so the same code can run on both release lines.
import { execFile } from 'node:child_process';
import { mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const root = join(import.meta.dirname, '..');
const apps = readdirSync(join(root, 'apps'), { withFileTypes: true }).filter((e) =>
  e.isDirectory(),
);
mkdirSync(join(root, '.tools'), { recursive: true });

await Promise.all([
  run(
    'npm',
    ['install', '--no-save', '--no-audit', '--no-fund', '--prefix', '.tools', 'node@26.15.1'],
    { cwd: root },
  ),
  ...apps.map((app) =>
    run('npm', ['ci', '--no-audit', '--no-fund'], { cwd: join(root, 'apps', app.name) }),
  ),
]);
console.log(`installed ${apps.length} apps and Node 26`);
