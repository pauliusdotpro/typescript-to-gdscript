import type { Area } from '../feature.ts';
import { valuesThrough } from './classes-traps.ts';
import { inner } from './classes-source.ts';

export const classesSuper: Area = {
  title: 'Classes: `super`',
  section: 'syntax',
  features: {
    cl_super_call: {
      name: '`super()`',
      test262: ['super'],
      cases: {
        arguments: {
          ...inner(
            `
export class A extends RefCounted {
  log: string[] = [];
  constructor(x: int, y: int = 9) {
    this.log.append('A' + str(x) + str(y));
  }
}
export class B extends A {
  constructor(x: int) {
    super(x + 1);
    this.log.append('B');
  }
}
export class C extends B {
  constructor() {
    super(5);
    this.log.append('C');
  }
}`,
            'return new $C.C().log;',
          ),
          js: false,
          expect: ['A69', 'B', 'C'],
        },
        under_a_godot_class: {
          ...inner(
            `
export class A extends RefCounted {
  v: int = 0;
  constructor() {
    super();
    this.v = 2;
  }
}`,
            'return new $C.A().v;',
          ),
        },
        parent_without_constructor: {
          ...inner(
            `
export class A extends RefCounted {
  v: int = 1;
}
export class B extends A {
  constructor() {
    super();
    this.v += 1;
  }
}`,
            'return new $C.B().v;',
          ),
        },
        left_out: {
          status: 'refused',
          by: 'converter',
          says: 'The constructor of `A` never runs',
          ...inner(
            `
export class A extends RefCounted {
  x: int = 0;
  constructor() {
    this.x = 5;
  }
}
export class B extends A {
  constructor() {
    this.x += 1;
  }
}`,
            'return new $C.B().x;',
          ),
          js: false,
          expect: 6,
        },
        code_before_it: {
          ...inner(
            `
export class A extends RefCounted {
  v: int = 0;
  constructor(v: int) {
    this.v = v;
  }
}
export class B extends A {
  constructor(v: int) {
    const doubled = v * 2;
    super(doubled + 1);
  }
}`,
            'return new $C.B(3).v;',
          ),
          js: false,
          expect: 7,
        },
        in_a_condition: {
          ...inner(
            `
export class A extends RefCounted {
  v: int = 0;
  constructor(v: int) {
    this.v = v;
  }
}
export class B extends A {
  constructor(big: boolean) {
    if (big) super(100);
    else super(1);
    this.v += 1;
  }
}`,
            'return [new $C.B(true).v, new $C.B(false).v];',
          ),
          js: false,
          expect: [101, 2],
        },
        spread: {
          status: 'refused',
          by: 'converter',
          says: 'Spread operator is not supported',
          ...inner(
            `
export class A extends RefCounted {
  n: int = 0;
  constructor(...args: int[]) {
    this.n = args.size();
  }
}
export class B extends A {
  constructor(...args: int[]) {
    super(...args);
  }
}`,
            'return new $C.B(1, 2, 3).n;',
          ),
          js: false,
          expect: 3,
        },
        ...valuesThrough('super_call', (type, value, read) => ({
          ...inner(
            `export class A extends RefCounted {\n  v: ${type};\n  constructor(v: ${type}) {\n    this.v = v;\n  }\n}\nexport class B extends A {\n  constructor(v: ${type}) {\n    super(v);\n  }\n}`,
            `return ${read(`new $C.B(${value}).v`)};`,
          ),
          js: false,
        })),
        argument_order: {
          ...inner(
            "export class A extends RefCounted {\n  static log: string[] = [];\n  static note(s: string): string {\n    $C.A.log.append(s);\n    return s;\n  }\n  constructor(a: string, b: string, c: string = $C.A.note('default')) {\n    $C.A.note(a + b + c);\n  }\n}\nexport class B extends A {\n  constructor() {\n    super($C.A.note('1'), $C.A.note('2'));\n    $C.A.note('child');\n  }\n}",
            'new $C.B();\nreturn $C.A.log;',
          ),
          js: false,
          expect: ['1', '2', 'default', '12default', 'child'],
        },
      },
    },
    cl_super_method: {
      name: '`super.method()`',
      cases: {
        same_method: {
          ...inner(
            `
export class A extends RefCounted {
  hit(n: int): int {
    return n * 2;
  }
}
export class B extends A {
  hit(n: int): int {
    return super.hit(n + 1) + 1;
  }
}
export class C extends B {
  hit(n: int): int {
    return super.hit(n) * 10;
  }
}`,
            'return new $C.C().hit(1);',
          ),
        },
        other_method: {
          ...inner(
            `
export class A extends RefCounted {
  who(): string {
    return 'A';
  }
  hi(): string {
    return 'hi ' + this.who();
  }
}
export class B extends A {
  who(): string {
    return 'B';
  }
  other(): string {
    return super.who() + super.hi();
  }
}`,
            'return new $C.B().other();',
          ),
        },
        in_arrow_function: {
          ...inner(
            `
export class A extends RefCounted {
  w(): string {
    return 'A';
  }
}
export class B extends A {
  w(): string {
    return 'B';
  }
  f(): string {
    const g = () => super.w() + this.w();
    return g();
  }
}`,
            'return new $C.B().f();',
          ),
        },
        in_field_initializer: {
          ...inner(
            `
export class A extends RefCounted {
  w(): string {
    return 'A';
  }
}
export class B extends A {
  v: string = super.w();
  w(): string {
    return 'B';
  }
}`,
            'return new $C.B().v;',
          ),
        },
        after_await: {
          file: `
export class $C extends RefCounted {
  async run() {
    return await new $C.B().go();
  }
}
export namespace $C {
  export class A extends RefCounted {
    async go(): Promise<string> {
      return 'A';
    }
  }
  export class B extends A {
    async go(): Promise<string> {
      const first = await super.go();
      return first + (await super.go());
    }
  }
}
`,
        },
        as_a_value: {
          status: 'refused',
          by: 'godot',
          says: 'Expected "(" after function name',
          ...inner(
            `
export class A extends RefCounted {
  w(): string {
    return 'A';
  }
}
export class B extends A {
  w(): string {
    return 'B';
  }
  f(): string {
    const g = super.w;
    return g();
  }
}`,
            'return new $C.B().f();',
          ),
        },
        element_access: {
          status: 'refused',
          by: 'godot',
          says: 'Expected "." or "(" after "super"',
          ...inner(
            `
export class A extends RefCounted {
  w(): string {
    return 'A';
  }
}
export class B extends A {
  w(): string {
    return super['w']() + 'B';
  }
}`,
            'return new $C.B().w();',
          ),
        },
        static_method: {
          ...inner(
            `
export class A extends RefCounted {
  static w(): string {
    return 'A';
  }
}
export class B extends A {
  static w(): string {
    return super.w() + 'B';
  }
}`,
            'return $C.B.w();',
          ),
        },
        ...valuesThrough('super_method', (type, value, read) => ({
          ...inner(
            `export class A extends RefCounted {\n  f(x: ${type}): ${type} {\n    return x;\n  }\n}\nexport class B extends A {\n  f(x: ${type}): ${type} {\n    return super.f(x);\n  }\n}`,
            `return ${read(`new $C.B().f(${value})`)};`,
          ),
        })),
        in_every_place: {
          ...inner(
            'export class A extends RefCounted {\n  n(): int {\n    return 1;\n  }\n}\nexport class B extends A {\n  n(): int {\n    return 100;\n  }\n  get got(): int {\n    return super.n() + 1;\n  }\n  with_default(x: int = super.n()): int {\n    return x;\n  }\n  nested(): int {\n    const f = () => () => super.n() + 2;\n    return f()();\n  }\n}',
            'const b = new $C.B();\nreturn [b.got, b.with_default(), b.nested()];',
          ),
        },
      },
    },
    cl_super_property: {
      name: '`super.property`',
      note: 'Call a method of the parent instead.',
      cases: {
        getter: {
          status: 'refused',
          by: 'godot',
          says: 'Expected "(" after function name',
          ...inner(
            `
export class A extends RefCounted {
  get w(): int {
    return 3;
  }
}
export class B extends A {
  twice(): int {
    return super.w * 2;
  }
}`,
            'return new $C.B().twice();',
          ),
        },
        setter: {
          status: 'refused',
          by: 'godot',
          says: 'Expected "(" after function name',
          ...inner(
            `
export class A extends RefCounted {
  n: int = 0;
  set w(v: int) {
    this.n = v + 1;
  }
}
export class B extends A {
  put(): void {
    super.w = 4;
  }
}`,
            'const b = new $C.B();\nb.put();\nreturn b.n;',
          ),
        },
        static_field: {
          status: 'refused',
          by: 'godot',
          says: 'Expected "(" after function name',
          ...inner(
            `
export class A extends RefCounted {
  static n: int = 6;
}
export class B extends A {
  static twice(): int {
    return super.n * 2;
  }
}`,
            'return $C.B.twice();',
          ),
        },
      },
    },
  },
};
