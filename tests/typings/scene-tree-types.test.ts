import { afterAll, describe, expect, it } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import ts6 from 'typescript-6';
import { COMPILER_OPTIONS } from '../../src/browser/index.ts';
import * as ts from '../../src/typescript/index.ts';

const TYPINGS_INDEX = join(
  import.meta.dirname,
  '..',
  '..',
  'typings',
  'index.d.ts',
);

/**
 * TypeScript 7.1 went through every path of the scenes to compare two trees:
 * it took a second, ended in TS2589, or took any tree for any other.
 */
const SOURCE = `
interface A { [__node_root]: 'A'; [__node_type]: Node2D; [__node_parent]: null; B: B }
interface B { [__node_root]: 'A'; [__node_type]: Label; [__node_parent]: A; C: C }
interface C { [__node_root]: 'A'; [__node_type]: Button; [__node_parent]: B }
interface D { [__node_root]: 'D'; [__node_type]: Node2D; [__node_parent]: null; B: C }
interface E { [__node_root]: 'E'; [__node_type]: Node2D; [__node_parent]: null; B: B }
declare const a: _GDTreeNode<A>;
class Foo extends Node { hp: int = 1; }
const label: Label = a.get_node('B');
const button = a.get_node('B/C') as Button;
const missing: null = a.get_node('X');
const other = a.get_node('B') as Foo;
const tree: _GDTreeNode<D> = a;
const same: _GDTreeNode<E> = a;
`;
const dir = mkdtempSync(join(tmpdir(), 'tstogd-trees-'));
const file = join(dir, 'a.ts');
writeFileSync(file, SOURCE);
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const lineOf = (text: string) =>
  SOURCE.split('\n').findIndex((line) => line.includes(text));
const EXPECTED = [
  [lineOf('const missing'), 2322],
  [lineOf('const other'), 2352],
  [lineOf('const tree'), 2322],
];

describe('types of scene trees', () => {
  it('compare by their tree in TypeScript 7', () => {
    const program = ts.createProgram([TYPINGS_INDEX, file], COMPILER_OPTIONS);
    const errors = program.getSemanticDiagnostics(file);
    expect(errors.map((d) => [d.startPosition!.line, d.code])).toEqual(
      EXPECTED,
    );
  });

  it('compare by their tree in TypeScript 6', () => {
    const program = ts6.createProgram([TYPINGS_INDEX, file], {
      target: ts6.ScriptTarget.ESNext,
      module: ts6.ModuleKind.ESNext,
      moduleResolution: ts6.ModuleResolutionKind.Bundler,
      noLib: true,
      strict: true,
      types: [],
    });
    const source = program.getSourceFile(file)!;
    const errors = program.getSemanticDiagnostics(source);
    expect(
      errors.map((d) => [
        source.getLineAndCharacterOfPosition(d.start!).line,
        d.code,
      ]),
    ).toEqual(EXPECTED);
  });
});
