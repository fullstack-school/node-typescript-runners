// The ways to run a .ts file, each as a command that takes node flags and a file.
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const root = join(import.meta.dirname, '..');
export const node26 = join(root, '.tools/node_modules/node/bin/node');
const modules = join(root, 'node_modules');

export type Runner = { id: string; node: string; flags: string[]; env: Record<string, string> };

const tsNodeLoader = pathToFileURL(join(modules, 'ts-node/esm.mjs')).href;

// #region tsnode
// ts-node needs the TypeScript 6 API, so point it at @typescript/typescript6 instead of the app's own 7.
const tsNodeEnv = {
  TS_NODE_COMPILER: join(modules, '@typescript/typescript6'),
  TS_NODE_COMPILER_OPTIONS: '{"rootDir":".","noEmit":false}',
};
// #endregion

const tsNode = (id: string, env: Record<string, string>): Runner => ({
  id,
  node: process.execPath,
  // An ES module project only works through the loader: the ts-node command fails on './app.js' imports.
  flags: ['--no-warnings', '--loader', tsNodeLoader],
  env: { ...tsNodeEnv, ...env },
});

export const runners: Runner[] = [
  tsNode('ts-node', {}),
  tsNode('ts-node, transpileOnly', { TS_NODE_TRANSPILE_ONLY: 'true' }),
  // What people type: the tsx command, which starts your file in a second Node process.
  { id: 'tsx', node: process.execPath, flags: [join(modules, 'tsx/dist/cli.mjs')], env: {} },
  {
    id: 'node --import tsx',
    node: process.execPath,
    flags: ['--import', pathToFileURL(join(modules, 'tsx/dist/loader.mjs')).href],
    env: {},
  },
  { id: 'Node 24', node: process.execPath, flags: [], env: {} },
  { id: 'Node 26', node: node26, flags: [], env: {} },
];

// The runners that can sit in front of node --test. Checked ts-node is left out: see Limits in the README.
export const testRunners = runners.filter((r) => r.id !== 'ts-node' && r.id !== 'tsx');

export const median = (values: number[]) => values.toSorted((a, b) => a - b)[values.length >> 1];
