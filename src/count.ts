// Counts the lines of a project that plain Node refuses to run, by kind, from the syntax tree.
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const ts: typeof import('@typescript/typescript6') = createRequire(import.meta.url)(
  '@typescript/typescript6',
);

export type Counts = { files: number; lines: number; kinds: Record<string, number>; total: number };

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (e.isDirectory())
      return ['node_modules', 'dist'].includes(e.name) ? [] : sources(join(dir, e.name));
    return e.name.endsWith('.ts') && !e.name.endsWith('.d.ts') ? [join(dir, e.name)] : [];
  });
}

export function count(dir: string): Counts {
  const kinds: Record<string, number> = {};
  const add = (kind: string) => {
    kinds[kind] = (kinds[kind] ?? 0) + 1;
  };
  const files = sources(dir);
  let lines = 0;
  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    lines += text.trimEnd().split('\n').length;
    const visit = (node: import('@typescript/typescript6').Node) => {
      // #region kinds
      if (ts.isEnumDeclaration(node)) add('enum');
      if (ts.isParameter(node) && ts.isParameterPropertyDeclaration(node, node.parent))
        add('parameter property');
      if (ts.isModuleDeclaration(node)) add('namespace');
      if (ts.isDecorator(node)) add('decorator');
      if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
        // `import type` lines are erased with their path, so a wrong extension there does no harm.
        const erased = ts.isImportDeclaration(node)
          ? node.importClause?.isTypeOnly
          : node.isTypeOnly;
        const path =
          node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)
            ? node.moduleSpecifier.text
            : '';
        if (!erased && path.startsWith('.') && path.endsWith('.js')) add('.js import');
        else if (!erased && path.startsWith('.') && !/\.(ts|json)$/.test(path))
          add('import with no extension');
      }
      // #endregion
      ts.forEachChild(node, visit);
    };
    visit(ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true));
  }
  const total = Object.values(kinds).reduce((a, b) => a + b, 0);
  return { files: files.length, lines, kinds, total };
}
