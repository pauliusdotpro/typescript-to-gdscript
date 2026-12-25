import { describe, expect, it } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import {
  createTsProgram,
  readTsConfig,
} from '../../src/parser/typescript/index.ts';
import { refuseNetworkPath } from '../../src/parser/typescript/network-path.ts';

// Elsewhere `//server/share` is an ordinary path.
describe.skipIf(process.platform !== 'win32')('a network path', () => {
  it('is refused with a way out, for a project with and without tsconfig.json', () => {
    const dir = mkdtempSync(join(tmpdir(), 'tstogd-unc-'));
    try {
      writeFileSync(join(dir, 'tsconfig.json'), '{}');
      const share = `\\\\localhost\\${dir.replace(':', '$')}`;
      const expected = `net use P: "\\\\localhost\\${dir[0]}$"`;
      expect(() => readTsConfig(join(share, 'tsconfig.json'))).toThrow(
        expected,
      );
      expect(() =>
        createTsProgram({ rootDir: share.replace(/\\/g, '/'), files: [] }),
      ).toThrow(expected);
      expect(() => readTsConfig(join(dir, 'tsconfig.json'))).not.toThrow();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('into WSL is named as such', () => {
    for (const path of [
      '\\\\wsl$\\Ubuntu\\home\\me\\game',
      '//wsl.localhost/Ubuntu/home/me/game',
    ]) {
      expect(() => refuseNetworkPath(path)).toThrow(/inside of WSL.*Ubuntu"$/);
    }
  });

  it.each(['C:\\game', '\\\\?\\C:\\game', '\\\\.\\C:\\game', '/game', 'game'])(
    'is not %s',
    (path) => {
      expect(() => refuseNetworkPath(path)).not.toThrow();
    },
  );
});
