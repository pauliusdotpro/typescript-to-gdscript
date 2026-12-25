import { describe, it, expect, vi } from 'bun:test';
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const { resolveRegistry } = vi.hoisted(() => ({ resolveRegistry: vi.fn() }));
await vi.mock('../../src/config/index.ts', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  resolveRegistry,
}));

import { convertTsToGd } from '../../src/converter/ts-to-gd/index.js';
import { GodotClassRegistry } from '../../src/typings/godot-registry.js';
import * as ts from '../../src/typescript/index.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

describe('convertTsToGd registry option', () => {
  it('uses the passed registry and never resolves one from disk', () => {
    const registry = GodotClassRegistry.fromJson(
      readFileSync(join(ROOT, 'typings', 'godot-class-registry.json'), 'utf-8'),
    );
    const program = ts.createProgram(
      ['/src/main.ts'],
      { noLib: true, types: [] },
      new Map([['/src/main.ts', 'export class A {}\n']]),
    );

    const result = convertTsToGd({
      filePath: '/src/main.ts',
      rootDir: '/src',
      program,
      registry,
    });

    expect(resolveRegistry).not.toHaveBeenCalled();
    expect(result.code).toContain('class_name A');
  });
});
