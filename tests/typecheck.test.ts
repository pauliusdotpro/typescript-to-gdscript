import { describe, it } from 'bun:test';
import { execSync } from 'child_process';
import { resolve } from 'path';

const ROOT = resolve(__dirname, '..');

describe('TypeScript type checking', () => {
  // An `expect` method or an option that doesn't exist fails no test by itself.
  it.each(['tsconfig.json', 'tests/tsconfig.json'])('%s', (project) => {
    try {
      execSync(`node node_modules/typescript/bin/tsc --noEmit -p ${project}`, {
        cwd: ROOT,
        encoding: 'utf-8',
        stdio: 'pipe',
      });
    } catch (err: any) {
      const output = (err.stdout || '') + (err.stderr || '');
      throw new Error(`tsc --noEmit failed:\n${output}`, { cause: err });
    }
  });
});
