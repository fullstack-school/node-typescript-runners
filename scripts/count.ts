import { join } from 'node:path';
import { count } from '../src/count.ts';
import { root } from '../src/runners.ts';

const kinds = ['.js import', 'parameter property', 'enum'];
console.log(
  `${'app'.padEnd(10)}${['lines', ...kinds, 'total'].map((k) => k.padStart(20)).join('')}`,
);
for (const app of ['open1', 'open2', 'open3', 'plain1', 'plain2', 'plain3', 'migrated']) {
  const c = count(join(root, 'apps', app));
  const cells = [c.lines, ...kinds.map((k) => c.kinds[k] ?? 0), c.total];
  console.log(`${app.padEnd(10)}${cells.map((v) => String(v).padStart(20)).join('')}`);
}
