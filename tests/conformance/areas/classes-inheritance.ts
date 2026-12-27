import type { Area } from '../feature.ts';
import { valuesThrough } from './classes-traps.ts';
import { inner } from './classes-source.ts';

export const classesInheritance: Area = {
  title: 'Classes: constructors and inheritance',
  section: 'syntax',
  features: {
    cl_constructor: {
      name: '`constructor`',
      note: 'Leave out `super()` directly under a Godot class.',
      cases: {
        parameters: {
          ...inner(
            `
export class P extends RefCounted {
  sum: float = 0;
  constructor(a: int, b: float = 0.5, c: int = a + 1) {
    this.sum = a + b + c;
  }
}`,
            'return [new $C.P(1).sum, new $C.P(1, 2).sum, new $C.P(1, 2, 3).sum];',
          ),
          js: false,
          expect: [3.5, 5, 6],
        },
        rest_parameter: {
          ...inner(
            `
export class P extends RefCounted {
  n: int = 0;
  constructor(first: int, ...rest: int[]) {
    this.n = first * 10 + rest.size();
  }
}`,
            'return [new $C.P(1).n, new $C.P(1, 5, 6).n];',
          ),
          js: false,
          expect: [10, 12],
        },
        argument_order: {
          ...inner(
            `
export class P extends RefCounted {
  a: int = 0;
  b: int = 0;
  constructor(a: int, b: int) {
    this.a = a;
    this.b = b;
  }
}`,
            'const p = new $C.P(this.next(), this.next());\nreturn [p.a, p.b, this.n];',
            'n: int = 0;\n  next(): int {\n    this.n += 1;\n    return this.n;\n  }',
          ),
          js: false,
          expect: [1, 2, 2],
        },
        early_return: {
          ...inner(
            `
export class P extends RefCounted {
  v: int = 0;
  constructor(stop: boolean) {
    this.v = 1;
    if (stop) return;
    this.v = 2;
  }
}`,
            'return [new $C.P(true).v, new $C.P(false).v];',
          ),
          js: false,
          expect: [1, 2],
        },
        returns_another_object: {
          status: 'refused',
          by: 'godot',
          says: 'Constructor cannot return a value',
          ...inner(
            `
export class P extends RefCounted {
  static one: P | null = null;
  constructor() {
    if ($C.P.one != null) return $C.P.one;
    $C.P.one = this;
  }
}`,
            'return new $C.P() === new $C.P();',
          ),
          js: false,
          expect: true,
        },
        nested_new: {
          ...inner(
            `
export class N extends RefCounted {
  next: N | null;
  constructor(next: N | null = null) {
    this.next = next;
  }
}`,
            'const list = new $C.N(new $C.N(new $C.N()));\nreturn [list.next!.next!.next === null, list.next !== null];',
          ),
          js: false,
          expect: [true, true],
        },
        without_parentheses: {
          ...inner(
            'export class P extends RefCounted {\n  v: int = 3;\n}',
            'const p = new $C.P;\nreturn p.v;',
          ),
        },
        closure_over_parameter: {
          ...inner(
            `
export class P extends RefCounted {
  get_n: () => int;
  constructor(n: int) {
    this.get_n = () => n;
  }
}`,
            'const a = new $C.P(1);\nconst b = new $C.P(2);\nreturn [a.get_n(), b.get_n()];',
          ),
          js: false,
          expect: [1, 2],
        },
        ...valuesThrough('constructor', (type, value, read) => ({
          ...inner(
            `export class A extends RefCounted {\n  v: ${type};\n  constructor(v: ${type}) {\n    this.v = v;\n  }\n}`,
            `return ${read(`new $C.A(${value}).v`)};`,
          ),
          js: false,
        })),
        list_is_not_copied: {
          ...inner(
            'export class A extends RefCounted {\n  list: int[];\n  o: { n: int };\n  constructor(list: int[], o: { n: int }) {\n    this.list = list;\n    this.o = o;\n  }\n}',
            'const list: int[] = [1];\nconst o = { n: 1 };\nconst a = new $C.A(list, o);\nlist.append(2);\no.n = 5;\nreturn [a.list, a.o.n];',
          ),
          js: false,
          expect: [[1, 2], 5],
        },
        parameters_named_like_godot_names: {
          ...inner(
            'export class A extends RefCounted {\n  sum: int;\n  constructor(position: int, range: int, script: int) {\n    this.sum = position * 100 + range * 10 + script;\n  }\n}',
            'return new $C.A(1, 2, 3).sum;',
          ),
          js: false,
          expect: 123,
        },
      },
    },
    cl_extends: {
      name: '`extends`',
      cases: {
        inherits_members: {
          ...inner(
            `
export class A extends RefCounted {
  hp: int = 5;
  hit(n: int): int {
    this.hp -= n;
    return this.hp;
  }
}
export class B extends A {
  armor: int = 1;
}`,
            'const b = new $C.B();\nreturn [b.hit(2), b.hp, b.armor];',
          ),
        },
        three_levels: {
          ...inner(
            `
export class A extends RefCounted {
  who(): string {
    return 'A';
  }
  hello(): string {
    return 'I am ' + this.who();
  }
}
export class B extends A {}
export class C extends B {
  who(): string {
    return 'C' + super.who();
  }
}`,
            'return [new $C.A().hello(), new $C.B().hello(), new $C.C().hello()];',
          ),
        },
        inherited_constructor: {
          ...inner(
            `
export class A extends RefCounted {
  x: int = 0;
  constructor(x: int) {
    this.x = x;
  }
}
export class B extends A {}
export class C extends B {
  y: int = 2;
}`,
            'return [new $C.B(4).x, new $C.C(5).x, new $C.C(6).y];',
          ),
          js: false,
          expect: [4, 5, 2],
        },
        parent_and_child_import_the_same_module: {
          run: 'return [this.a(), half(5)];',
          top: "import { half } from './cl_ext_util';\nimport { $C_Parent } from './cl_ext_parent';",
          base: '$C_Parent',
          files: {
            cl_ext_util:
              'export function half(n: float): float {\n  return n / 2;\n}\n',
            cl_ext_parent: `
import { half } from './cl_ext_util';
export class $C_Parent extends RefCounted {
  a(): float {
    return half(3);
  }
}
`,
          },
        },
        parent_and_child_import_the_same_class: {
          run: 'return this.a() + new _ClExt2Tag().v;',
          top: "import { _ClExt2Tag } from './cl_ext2_tag';\nimport { $C_Parent } from './cl_ext2_parent';",
          base: '$C_Parent',
          files: {
            cl_ext2_tag:
              "export class _ClExt2Tag extends RefCounted {\n  v: string = 't';\n}\n",
            cl_ext2_parent: `
import { _ClExt2Tag } from './cl_ext2_tag';
export class $C_Parent extends RefCounted {
  a(): string {
    return new _ClExt2Tag().v;
  }
}
`,
          },
        },
        instanceof_over_the_hierarchy: {
          ...inner(
            'export class A extends RefCounted {}\nexport class B extends A {}\nexport class C extends A {}',
            'const b: RefCounted = new $C.B();\nconst a: RefCounted = new $C.A();\nreturn [b instanceof $C.A, b instanceof $C.B, b instanceof $C.C, b instanceof RefCounted, a instanceof $C.B];',
          ),
        },
        ...valuesThrough('extends', (type, value, read) => ({
          ...inner(
            `export class A extends RefCounted {\n  v!: ${type};\n}\nexport class B extends A {}`,
            `const b = new $C.B();\nb.v = ${value};\nreturn ${read('b.v')};`,
          ),
        })),
        field_changed_by_both: {
          ...inner(
            'export class A extends RefCounted {\n  list: int[] = [];\n  n: float = 1;\n  a(): void {\n    this.list.append(1);\n    this.n /= 2;\n  }\n}\nexport class B extends A {\n  b(): void {\n    this.list.append(2);\n    this.n /= 2;\n    this.a();\n  }\n}',
            'const b = new $C.B();\nconst a: $C.A = b;\nb.b();\na.a();\nreturn [b.list, a.n, new $C.B().list];',
          ),
        },
      },
    },
    cl_extends_expression: {
      name: '`extends` with an expression',
      note: 'Name the base class itself.',
      cases: {
        call: {
          status: 'refused',
          by: 'godot',
          says: 'extends',
          run: 'return this.v;',
          top: "import { pick } from './cl_ext_pick';",
          base: 'pick()',
          files: {
            cl_ext_pick: `
import { $C_Base } from './cl_ext_picked';
export function pick(): typeof $C_Base {
  return $C_Base;
}
`,
            cl_ext_picked:
              'export class $C_Base extends RefCounted {\n  v: int = 3;\n}\n',
          },
        },
        call_of_static: {
          status: 'refused',
          by: 'godot',
          says: 'Expected function name after "func"',
          ...inner(
            `
export class A extends RefCounted {
  v: int = 1;
  static self(): typeof A {
    return $C.A;
  }
}
export class B extends $C.A.self() {}`,
            'return new $C.B().v;',
          ),
        },
        parenthesized: {
          status: 'refused',
          by: 'godot',
          says: 'Expected superclass name after "extends"',
          ...inner(
            'export class A extends RefCounted {\n  v: int = 1;\n}\nexport class B extends (A) {}',
            'return new $C.B().v;',
          ),
        },
        conditional: {
          status: 'refused',
          by: 'godot',
          says: 'Expected superclass name after "extends"',
          ...inner(
            'export class A extends RefCounted {\n  v: int = 1;\n}\nexport class B extends (1 > 0 ? A : RefCounted) {}',
            'return new $C.B() instanceof $C.A;',
          ),
        },
        qualified: {
          ...inner(
            'export class A extends RefCounted {\n  v: int = 1;\n}\nexport class B extends $C.A {}',
            'return new $C.B().v;',
          ),
        },
        namespace_import: {
          status: 'refused',
          by: 'converter',
          says: 'Namespace imports',
          run: 'return new $C_Kid().v;',
          top: "import { $C_Kid } from './cl_ext_ns_kid';",
          files: {
            cl_ext_ns_base:
              'export class $C_Base extends RefCounted {\n  v: int = 8;\n}\n',
            cl_ext_ns_barrel: "export * from './cl_ext_ns_base';\n",
            cl_ext_ns_kid: `
import * as NS from './cl_ext_ns_barrel';
export class $C_Kid extends NS.$C_Base {}
`,
          },
        },
      },
    },
    cl_extends_null: {
      name: '`extends null`',
      cases: {
        static_member: {
          status: 'refused',
          by: 'godot',
          says: 'can be used after "extends", found "Nil"',
          ...inner(
            'export class A extends null {\n  static v: int = 3;\n}',
            'return $C.A.v;',
          ),
        },
      },
    },
    cl_mixin: {
      name: 'Mixins, a function that returns a class',
      note: 'Use a child node or a field that holds the shared part.',
      cases: {
        in_module: {
          status: 'refused',
          by: 'converter',
          says: 'Unsupported expression: ClassExpression',
          run: 'return this.tag;',
          top: "import { Named } from './cl_mixin_mod';",
          base: 'Named(RefCounted)',
          files: {
            cl_mixin_mod: `
export function Named(Base: new (...args: any[]) => RefCounted) {
  return class extends Base {
    tag: string = 'n';
  };
}
`,
          },
        },
        chained: {
          status: 'refused',
          by: 'converter',
          says: 'Unsupported expression: ClassExpression',
          run: 'return [this.tag, this.size];',
          top: "import { Named, Sized } from './cl_mixin_two';",
          base: 'Named(Sized(RefCounted))',
          files: {
            cl_mixin_two: `
type Ctor = new (...args: any[]) => RefCounted;
export function Named<T extends Ctor>(Base: T) {
  return class extends Base {
    tag: string = 'n';
  };
}
export function Sized<T extends Ctor>(Base: T) {
  return class extends Base {
    size: int = 2;
  };
}
`,
          },
        },
      },
    },
    cl_extends_builtin: {
      name: 'Extending `Array`, `Error` and other built-in classes',
      note: 'Keep the list in a field of your class.',
      cases: {
        array: {
          status: 'refused',
          by: 'typescript',
          says: "Type 'ArrayConstructor' is not a constructor function type",
          ...inner(
            'export class Stack extends Array {\n  extra: int = 4;\n}',
            'return new $C.Stack().extra;',
          ),
        },
        error: {
          status: 'refused',
          by: 'typescript',
          says: "Type 'typeof Error' is not a constructor function type",
          ...inner(
            'export class Oops extends Error {\n  code: int = 7;\n}',
            'return new $C.Oops().code;',
          ),
        },
      },
    },
  },
};
