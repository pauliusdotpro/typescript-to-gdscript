import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { findInstallation, globFor } from '../src/installation.ts';

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'tstogd-vscode-'));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

function install(dir: string, version: string, files: string[]): string {
  const at = join(root, dir, 'node_modules', 'typescript-to-gdscript');
  for (const file of ['package.json', ...files]) {
    mkdirSync(dirname(join(at, file)), { recursive: true });
    writeFileSync(join(at, file), '');
  }
  const manifest = { name: 'typescript-to-gdscript', version };
  writeFileSync(join(at, 'package.json'), JSON.stringify(manifest));
  return at;
}
const SERVER = ['dist/cli/index.js', 'dist/cli/lsp.js'];

describe('findInstallation', () => {
  it('takes the nearest one, up to the root of a monorepo', () => {
    const shared = install('.', '1.0.0', SERVER);
    const own = install('games/b', '2.0.0', SERVER);
    mkdirSync(join(root, 'games/a'), { recursive: true });
    expect(findInstallation(join(root, 'games/a'))?.packageDir).toBe(shared);
    expect(findInstallation(join(root, 'games/b'))).toEqual({
      packageDir: own,
      version: '2.0.0',
      cli: join(own, 'dist/cli/index.js'),
    });
  });

  it('tells a version that has no language server', () => {
    install('.', '0.2.1', SERVER.slice(0, 1));
    const found = findInstallation(root);
    expect(found?.version).toBe('0.2.1');
    expect(found?.cli).toBeUndefined();
  });
});

it('globFor names a folder with any characters', () => {
  expect(globFor('C:\\Games\\[old] {x}\\')).toBe(
    'C:/Games/[[]old[]] [{]x[}]/**/*',
  );
  expect(globFor('/home/me')).toBe('/home/me/**/*');
});

it('has the noise codes of the package', async () => {
  const { NOISE_CODES } =
    (await import('../../../src/checker/ts-diagnostics.ts')) as {
      NOISE_CODES: Set<number>;
    };
  const { withoutNoise } = await import('../src/noise.ts');
  for (const code of NOISE_CODES) {
    const range = { start: { line: 0, character: 0 } };
    const report = { kind: 'full', items: [{ code, range, message: '' }] };
    const answer = [{ code, line: 0, character: 0 }];
    const { items } = await withoutNoise(report, async () => answer);
    expect([code, items]).toEqual([code, []]);
  }
});
