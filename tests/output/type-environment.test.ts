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

  it('notices a body that decides when a field gets its value', () => {
    const source = (body: string) => `
      class A { constructor() { this.f(); } f(): void { } }
      class B extends A { n = 1; f(): void { ${body} } }`;
    expect(environment(source('a();'))).toBe(environment(source('b();')));
    expect(environment(source('a();'))).not.toBe(
      environment(source('this.n = 2;')),
    );
  });

  it.each([
    ['a field it starts to assign', 'a();', 'this.x = 1;'],
    ['a function it starts to call', 'print();', 'this.g();'],
  ])('notices %s in a body', (_, before, after) => {
    const around = (body: string) =>
      inClass(`x: int = 0; f(): void { ${body} } g(): void { this.y = 1; }`);
    expect(environment(around(before))).not.toBe(environment(around(after)));
  });

  it('notices a body that starts to give parsed JSON', () => {
    const source = (body: string) => `
      declare class JSON { static parse_string(text: string): unknown; }
      class A { data: unknown; f(x: unknown): unknown { ${body} } g(x: unknown): void { } }`;
    const plain = environment(source('return x;'));
    expect(environment(source('return [x];'))).toBe(plain);
    expect(environment(source("return JSON.parse_string('1');"))).not.toBe(
      plain,
    );
    expect(
      environment(source("this.g(JSON.parse_string('1')); return x;")),
    ).not.toBe(plain);
  });

  it('notices a body that calls a static function on a child', () => {
    const source = (body: string) => `
      class A { static n = 1; static bump(): void { this.n += 1; } f(): void { } }
      class B extends A { }
      class C { f(): void { ${body} } g(): void { A.bump(); B.bump; } }`;
    const text = (call: string) => source(call).replace('B.bump; ', '');
    expect(environment(text('A.bump(); A.n = 2;'))).toBe(
      environment(text('A.n = 2; A.bump();')),
    );
    expect(environment(text('A.bump(); A.n = 2;'))).not.toBe(
      environment(text('B.bump(); A.n = 2;')),
    );
  });

  it('notices a body that starts to wait', () => {
    const source = (body: string) => `
      declare class Signal { x: 1 }
      declare const done: Signal;
      export async function load(): Promise<void> { ${body} }`;
    expect(environment(source('done;'))).toBe(environment(source('done; 1;')));
    expect(environment(source('done;'))).not.toBe(
      environment(source('await done;')),
    );
  });

  it('notices what the constructor of a parent runs', () => {
    const source = (body: string) => `
      class A { constructor() { this.f(); } f(): void { ${body} } g(): void { } }
      class B extends A { n = 0; g(): void { this.n; } }`;
    expect(environment(source('1;'))).toBe(environment(source('2;')));
    expect(environment(source('this.f;'))).not.toBe(
      environment(source('this.g(); this.f;')),
    );
  });

  it('notices a body that puts something else into an enum', () => {
    const source = (body: string) => `
      enum S { A, B }
      class A { state = S.A; x: any; f(): void { ${body} } }`;
    expect(environment(source('this.state = S.B;'))).toBe(
      environment(source('this.state = S.A;')),
    );
    expect(environment(source('this.state = S.B;'))).not.toBe(
      environment(source('this.state = this.x;')),
    );
  });

  it('notices what a body puts into a list without a type', () => {
    const source = (body: string) => `
      interface Array<T> { length: number }
      class A { list = [1]; typed: number[] = [1]; f(): void { ${body} } }`;
    expect(environment(source('this.typed = [2];'))).toBe(
      environment(source('this.typed = [3];')),
    );
    expect(environment(source('this.list = [2];'))).not.toBe(
      environment(source('const x = [2.5]; this.list = x;')),
    );
  });

  it('notices a setting that ends up in the output', () => {
    const source = inClass('x = 1');
    expect(environment(source)).not.toBe(environment(source, { lib: true }));
    expect(environment(source)).not.toBe(
      environment(source, { gdDir: '/p/gd' }),
    );
  });
});
