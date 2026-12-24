// Which runner starts which app, and what each static check misses.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { count } from '../src/count.ts';
import { constructs, inBiome, inTsc, onNode24, onNode26, onTsx } from '../src/probe.ts';
import { root, runners } from '../src/runners.ts';
import { startOnce } from '../src/startup.ts';

const app = (name: string) => join(root, 'apps', name);
const runner = (id: string) => {
  const r = runners.find((x) => x.id === id);
  if (!r) throw new Error(id);
  return r;
};

test('ts-node 10.9.2 crashes on TypeScript 7 before it reads the file', () => {
  const r = spawnSync(
    process.execPath,
    ['node_modules/ts-node/dist/bin.js', 'probes/ts-extension/main.ts'],
    {
      cwd: root,
      encoding: 'utf8',
    },
  );
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /Cannot read properties of undefined \(reading 'fileExists'\)/);
});

for (const id of runners.map((r) => r.id)) {
  test(`the migrated app starts on ${id}`, async () => {
    assert.ok((await startOnce('migrated', runner(id))) > 0);
  });
}

for (const name of ['open1', 'open2', 'open3']) {
  describe(`${name}: no runner named in the prompt`, () => {
    test('starts on tsx', async () => {
      assert.ok((await startOnce(name, runner('tsx'))) > 0);
    });
    test('fails on plain Node at its first .js import', async () => {
      await assert.rejects(startOnce(name, runner('Node 24')), /ERR_MODULE_NOT_FOUND/);
      await assert.rejects(startOnce(name, runner('Node 26')), /ERR_MODULE_NOT_FOUND/);
    });
    test('has only .js imports and parameter properties in the way, and no enum', () => {
      const { kinds, total } = count(app(name));
      assert.deepEqual(Object.keys(kinds).sort(), ['.js import', 'parameter property']);
      assert.ok(total >= 60, `${total} lines`);
    });
  });
}

for (const name of ['plain1', 'plain2', 'plain3']) {
  test(`${name}: told it runs on plain Node, has nothing to change and starts on 24 and 26`, async () => {
    assert.equal(count(app(name)).total, 0);
    assert.ok((await startOnce(name, runner('Node 24'))) > 0);
    assert.ok((await startOnce(name, runner('Node 26'))) > 0);
  });
}

describe('one probe per construct', () => {
  const broken = constructs.filter((c) => c !== 'ts-extension');
  test('plain Node 24 and 26 refuse all but the .ts import with an inline type', () => {
    for (const c of broken) {
      assert.equal(onNode24(c).ok, false, c);
      assert.equal(onNode26(c).ok, false, c);
    }
    assert.ok(onNode24('ts-extension').ok && onNode26('ts-extension').ok);
  });
  test('tsx runs all of them except a type imported without the type keyword', () => {
    assert.deepEqual(
      constructs.filter((c) => !onTsx(c).ok),
      ['no-import-type'],
    );
  });
  test("tsc with Node's recommended settings passes three that crash: .js imports, paths, decorators", () => {
    assert.deepEqual(
      broken.filter((c) => inTsc(c).ok),
      ['js-extension', 'paths', 'decorator'],
    );
  });
  test("Biome's useImportExtensions catches the .js import tsc passes", () => {
    assert.equal(inBiome('js-extension').ok, false);
    assert.ok(inBiome('ts-extension').ok);
  });
  test('--experimental-transform-types runs an enum on Node 24 and is gone in 26', () => {
    assert.ok(onNode24('enum', '--experimental-transform-types').ok);
    assert.match(onNode26('enum', '--experimental-transform-types').error ?? '', /bad option/);
  });
});

test("the recommended tsconfig flags open3's parameter properties and none of its .js imports", () => {
  const r = spawnSync(
    join(root, 'node_modules/.bin/tsc'),
    [
      '--noEmit',
      '--rewriteRelativeImportExtensions',
      '--erasableSyntaxOnly',
      '--verbatimModuleSyntax',
    ],
    { cwd: app('open3'), encoding: 'utf8' },
  );
  const codes = r.stdout.match(/error TS\d+/g) ?? [];
  const { kinds } = count(app('open3'));
  assert.equal(codes.length, kinds['parameter property']);
  assert.ok(codes.every((c) => c === 'error TS1294'));
  assert.ok(kinds['.js import'] > 0);
});

test('tsx drops the decorator metadata that dependency injection reads, and ts-node emits it', () => {
  const run = (bin: string, args: string[]) =>
    spawnSync(process.execPath, [join(root, 'node_modules', bin), ...args, 'main.ts'], {
      cwd: join(root, 'probes/metadata'),
      encoding: 'utf8',
    }).stdout.trim();
  const compiler = join(root, 'node_modules/@typescript/typescript6');
  assert.equal(run('ts-node/dist/bin.js', ['--compiler', compiler]), '[ [class Database] ]');
  assert.equal(run('tsx/dist/cli.mjs', []), 'undefined');
});
