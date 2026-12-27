import type { Area } from '../feature.ts';
import { valuesThrough, UNTYPED } from './classes-traps.ts';
import { inner } from './classes-source.ts';

export const classTypesMore: Area = {
  title: 'TypeScript in classes: generics, overloads and typing',
  section: 'types',
  features: {
    cl_ts_overload: {
      name: 'Overloaded methods and constructors',
      cases: {
        method: {
          run: 'return [this.f(2), this.f(null)];',
          members:
            "  f(x: int): int;\n  f(x: null): string;\n  f(x: int | null): int | string {\n    if (x === null) return 'nothing';\n    return x * 2;\n  }",
        },
        optional_argument: {
          run: 'return [this.f(1), this.f(1, 2)];',
          members:
            '  f(a: int): int;\n  f(a: int, b: int): int;\n  f(a: int, b: int = 10): int {\n    return a + b;\n  }',
        },
        constructor_overload: {
          ...inner(
            'export class P extends RefCounted {\n  v: int;\n  constructor();\n  constructor(a: int, b: int);\n  constructor(a: int = 1, b: int = 2) {\n    this.v = a * 10 + b;\n  }\n}',
            'return [new $C.P().v, new $C.P(3, 4).v];',
          ),
          js: false,
          expect: [12, 34],
        },
        static_method: {
          run: 'return [$C.f(), $C.f(4)];',
          members:
            '  static f(): int;\n  static f(n: int): int;\n  static f(n: int = 2): int {\n    return n * 2;\n  }',
        },
        abstract_method: {
          status: 'refused',
          by: 'godot',
          says: 'has the same name as a previously declared function',
          ...inner(
            'export abstract class A extends RefCounted {\n  abstract f(a: int): int;\n  abstract f(a: int, b: int): int;\n}\nexport class B extends A {\n  f(a: int, b: int = 5): int {\n    return a + b;\n  }\n}',
            'return new $C.B().f(1);',
          ),
        },
        ...valuesThrough(
          'overload',
          (type, value, read) => ({
            run: `return ${read(`this.f(${value})`)};`,
            members: `  f(x: ${type}): ${type};\n  f(x: string): string;\n  f(x: any): any {\n    return x;\n  }`,
          }),
          UNTYPED,
        ),
      },
    },
    cl_ts_this_type: {
      name: '`this` as a type',
      cases: {
        fluent: {
          ...inner(
            'export class A extends RefCounted {\n  n: int = 0;\n  add(k: int): this {\n    this.n += k;\n    return this;\n  }\n}\nexport class B extends A {\n  double(): this {\n    this.n *= 2;\n    return this;\n  }\n}',
            'return new $C.B().add(2).double().add(1).n;',
          ),
        },
        parameter: {
          ...inner(
            'export class A extends RefCounted {\n  v: int = 1;\n  same(other: this): boolean {\n    return other.v === this.v;\n  }\n}\nexport class B extends A {}',
            'const b = new $C.B();\nb.v = 2;\nreturn [b.same(new $C.B()), b.same(b)];',
          ),
        },
        type_guard: {
          ...inner(
            'export class A extends RefCounted {\n  is_b(): this is B {\n    return this instanceof $C.B;\n  }\n}\nexport class B extends A {\n  v: int = 3;\n}',
            'const f = (a: $C.A): int => (a.is_b() ? a.v : 0);\nreturn [f(new $C.A()), f(new $C.B())];',
          ),
        },
        assertion: {
          run: 'this.check();\nreturn this.v;',
          members:
            '  v: int | null = 3;\n  check(): asserts this is { v: int } {\n    if (this.v === null) this.v = 0;\n  }',
        },
        ...valuesThrough('this_type', (type, value, read) => ({
          run: `return ${read(`this.put(${value}).v`)};`,
          members: `  v!: ${type};\n  put(v: ${type}): this {\n    this.v = v;\n    return this;\n  }`,
        })),
      },
    },
    cl_ts_declare_field: {
      name: '`declare` fields',
      cases: {
        narrows_an_inherited_field: {
          ...inner(
            'export class Animal extends RefCounted {\n  legs: int = 4;\n}\nexport class Dog extends Animal {\n  bark: int = 5;\n}\nexport class A extends RefCounted {\n  pet: Animal | null = new $C.Dog();\n}\nexport class B extends A {\n  declare pet: Dog;\n}',
            'return new $C.B().pet.bark;',
          ),
        },
        nothing_there: {
          status: 'refused',
          by: 'converter',
          says: '`declare` only gives a field of a parent another type, and no parent',
          run: 'return this.v == null;',
          members: '  declare v: string;',
        },
      },
    },
    cl_ts_generic_class: {
      name: 'Generic classes',
      cases: {
        box: {
          ...inner(
            'export class Box<T> extends RefCounted {\n  v: T | null = null;\n  put(v: T): this {\n    this.v = v;\n    return this;\n  }\n  map<U>(f: (v: T) => U): Box<U> {\n    return new $C.Box<U>().put(f(this.v!));\n  }\n}',
            "const b = new $C.Box<int>().put(3).map((n) => str(n) + '!');\nreturn b.v;",
          ),
        },
        typed_list: {
          ...inner(
            'export class Stack<T> extends RefCounted {\n  items: T[] = [];\n  push(v: T): void {\n    this.items.append(v);\n  }\n  top(): T {\n    return this.items[this.items.size() - 1]!;\n  }\n}',
            "const s = new $C.Stack<string>();\ns.push('a');\ns.push('b');\nconst n = new $C.Stack<float>();\nn.push(1);\nreturn [s.top(), n.top() / 2];",
          ),
        },
        list_of_the_type_passed_in: {
          status: 'refused',
          by: 'converter',
          says: 'Godot refuses an array created without this element type',
          ...inner(
            'export class Stack<T> extends RefCounted {\n  items: T[] = [];\n}',
            'const typed: int[] = [1, 2];\nconst s = new $C.Stack<int>();\ns.items = typed;\ntyped.append(3);\nconst back: int[] = s.items;\nreturn back;',
          ),
        },
        constraint_and_default: {
          ...inner(
            'export class A extends RefCounted {\n  v: int = 2;\n}\nexport class Holder<T extends A = A> extends RefCounted {\n  item: T | null = null;\n  read(): int {\n    return this.item!.v;\n  }\n}',
            'const h: $C.Holder = new $C.Holder();\nh.item = new $C.A();\nreturn h.read();',
          ),
        },
        extends_with_type_argument: {
          ...inner(
            'export class Box<T> extends RefCounted {\n  v: T | null = null;\n}\nexport class IntBox extends Box<int> {\n  twice(): int {\n    return this.v! * 2;\n  }\n}',
            'const b = new $C.IntBox();\nb.v = 4;\nreturn [b.twice(), b instanceof $C.Box];',
          ),
        },
        two_parameters: {
          ...inner(
            'export class Pair<A, B> extends RefCounted {\n  a: A;\n  b: B;\n  constructor(a: A, b: B) {\n    this.a = a;\n    this.b = b;\n  }\n  swap(): Pair<B, A> {\n    return new $C.Pair(this.b, this.a);\n  }\n}',
            "const p = new $C.Pair(1, 'x').swap();\nreturn [p.a, p.b];",
          ),
          js: false,
          expect: ['x', 1],
        },
        variance: {
          ...inner(
            'export class Source<out T> extends RefCounted {\n  v: any = 6;\n  get_v(): T {\n    return this.v;\n  }\n}\nexport class Sink<in T> extends RefCounted {\n  n: int = 0;\n  put(_v: T): void {\n    this.n += 1;\n  }\n}',
            'const s: $C.Source<int | string> = new $C.Source<int>();\nconst k: $C.Sink<int> = new $C.Sink<int | string>();\nk.put(1);\nreturn [s.get_v(), k.n];',
          ),
        },
        name_of_a_godot_class_as_parameter: {
          ...inner(
            'export class Box<Node> extends RefCounted {\n  v: Node | null = null;\n  put(v: Node): Node {\n    this.v = v;\n    return v;\n  }\n}',
            'return new $C.Box<int>().put(3);',
          ),
        },
        ...valuesThrough(
          'generic',
          (type, value, read) => ({
            ...inner(
              `export class A<T> extends RefCounted {\n  v: T | null = null;\n  put(v: T): void {\n    this.v = v;\n  }\n}`,
              `const a = new $C.A<${type}>();\na.put(${value});\nreturn ${read('a.v!')};`,
            ),
          }),
          UNTYPED,
        ),
      },
    },
    cl_ts_class_interface_merge: {
      name: 'Interface merged with a class',
      cases: {
        adds_a_field_that_is_set: {
          ...inner(
            'export interface A {\n  extra: int;\n}\nexport class A extends RefCounted {}',
            'const a = new $C.A();\na.extra = 3;\nreturn a.extra;',
          ),
        },
        through_another_interface: {
          file: `
export interface Marked {
  mark: string | null;
}
export interface $C extends Marked {
  extra?: int;
}
export class $C extends RefCounted {
  a: int = 1;
  run(): unknown {
    const before = [this.mark == null, this.extra == null];
    this.mark = 'x';
    this.extra = 5;
    return [before, this.mark, this.extra];
  }
}
`,
        },
        adds_a_method: {
          status: 'refused',
          by: 'converter',
          says: '`go()` is only declared in the interface',
          js: false,
          file: `
export interface $C {
  go(): int;
}
export class $C extends RefCounted {
  run(): unknown {
    return this.go();
  }
}
`,
        },
        adds_a_member: {
          file: `
export interface $C {
  extra: int;
}
export class $C extends RefCounted {
  a: int = 1;
  run(): unknown {
    return this.a;
  }
}
`,
        },
      },
    },
    cl_ts_class_as_type: {
      name: 'Structural typing: a class as a type for objects of another class',
      note: 'Take an interface instead of the class.',
      cases: {
        same_shape: {
          status: 'fails',
          says: 'is not a subclass of the expected argument class',
          why: 'an instance of another class with the same members is not accepted',
          ...inner(
            'export class A extends RefCounted {\n  v: int = 1;\n}\nexport class B extends RefCounted {\n  v: int = 2;\n}',
            'const f = (a: $C.A): int => a.v;\nreturn f(new $C.B());',
          ),
        },
        object_literal: {
          ...inner(
            'export class A extends RefCounted {\n  v: int = 1;\n}',
            'const f = (a: { v: int }): int => a.v;\nreturn [f(new $C.A()), f({ v: 2 })];',
          ),
        },
      },
    },
  },
};
