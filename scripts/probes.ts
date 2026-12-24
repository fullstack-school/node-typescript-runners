import { constructs, inBiome, inTsc, onNode24, onNode26, onTsx } from '../src/probe.ts';

const cell = (r: { ok: boolean; error: string | null }) =>
  (r.ok ? 'ok' : (r.error ?? 'error')).slice(0, 34).padEnd(36);
console.log(
  [
    'probe'.padEnd(16),
    ...['node 24', 'node 26', 'tsx', 'tsc', 'biome'].map((h) => h.padEnd(36)),
  ].join(''),
);
for (const p of constructs) {
  console.log(
    p.padEnd(16) + [onNode24(p), onNode26(p), onTsx(p), inTsc(p), inBiome(p)].map(cell).join(''),
  );
}
