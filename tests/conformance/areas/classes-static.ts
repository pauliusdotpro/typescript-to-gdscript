import type { Area } from '../feature.ts';
import { valuesThrough } from './classes-traps.ts';
import { inner } from './classes-source.ts';

export const classesStatic: Area = {
  title: 'Classes: static members',
  section: 'syntax',
  features: {
    cl_static_field: {
      name: 'Static fields',
      note: 'Write to a static field through the class that declares it.',
      test262: ['class-static-fields-public'],
      cases: {
        shared: {
          run: '$C.n += 2;\nnew $C().bump();\nthis.bump();\nreturn [$C.n, $C.n / 2];',
          members:
            '  static n: float = 1;\n  bump(): void {\n    $C.n += 1;\n  }',
        },
        initialized_in_order: {
          run: 'return [$C.a, $C.b, $C.list];',
          members:
            '  static a: int = 2;\n  static b: int = $C.a * 3;\n  static list: int[] = [$C.a, $C.b];',
        },
        this_in_initializer: {
          run: 'return $C.b;',
          members: '  static a: int = 2;\n  static b: int = this.a * 3;',
        },
        calls_a_static_method: {
          run: 'return [$C.a, $C.n];',
          members:
            '  static n: int = 5;\n  static a: int = $C.next();\n  static next(): int {\n    $C.n += 1;\n    return $C.n;\n  }',
        },
        arrow_function: {
          run: 'const f = $C.twice;\nreturn [$C.twice(4), f(5)];',
          members: '  static twice = (x: int): int => x * 2;',
        },
        without_initializer: {
          run: 'return $C.n == null;',
          members: '  static n: int | null;',
        },
        used_by_an_instance_field: {
          run: 'const a = new $C();\nconst b = new $C();\nreturn b.id - a.id;',
          members:
            '  static next_id: int = 0;\n  id: int = $C.take();\n  static take(): int {\n    $C.next_id += 1;\n    return $C.next_id;\n  }',
        },
        name_of_a_script_method: {
          status: 'refused',
          by: 'converter',
          says: 'every script has a member of that name',
          run: 'return $C.reload;',
          members: '  static reload: int = 3;',
        },
        used_in_static_order_across_classes: {
          ...inner(
            'export class A extends RefCounted {\n  static v: int = 3;\n}\nexport class B extends RefCounted {\n  static w: int = $C.A.v + 1;\n}',
            'return $C.B.w;',
          ),
        },
        ...valuesThrough('static_field', (type, value, read) => ({
          run: `return ${read('$C.v')};`,
          members: `  static v: ${type} = ${value};`,
        })),
        in_every_place: {
          run: 'const f = (n: int = $C.n): int => n + $C.n;\nawait null;\nconst before = f();\n$C.n += 1;\nreturn [before, f(), this.own, this.got, `${$C.n}`];',
          async: true,
          members:
            '  static n: int = 5;\n  own: int = $C.n;\n  get got(): int {\n    return $C.n;\n  }',
        },
      },
    },
    cl_static_method: {
      name: 'Static methods',
      note: 'Name the class instead of `this` when it has child classes.',
      cases: {
        factory: {
          run: 'return $C.make(3).v;',
          members:
            '  v: int = 0;\n  static make(v: int): $C {\n    const c = new $C();\n    c.v = v;\n    return c;\n  }',
        },
        this_is_the_class: {
          run: '$C.up();\n$C.up();\nreturn [$C.n, $C.read()()];',
          members:
            '  static n: int = 0;\n  static up(): void {\n    this.n += 1;\n  }\n  static read(): () => int {\n    return () => this.n * 10;\n  }',
        },
        as_a_value: {
          run: 'const f = $C.twice;\nreturn [f(2), [1, 2].map($C.twice)];',
          members: '  static twice(x: int): int {\n    return x * 2;\n  }',
        },
        same_name_as_an_instance_method: {
          status: 'refused',
          by: 'godot',
          says: 'has the same name as a previously declared function',
          run: 'return [$C.go(), this.go()];',
          members:
            "  static go(): string {\n    return 'static';\n  }\n  go(): string {\n    return 'instance';\n  }",
        },
        new_this: {
          run: 'return $C.make().v;',
          members:
            '  v: int = 8;\n  static make(): $C {\n    return new this();\n  }',
        },
        async_one: {
          run: 'return await $C.go(4);',
          async: true,
          members:
            '  static async go(n: int): Promise<int> {\n    await null;\n    return n + 1;\n  }',
        },
        ...valuesThrough('static_method', (type, value, read) => ({
          run: `return ${read(`$C.f(${value})`)};`,
          members: `  static f(x: ${type}): ${type} {\n    return x;\n  }`,
        })),
        in_every_place: {
          run: 'const f = (n: int = $C.one()): int => n + $C.one();\nawait null;\nreturn [f(), this.own, this.got, this.with_default(), $C.two];',
          async: true,
          members:
            '  static two: int = $C.one() + 1;\n  own: int = $C.one();\n  static one(): int {\n    return 1;\n  }\n  get got(): int {\n    return $C.one();\n  }\n  with_default(n: int = $C.one()): int {\n    return n;\n  }',
        },
      },
    },
    cl_static_inherited: {
      name: 'Inheriting static members',
      note: 'Name the class that declares the member.',
      cases: {
        method_through_child: {
          ...inner(
            "export class A extends RefCounted {\n  static hi(): string {\n    return 'hi';\n  }\n}\nexport class B extends A {}",
            'return $C.B.hi();',
          ),
        },
        method_replaced: {
          ...inner(
            "export class A extends RefCounted {\n  static tag(): string {\n    return 'A';\n  }\n}\nexport class B extends A {\n  static tag(): string {\n    return 'B';\n  }\n}",
            'return [$C.A.tag(), $C.B.tag()];',
          ),
        },
        field_read_through_child: {
          ...inner(
            'export class A extends RefCounted {\n  static n: int = 1;\n}\nexport class B extends A {}',
            '$C.A.n = 5;\nreturn $C.B.n;',
          ),
        },
        field_written_through_child: {
          status: 'refused',
          by: 'converter',
          says: '`n` is a static field of `A`. TypeScript gives `B` one of its own',
          ...inner(
            'export class A extends RefCounted {\n  static n: int = 1;\n}\nexport class B extends A {}',
            '$C.B.n = 5;\nreturn [$C.A.n, $C.B.n];',
          ),
        },
        field_added_to_through_this: {
          status: 'refused',
          by: 'converter',
          says: '`n` is a static field of `A`. TypeScript gives `B` one of its own',
          ...inner(
            'export class A extends RefCounted {\n  static n: int = 1;\n  static up(): void {\n    this.n += 1;\n  }\n}\nexport class B extends A {}',
            '$C.B.up();\n$C.B.up();\nreturn [$C.A.n, $C.B.n];',
          ),
        },
        list_shared_with_child: {
          ...inner(
            'export class A extends RefCounted {\n  static list: int[] = [];\n}\nexport class B extends A {}',
            '$C.B.list.append(1);\nreturn [$C.A.list, is_same($C.A.list, $C.B.list)];',
          ),
        },
        field_redeclared: {
          status: 'refused',
          by: 'godot',
          says: 'already exists in parent class',
          ...inner(
            'export class A extends RefCounted {\n  static n: int = 1;\n}\nexport class B extends A {\n  static n: int = 2;\n}',
            'return [$C.A.n, $C.B.n];',
          ),
        },
        this_calls_the_method_of_the_child: {
          status: 'refused',
          by: 'converter',
          says: 'in a static member is the class it was called on',
          ...inner(
            "export class A extends RefCounted {\n  static tag(): string {\n    return 'A';\n  }\n  static label(): string {\n    return this.tag();\n  }\n}\nexport class B extends A {\n  static tag(): string {\n    return 'B';\n  }\n}",
            'return $C.B.label();',
          ),
        },
        new_this_makes_the_child: {
          status: 'refused',
          by: 'converter',
          says: 'in a static member is the class it was called on',
          ...inner(
            'export class A extends RefCounted {\n  static make(): A {\n    return new this();\n  }\n}\nexport class B extends A {}',
            'return $C.B.make() instanceof $C.B;',
          ),
        },
        parent_named_in_an_instance_method: {
          ...inner(
            "export class A extends RefCounted {\n  static tag(): string {\n    return 'A';\n  }\n  m(): string {\n    return $C.A.tag();\n  }\n}\nexport class B extends A {\n  static tag(): string {\n    return 'B';\n  }\n}",
            'return new $C.B().m();',
          ),
        },
        class_without_a_godot_name: {
          run: 'return new _ClStatKid().m();',
          top: "import { _ClStatKid } from './cl_stat_kid';",
          files: {
            cl_stat_base:
              "export class _ClStatBase extends RefCounted {\n  static tag(): string {\n    return 'A';\n  }\n  m(): string {\n    return _ClStatBase.tag();\n  }\n}\n",
            cl_stat_kid:
              "import { _ClStatBase } from './cl_stat_base';\nexport class _ClStatKid extends _ClStatBase {\n  static tag(): string {\n    return 'B';\n  }\n}\n",
          },
        },
        class_without_a_godot_name_static_this: {
          run: 'return _ClStat2Kid.label();',
          top: "import { _ClStat2Kid } from './cl_stat2_kid';",
          files: {
            cl_stat2_base:
              "export class _ClStat2Base extends RefCounted {\n  static tag(): string {\n    return 'A';\n  }\n  static label(): string {\n    return _ClStat2Base.tag();\n  }\n}\n",
            cl_stat2_kid:
              "import { _ClStat2Base } from './cl_stat2_base';\nexport class _ClStat2Kid extends _ClStat2Base {\n  static tag(): string {\n    return 'B';\n  }\n}\n",
          },
        },
        ...valuesThrough('static_inherited', (type, value, read) => ({
          ...inner(
            `export class A extends RefCounted {\n  static f(x: ${type}): ${type} {\n    return x;\n  }\n}\nexport class B extends A {}`,
            `return ${read(`$C.B.f(${value})`)};`,
          ),
        })),
        called_from_a_method_of_the_child: {
          ...inner(
            'export class A extends RefCounted {\n  static n: int = 1;\n  static next(): int {\n    $C.A.n += 1;\n    return $C.A.n;\n  }\n}\nexport class B extends A {\n  own: int = $C.B.next();\n  go(): int[] {\n    const f = () => $C.B.next();\n    return [this.own, f(), $C.B.n];\n  }\n}',
            'return new $C.B().go();',
          ),
        },
      },
    },
    cl_static_block: {
      name: 'Static blocks, `static {}`',
      note: 'Write a method `static _static_init()`; it runs after all static fields are set.',
      test262: ['class-static-block'],
      cases: {
        basic: {
          status: 'refused',
          by: 'converter',
          says: 'Static blocks are not supported',
          run: 'return $C.list;',
          members:
            '  static list: int[] = [];\n  static {\n    for (const i of range(3)) this.list.append(i);\n  }',
        },
        between_fields: {
          status: 'refused',
          by: 'converter',
          says: 'Static blocks are not supported',
          run: 'return $C.b;',
          members:
            '  static a: int = 1;\n  static {\n    this.a = 5;\n  }\n  static b: int = $C.a;',
        },
        empty: {
          status: 'refused',
          by: 'converter',
          says: 'Static blocks are not supported',
          run: 'return 1;',
          members: '  static {}',
        },
      },
    },
  },
};
