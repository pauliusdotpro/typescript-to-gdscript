import { expect, it } from 'bun:test';
import { readFileSync } from 'fs';
import { join } from 'path';

const read = (path: string) =>
  JSON.parse(readFileSync(join(import.meta.dirname, '../..', path), 'utf-8'));
const WASM = '@typescript/typescript-wasip1-wasm';

// The API and the compiler of two versions don't understand each other.
it("the playground's compiler has the version of the typescript package", () => {
  const { dependencies, devDependencies } = read('package.json');
  expect(devDependencies[WASM]).toBe(dependencies.typescript);
  expect(read(`node_modules/${WASM}/package.json`).version).toBe(
    read('node_modules/typescript/package.json').version,
  );
});
