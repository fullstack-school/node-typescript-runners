import { join } from 'node:path';
import { count } from '../src/count.ts';
import { root } from '../src/runners.ts';

const row = (cells: (string | number)[]) =>
  console.log(cells.map((c, i) => (i ? String(c).padStart(11) : String(c).padEnd(8))).join(''));

row(['app', 'lines', '.js import', 'param prop', 'enum', 'total']);
for (const app of ['open1', 'open2', 'open3', 'plain1', 'plain2', 'plain3', 'migrated']) {
  const { lines, kinds, total } = count(join(root, 'apps', app));
  const n = (kind: string) => kinds[kind] ?? 0;
  row([app, lines, n('.js import'), n('parameter property'), n('enum'), total]);
}
