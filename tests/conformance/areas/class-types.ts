import type { Area } from '../feature.ts';
import { valuesThrough } from './classes-traps.ts';
import { inner } from './classes-source.ts';

export const classTypes: Area = {
  title: 'TypeScript in classes',
  section: 'types',
  features: {
    cl_ts_visibility: {
      name: '`public`, `private` and `protected`',
      note: 'TypeScript checks them; in Godot every member is public.',
      cases: {
        fields_and_methods: {
          run: 'return this.a + this.b + this.c + this.m() + $C.s;',
          members:
            '  public a: int = 1;\n  private b: int = 2;\n  protected c: int = 3;\n  private m(): int {\n    return 4;\n  }\n  private static s: int = 5;',
        },
        accessors: {
          run: 'this.v = 4;\nreturn this.v;',
          members:
            '  private n: int = 0;\n  protected get v(): int {\n    return this.n;\n  }\n  protected set v(x: int) {\n    this.n = x + 1;\n  }',
        },
        private_constructor: {
          run: 'return $C.make().v;',
          members:
            '  v: int = 1;\n  static make(): $C {\n    const c = new $C();\n    c.v = 3;\n    return c;\n  }\n  private hidden(): void {}',
        },
        inner_private_constructor: {
          ...inner(
            'export class One extends RefCounted {\n  v: int = 0;\n  private constructor(v: int) {\n    this.v = v;\n  }\n  static make(): One {\n    return new $C.One(6);\n  }\n}',
            'return $C.One.make().v;',
          ),
          js: false,
          expect: 6,
        },
        ...valuesThrough('visibility', (type, value, read) => ({
          run: `return ${read(`this.f(${value})`)};`,
          members: `  private v!: ${type};\n  protected f(x: ${type}): ${type} {\n    this.v = x;\n    return this.v;\n  }`,
        })),
      },
    },
    cl_ts_readonly: {
      name: '`readonly` members',
      note: 'TypeScript checks it; in Godot the field can be written.',
      cases: {
        field: {
          run: 'return [this.a / 2, $C.b, this.list];',
          members:
            '  readonly a: float = 1;\n  static readonly b: int = 2;\n  readonly list: readonly int[] = [1, 2];',
        },
        set_in_constructor: {
          ...inner(
            'export class A extends RefCounted {\n  readonly v: int;\n  constructor(v: int) {\n    this.v = v;\n  }\n}',
            'return new $C.A(3).v;',
          ),
          js: false,
          expect: 3,
        },
        ...valuesThrough('readonly', (type, value, read) => ({
          run: `return ${read('this.v')};`,
          members: `  readonly v: ${type} = ${value};`,
        })),
      },
    },
    cl_ts_parameter_property: {
      name: 'Parameter properties, `constructor(public x: int)`',
      note: 'Declare the field and set it in the constructor.',
      cases: {
        public_one: {
          status: 'refused',
          by: 'converter',
          says: 'GDScript has no parameter properties',
          ...inner(
            'export class P extends RefCounted {\n  constructor(public x: int) {\n    super();\n  }\n}',
            'return new $C.P(3).x;',
          ),
        },
        private_readonly: {
          status: 'refused',
          by: 'converter',
          says: 'GDScript has no parameter properties',
          ...inner(
            'export class P extends RefCounted {\n  constructor(private readonly x: int = 2, readonly y: int = 3) {\n    super();\n  }\n  sum(): int {\n    return this.x + this.y;\n  }\n}',
            'return new $C.P().sum();',
          ),
        },
      },
    },
    cl_ts_abstract_class: {
      name: '`abstract` classes and methods',
      cases: {
        template_method: {
          ...inner(
            'export abstract class Shape extends RefCounted {\n  abstract side(): int;\n  area(): int {\n    return this.side() ** 2;\n  }\n}\nexport class Box extends Shape {\n  side(): int {\n    return 3;\n  }\n}',
            'const s: $C.Shape = new $C.Box();\nreturn [s.area(), s instanceof $C.Shape];',
          ),
        },
        with_parameters: {
          ...inner(
            'export abstract class A extends RefCounted {\n  protected abstract add(a: int, b?: int | null): int;\n  go(): int {\n    return this.add(1, 2) + this.add(5);\n  }\n}\nexport class B extends A {\n  protected add(a: int, b: int | null = null): int {\n    return a + (b === null ? 100 : b);\n  }\n}',
            'return new $C.B().go();',
          ),
        },
        abstract_child: {
          ...inner(
            'export abstract class A extends RefCounted {\n  abstract a(): int;\n  abstract b(): int;\n}\nexport abstract class B extends A {\n  a(): int {\n    return 1;\n  }\n}\nexport class C extends B {\n  b(): int {\n    return this.a() + 1;\n  }\n}',
            'return new $C.C().b();',
          ),
        },
        ...valuesThrough('abstract', (type, value, read) => ({
          ...inner(
            `export abstract class A extends RefCounted {\n  abstract f(x: ${type}): ${type};\n}\nexport class B extends A {\n  f(x: ${type}): ${type} {\n    return x;\n  }\n}`,
            `const a: $C.A = new $C.B();\nreturn ${read(`a.f(${value})`)};`,
          ),
        })),
      },
    },
    cl_ts_abstract_property: {
      name: '`abstract` fields and accessors',
      note: 'Use an abstract method.',
      cases: {
        field: {
          status: 'refused',
          by: 'converter',
          says: 'but no abstract properties',
          ...inner(
            "export abstract class A extends RefCounted {\n  abstract kind: string;\n}\nexport class B extends A {\n  kind: string = 'b';\n}",
            'return new $C.B().kind;',
          ),
        },
        getter: {
          status: 'refused',
          by: 'converter',
          says: 'but no abstract properties',
          ...inner(
            "export abstract class A extends RefCounted {\n  abstract get kind(): string;\n}\nexport class B extends A {\n  get kind(): string {\n    return 'b';\n  }\n}",
            'return new $C.B().kind;',
          ),
        },
      },
    },
    cl_ts_implements: {
      name: '`implements`',
      cases: {
        several: {
          ...inner(
            'export interface Named {\n  title: string;\n}\nexport interface Going {\n  go(n: int): int;\n}\nexport class A extends RefCounted implements Named, Going {\n  title: string = "a";\n  go(n: int): int {\n    return n + 1;\n  }\n}',
            'const g: $C.Going = new $C.A();\nconst n: $C.Named = new $C.A();\nreturn [g.go(1), n.title];',
          ),
        },
        generic: {
          ...inner(
            'export interface Store<T> {\n  read(): T;\n}\nexport class A extends RefCounted implements Store<int> {\n  read(): int {\n    return 4;\n  }\n}',
            'const list: $C.Store<int>[] = [new $C.A()];\nreturn list[0]!.read();',
          ),
        },
        object_or_instance: {
          ...inner(
            'export interface Point {\n  x: int;\n}\nexport class A extends RefCounted implements Point {\n  x: int = 4;\n}',
            'const f = (p: $C.Point): int => p.x;\nreturn [f({ x: 1 }), f(new $C.A())];',
          ),
        },
        instance_with_optional_member: {
          ...inner(
            'export interface Opt {\n  x?: int;\n  y: int;\n}\nexport class A extends RefCounted implements Opt {\n  y: int = 2;\n}',
            'const f = (p: $C.Opt): boolean => p.x == null;\nreturn f(new $C.A());',
          ),
        },
        interface_extends_class: {
          ...inner(
            'export class A extends RefCounted {\n  v: int = 1;\n}\nexport interface I extends A {\n  w: int;\n}\nexport class B extends A implements I {\n  w: int = 2;\n}',
            'const i: $C.I = new $C.B();\nreturn i.v + i.w;',
          ),
        },
        ...valuesThrough('implements', (type, value, read) => ({
          ...inner(
            `export interface I {\n  v: ${type};\n  f(x: ${type}): ${type};\n}\nexport class B extends RefCounted implements I {\n  v!: ${type};\n  f(x: ${type}): ${type} {\n    return x;\n  }\n}`,
            `const a: $C.I = new $C.B();\na.v = a.f(${value});\nreturn ${read('a.v')};`,
          ),
        })),
        given_as_an_object: {
          ...inner(
            "export interface Named {\n  title: string;\n  size: float;\n}\nexport class A extends RefCounted implements Named {\n  title: string = 'a';\n  size: float = 3;\n}",
            "const list: $C.Named[] = [new $C.A(), { title: 'o', size: 5 }];\nconst out: unknown[] = [];\nfor (const n of list) out.append([n.title, n.size / 2]);\nreturn out;",
          ),
        },
      },
    },
    cl_ts_override: {
      name: '`override`',
      cases: {
        method: {
          ...inner(
            'export class A extends RefCounted {\n  v(): int {\n    return 1;\n  }\n}\nexport class B extends A {\n  override v(): int {\n    return super.v() + 1;\n  }\n}',
            'return new $C.B().v();',
          ),
        },
        ...valuesThrough('override_word', (type, value, read) => ({
          ...inner(
            `export class A extends RefCounted {\n  f(x: ${type}): ${type} {\n    return x;\n  }\n}\nexport class B extends A {\n  override f(x: ${type}): ${type} {\n    return x;\n  }\n}`,
            `return ${read(`new $C.B().f(${value})`)};`,
          ),
        })),
      },
    },
    cl_ts_definite: {
      name: 'Definite assignment, `x!: T`',
      cases: {
        set_later: {
          run: 'this.a = 4;\nthis.list = [1];\nreturn [this.a, this.list];',
          members: '  a!: int;\n  list!: int[];',
        },
        read_before_set: {
          status: 'differs',
          gives: [false, true, false],
          doc: 'transform-rules: fields without an initializer',
          run: 'return [this.a == null, this.o == null, this.b == null];',
          members: '  a!: int;\n  o!: RefCounted;\n  b!: boolean;',
        },
        ...valuesThrough('definite', (type, value, read) => ({
          run: `this.v = ${value};\nreturn ${read('this.v')};`,
          members: `  v!: ${type};`,
        })),
      },
    },
    cl_ts_optional_method: {
      name: 'Optional methods, `m?(): void`',
      cases: {
        not_there: {
          run: 'return this.cb == null;',
          members: '  cb?(): void;',
        },
        a_function_stored_in_it: {
          run: `const before = this.cb != null;
this.cb = (n) => n * 2;
const f = this.cb;
return [before, this.cb(4), f(5), this.cb != null];`,
          members: '  cb?(n: int): int;',
        },
        given_two_levels_below: {
          ...inner(
            `export class A extends RefCounted {
  on_hit?(n: int): string;
  hit(n: int): string {
    const f = this.on_hit;
    return this.on_hit ? this.on_hit(n) + (f ? '+' : '-') : 'none';
  }
}
export class B extends A {}
export class C extends B {
  on_hit(n: int): string {
    return 'hit' + str(n);
  }
}`,
            'const list: $C.A[] = [new $C.A(), new $C.B(), new $C.C()];\nconst out: string[] = [];\nfor (const a of list) out.append(a.hit(3));\nout.append(list[2]!.on_hit!(1));\nreturn out;',
          ),
        },
        replaced_where_a_child_has_it: {
          status: 'refused',
          by: 'converter',
          says: "is a method in a child class, and GDScript can't replace a method",
          ...inner(
            'export class A extends RefCounted {\n  hook?(): int;\n}\nexport class B extends A {\n  hook(): int {\n    return 1;\n  }\n}',
            'const a = new $C.A();\na.hook = () => 2;\nreturn a.hook();',
          ),
        },
        given_by_child: {
          ...inner(
            "export class A extends RefCounted {\n  hook?(): void;\n  go(): string {\n    if (this.hook) {\n      this.hook();\n      return 'hook';\n    }\n    return 'none';\n  }\n}\nexport class B extends A {\n  hook(): void {}\n}",
            'return [new $C.A().go(), new $C.B().go()];',
          ),
        },
        with_a_result: {
          ...inner(
            'export class A extends RefCounted {\n  hook?(): int;\n}\nexport class B extends A {\n  hook(): int {\n    return 5;\n  }\n}',
            'return new $C.B().hook();',
          ),
        },
      },
    },
  },
};
