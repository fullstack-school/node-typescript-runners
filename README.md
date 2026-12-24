# node-typescript-runners

[![ci](https://github.com/fullstack-school/node-typescript-runners/actions/workflows/ci.yml/badge.svg)](https://github.com/fullstack-school/node-typescript-runners/actions/workflows/ci.yml) [![Node 24.7+](https://img.shields.io/badge/node-24.7%2B-2f6f4f)](https://nodejs.org) [![measure](https://github.com/fullstack-school/node-typescript-runners/actions/workflows/measure.yml/badge.svg)](https://github.com/fullstack-school/node-typescript-runners/actions/workflows/measure.yml) [![Open in Codespaces](https://img.shields.io/badge/open_in-Codespaces-24292f?logo=github&logoColor=white)](https://codespaces.new/fullstack-school/node-typescript-runners)

Starts one Express and Postgres API with ts-node, tsx and plain Node, and counts every line that plain Node refuses in six versions Claude Code wrote.

<!-- run -->
```console
$ npm run -s count
app                      lines          .js import  parameter property                enum               total
open1                     1419                  50                  10                   0                  60
open2                     1521                  51                   9                   0                  60
open3                     1508                  53                  11                   0                  64
plain1                    1527                   0                   0                   0                   0
plain2                    1557                   0                   0                   0                   0
plain3                    1704                   0                   0                   0                   0
migrated                  1539                   0                   0                   0                   0
```

## What it shows

The article is [tsx vs ts-node: only one still runs on TypeScript 7](https://fullstack.school/tsx-vs-ts-node/).

- ts-node 10.9.2 crashes on TypeScript 7, because it calls a compiler API that version no longer has. It runs here
  only because `src/runners.ts` points it at `@typescript/typescript6`.
- With no runner named in the prompt, all three agents installed tsx and wrote 60 to 64 lines plain Node refuses:
  `.js` import paths and parameter properties. Told the project runs on plain Node, all three wrote none.
- `tsc` with the settings Node recommends passes `.js` imports, `paths` aliases and decorators. All three crash on
  Node 24 and 26. Biome's `useImportExtensions` catches the first and fixes it.

## Run it

```bash
git clone https://github.com/fullstack-school/node-typescript-runners.git && cd node-typescript-runners
npm install        # also installs each app from its own lockfile, and Node 26 into .tools/
npm test           # every finding above as a test, on a throwaway embedded Postgres
npm run probes     # one file per construct: Node 24, Node 26, tsx, tsc, Biome
npm run startup    # median time to "Listening" on each runner; writes results/startup.json
npm run suites     # the plain apps' own tests on each runner; writes results/suites.json
```

Set `DATABASE_URL` to use your own Postgres for the suites instead of the embedded one.

## Use it in your project

Copy these into a project that runs on plain Node. `tsc` reports enums, parameter properties, namespaces and missing
`import type`:

```json
{
  "compilerOptions": {
    "target": "esnext",
    "module": "nodenext",
    "noEmit": true,
    "rewriteRelativeImportExtensions": true,
    "erasableSyntaxOnly": true,
    "verbatimModuleSyntax": true
  }
}
```

Biome reports `.js` and extensionless import paths, and `npx biome lint --write` rewrites them to `.ts`:

```json
{ "linter": { "rules": { "correctness": { "useImportExtensions": "error" } } } }
```

Neither one reports a `paths` alias or a decorator, so run your tests with `node --test` too.

## How it works

| File | What it does |
|---|---|
| `apps/open1` to `open3`, `plain1` to `plain3` | Six APIs as Claude Code wrote them, from the prompts in `apps/PROMPT.md` |
| `apps/migrated` | `open3` moved to plain Node |
| `probes/` | One small file per TypeScript construct |
| `src/runners.ts` | The command and settings for each runner |
| `src/count.ts` | Finds the refused lines in the syntax tree |
| `src/startup.ts`, `src/suite.ts` | Time one start, and one run of an app's tests |
| `.github/workflows/measure.yml` | Both timings on `ubuntu-24.04`, the numbers the article quotes |

## What the tests prove

- ts-node crashes on TypeScript 7 before it reads the file.
- The migrated app starts on every runner, and the three `open` apps start on tsx and fail on Node 24 and 26.
- The `open` apps hold only `.js` imports and parameter properties, and the `plain` apps hold neither.
- Each probe fails on plain Node, and tsx runs all but one.
- `tsc` misses three of the probes, and Biome catches one of those.
- tsx drops the decorator metadata that dependency injection reads, and ts-node emits it.
- The `plain` apps' own suites pass on ts-node, tsx, Node 24 and Node 26.

## Limits

- Six builds from one prompt and one model. Another prompt will give another count.
- Start times are for one small API; most of each is loading Express, pg and zod.
- ts-node with type checking is timed on starts only. Under `node --test` it reported type errors in files that pass
  `tsc` and that it runs one at a time, and the cause isn't pinned down here.
- `migrated` keeps its Vitest suite, which has its own TypeScript transform.

MIT licence. Questions and corrections: [open an issue](https://github.com/fullstack-school/node-typescript-runners/issues).
