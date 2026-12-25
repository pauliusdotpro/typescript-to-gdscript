import { describe, expect, it } from 'bun:test';
import * as ts from '../../src/typescript/index.ts';
import { typeEnvironment } from '../../src/output/type-environment.ts';

const SETTINGS = { rootDir: '/p', gdDir: '/p/out' };

function environment(source: string, settings: object = {}): string {
  const program = ts.createProgram(['/p/a.ts'], { noLib: true, types: [] }, [
    ['/p/a.ts', source],
  ]);
  return typeEnvironment(program, { ...SETTINGS, ...settings });
}

const inClass = (member: string): string => `export class A {\n${member}\n}`;

describe('typeEnvironment', () => {
  it.each([
    ['a method body', 'f(): void { a(); }', 'f(): void { b(); }'],
    ['a getter body', 'get f(): int { return 1 }', 'get f(): int { return 2 }'],
    ['a setter body', 'set f(v: int) { a(); }', 'set f(v: int) { b(); }'],
    [
      'a body with functions in it',
      'f(): void { g(() => { a(); }); }',
      'f(): void { g(() => { b(); }); h(); }',
    ],
  ])('ignores %s behind a stated type', (_, before, after) => {
    expect(environment(inClass(before))).toBe(environment(inClass(after)));
  });

  it.each([
    ['a body that decides the type', 'f() { return 1 }', 'f() { return "" }'],
    [
      'a constructor',
      'x; constructor() { this.x = 1 }',
      'x; constructor() { this.x = "" }',
    ],
    ['a stated type', 'f(): int { }', 'f(): float { }'],
    ['a parameter', 'f(a: int): void { }', 'f(a: float): void { }'],
    [
      'a default value',
      'f(a = () => { x() }): void { }',
      'f(a = () => { y() }): void { }',
    ],
    ['an initializer', 'x = 1', 'x = ""'],
    ['the kind of member', 'f(): void { }', 'f: () => void = () => { }'],
    [
      'the member after a body',
      'f(): void { }\n  x = 1',
      'f(): void { }\n  x = ""',
    ],
    [
      'which body is whose',
      'f(): void { a }\n g(): void { b }',
      'f(): void { a b }',
    ],
  ])('notices %s', (_, before, after) => {
    expect(environment(inClass(before))).not.toBe(environment(inClass(after)));
  });

  it('notices a setting that ends up in the output', () => {
    const source = inClass('x = 1');
    expect(environment(source)).not.toBe(environment(source, { lib: true }));
    expect(environment(source)).not.toBe(
      environment(source, { gdDir: '/p/gd' }),
    );
  });
});
