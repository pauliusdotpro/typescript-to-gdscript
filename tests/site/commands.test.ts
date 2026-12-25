import { expect, it } from 'bun:test';
import { readFileSync } from 'fs';
import { join } from 'path';

const ROOT = join(import.meta.dirname, '../..');
const FILES = [
  'README.md',
  'SYNTAX.md',
  'editors/vscode/README.md',
  'editors/vscode/src/**/*.ts',
  'site/src/content/docs/**/*.{md,mdx}',
  'src/**/*.ts',
];

// Nobody owns the package `tstogd`. Without `--no`, `npx tstogd` in a project
// that lacks ours would install and run whatever is published under that name.
it('no command we show can fetch a package called tstogd', () => {
  const names = FILES.flatMap((pattern) => [
    ...new Bun.Glob(pattern).scanSync({ cwd: ROOT }),
  ]);
  const commands = names.flatMap((name) =>
    [
      ...readFileSync(join(ROOT, name), 'utf-8').matchAll(
        /\b(?:npx|bunx|dlx|npm exec)\b[^\n`]*?\btstogd\b[^\n`]*/g,
      ),
    ].map(([command]) => command),
  );
  expect(commands.length).toBeGreaterThan(10);
  expect(
    commands.filter((command) => !/--no(-install)?\b/.test(command)),
  ).toEqual([]);
  // `npx` takes these for itself unless a `--` comes first.
  expect(commands.filter((command) => /--no tstogd --/.test(command))).toEqual(
    [],
  );
});
