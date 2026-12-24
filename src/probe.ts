// Runs each file under probes/ on every runner, and through the two static checks.
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { node26, root } from './runners.ts';

export const constructs = [
  'enum',
  'const-enum',
  'param-property',
  'namespace',
  'angle-cast',
  'extensionless',
  'no-import-type',
  'js-extension',
  'paths',
  'decorator',
  'ts-extension',
];

const bin = (name: string) => join(root, 'node_modules/.bin', name);

function run(cmd: string, args: string[], cwd = root) {
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8' });
  const out = `${r.stdout}${r.stderr}`;
  const error =
    out.match(/ERR_[A-Z_]+|error TS\d+|lint\/\w+\/\w+|SyntaxError: .*|bad option/)?.[0] ?? null;
  return { ok: r.status === 0, error };
}

export const onNode24 = (probe: string, ...flags: string[]) =>
  run(process.execPath, [...flags, `probes/${probe}/main.ts`]);
export const onNode26 = (probe: string, ...flags: string[]) =>
  run(node26, [...flags, `probes/${probe}/main.ts`]);
export const onTsx = (probe: string) =>
  run(bin('tsx'), ['--tsconfig', `probes/${probe}/tsconfig.json`, `probes/${probe}/main.ts`]);
export const inTsc = (probe: string) => run(bin('tsc'), ['-p', `probes/${probe}`]);
// probes/biome.json turns on one rule, correctness/useImportExtensions.
export const inBiome = (probe: string) => run(bin('biome'), ['lint', probe], join(root, 'probes'));
