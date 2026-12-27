import type { Area } from '../feature.ts';
import { valuesThrough, IN_AN_OBJECT, IN_A_CONSTANT } from './classes-traps.ts';
import { inner } from './classes-source.ts';

export const namespaces: Area = {
  title: 'Namespaces',
  section: 'types',
  features: {
    cl_ns_constants: {
      name: 'Constants in the namespace of a class',
      note: 'Write `export` in front of each one.',
      cases: {
        kinds: {
          ...inner(
            "export const MAX = 10;\nexport const NAME = 'n' + 'm';\nexport const LIST = [1, 2];\nexport const MAP = { a: 1 };",
            'return [$C.MAX, $C.NAME, $C.LIST[1], $C.MAP.a];',
          ),
        },
        list_changed_through_a_local: {
          ...inner(
            'export const LIST: int[][] = [[1], [2]];\nexport const TABLE: Record<string, int> = { a: 1 };',
            "const l = $C.LIST;\nl[0]!.append(5);\nfor (const row of $C.LIST) row.append(9);\n$C.TABLE['b'] = 2;\n$C.TABLE.a += 1;\nreturn [$C.LIST, $C.TABLE];",
          ),
        },
        list_changed_in_an_inner_class: {
          ...inner(
            `
export const LIST: int[] = [];
export const COUNT = 3;
export class A extends RefCounted {
  add(): int {
    LIST.append(COUNT);
    return LIST.size() + $C.LIST.size();
  }
}`,
            'const a = new $C.A();\na.add();\nreturn [a.add(), $C.LIST];',
          ),
        },
        list_changed_from_another_file: {
          run: 'return new _ClNsKeeper().go();',
          top: "import { _ClNsKeeper } from './cl_ns_keeper';",
          files: {
            cl_ns_keeper: `
import { fill } from './cl_ns_filler';
export class _ClNsKeeper extends RefCounted {
  go(): unknown {
    fill();
    return [_ClNsKeeper.NAMES, new _ClNsKeeper.Reader().first(), _ClNsKeeper.TWICE];
  }
}
export namespace _ClNsKeeper {
  export const NAMES: string[] = ['a'];
  export const TWICE = [NAMES, NAMES];
  export class Reader extends RefCounted {
    first(): string {
      return NAMES[0]! + str(NAMES.size());
    }
  }
}
`,
            cl_ns_filler:
              "import { _ClNsKeeper } from './cl_ns_keeper';\nexport function fill(): void {\n  _ClNsKeeper.NAMES.append('b');\n}\n",
          },
        },
        list_that_changes: {
          ...inner(
            'export const LIST: int[] = [1];',
            '$C.LIST.append(2);\nreturn $C.LIST.size();',
          ),
        },
        computed_by_a_call: {
          ...inner('export const N = absi(-3);', 'return $C.N;'),
        },
        new_object: {
          ...inner(
            'export class A extends RefCounted {\n  v: int = 4;\n}\nexport const ONE = new A();',
            'return $C.ONE.v;',
          ),
        },
        arrow_function: {
          ...inner(
            'export const twice = (n: int): int => n * 2;',
            'return $C.twice(4);',
          ),
        },
        shadowed_by_a_local: {
          ...inner(
            'export const MAX = 10;',
            'const MAX = 1;\nreturn [MAX, $C.MAX];',
          ),
        },
        division: {
          ...inner(
            'export const MAX = 10;\nexport const HALF = MAX / 4;',
            'return $C.HALF;',
          ),
        },
        without_export: {
          status: 'refused',
          by: 'converter',
          says: 'Namespace members must be `export`ed',
          ...inner(
            'const BASE = 4;\nexport const N = BASE + 1;',
            'return $C.N;',
          ),
        },
        ...valuesThrough(
          'ns_const',
          (type, value, read) => ({
            ...inner(
              `export const V: ${type} = ${value};`,
              `return ${read('$C.V')};`,
            ),
          }),
          IN_A_CONSTANT,
        ),
      },
    },
    cl_ns_variable: {
      name: 'Functions, `let` and statements in a namespace',
      note: 'Use static methods and static fields of the class.',
      cases: {
        function: {
          status: 'refused',
          by: 'converter',
          says: 'Namespace member not supported: FunctionDeclaration',
          ...inner(
            'export function twice(n: int): int {\n  return n * 2;\n}',
            'return $C.twice(3);',
          ),
        },
        basic: {
          status: 'refused',
          by: 'converter',
          says: 'File-scope `let` / `var` is not supported',
          ...inner(
            'export let count: int = 0;',
            '$C.count += 2;\nreturn $C.count;',
          ),
        },
        statement: {
          status: 'refused',
          by: 'converter',
          says: 'Namespace member not supported: ExpressionStatement',
          ...inner(
            'export const LIST: int[] = [];\nLIST.append(4);',
            'return $C.LIST;',
          ),
        },
      },
    },
    cl_ns_class: {
      name: 'Classes in the namespace of a class',
      cases: {
        nested_twice: {
          ...inner(
            'export class A extends RefCounted {\n  make(): A.B {\n    return new $C.A.B();\n  }\n}\nexport namespace A {\n  export const K = 5;\n  export class B extends RefCounted {\n    v: int = $C.A.K;\n  }\n}',
            'return [new $C.A().make().v, new $C.A.B().v, $C.A.K];',
          ),
        },
        reads_statics_of_the_outer_class: {
          ...inner(
            'export class A extends RefCounted {\n  up(): int {\n    $C.n += 1;\n    return $C.n;\n  }\n}',
            'return [new $C.A().up(), new $C.A().up(), $C.n];',
            'static n: int = 5;',
          ),
        },
        unqualified_names: {
          ...inner(
            'export const K = 3;\nexport class A extends RefCounted {\n  v: int = K;\n}\nexport class B extends A {\n  a: A = new A();\n}',
            'const b = new $C.B();\nreturn b.v + b.a.v;',
          ),
        },
        class_name_of_godot: {
          status: 'refused',
          by: 'godot',
          says: 'hides a native class',
          ...inner(
            'export class Timer extends RefCounted {\n  v: int = 3;\n}',
            'return new $C.Timer().v;',
          ),
        },
        dotted_name: {
          status: 'refused',
          by: 'converter',
          says: 'no qualified-name forms',
          file: `
export class $C extends RefCounted {
  run(): unknown {
    return $C.A.K + new $C.A().v;
  }
}
export namespace $C {
  export class A extends RefCounted {
    v: int = 1;
  }
}
export namespace $C.A {
  export const K = 5;
}
`,
        },
        uses_an_import: {
          file: `
import { twice, count, up } from './cl_ns_inner_mod';
export class $C extends RefCounted {
  run(): unknown {
    return new $C.A().go();
  }
}
export namespace $C {
  export class A extends RefCounted {
    n: int = twice(2);
    twice: int = 1;
    go(): int[] {
      up();
      return [this.n, this.twice, count];
    }
  }
}
`,
          files: {
            cl_ns_inner_mod:
              'export let count: int = 0;\nexport function up(): void {\n  count += 1;\n}\nexport function twice(n: int): int {\n  return n * 2;\n}\n',
          },
        },
        same_constant_in_parent_and_child: {
          status: 'refused',
          by: 'godot',
          says: 'already exists in parent class',
          file: `
import { $C_Parent } from './cl_ns_parent';
export class $C extends $C_Parent {
  run(): unknown {
    return [$C.SPEED, this.parent_speed()];
  }
}
export namespace $C {
  export const SPEED: int = 2;
}
`,
          files: {
            cl_ns_parent:
              'export class $C_Parent extends RefCounted {\n  parent_speed(): int {\n    return $C_Parent.SPEED;\n  }\n}\nexport namespace $C_Parent {\n  export const SPEED: int = 1;\n}\n',
          },
        },
        constant_of_the_parent: {
          file: `
import { $C_Parent } from './cl_ns_parent2';
export class $C extends $C_Parent {
  run(): unknown {
    return [$C.SPEED, $C.Mode.FAST, new $C.Part().v];
  }
}
`,
          files: {
            cl_ns_parent2:
              'export class $C_Parent extends RefCounted {}\nexport namespace $C_Parent {\n  export const SPEED: int = 1;\n  export enum Mode { SLOW, FAST }\n  export class Part extends RefCounted {\n    v: int = 3;\n  }\n}\n',
          },
        },
        ...valuesThrough('ns_class', (type, value, read) => ({
          ...inner(
            `export class A extends RefCounted {\n  v: ${type} = ${value};\n}`,
            `return ${read('new $C.A().v')};`,
          ),
        })),
      },
    },
    cl_ns_standalone: {
      name: 'Namespace without a class of its name',
      note: 'Put the functions in a file of their own and use `import * as Utils`.',
      cases: {
        in_a_class_file: {
          status: 'refused',
          by: 'converter',
          says: 'does not match the script class',
          file: `
namespace Utils {
  export const N = 3;
}
export class $C extends RefCounted {
  run(): unknown {
    return Utils.N;
  }
}
`,
        },
        in_a_module: {
          status: 'refused',
          by: 'converter',
          says: 'no `export class`',
          run: 'return Utils.twice(4);',
          top: "import { Utils } from './cl_ns_mod';",
          files: {
            cl_ns_mod:
              'export namespace Utils {\n  export function twice(n: int): int {\n    return n * 2;\n  }\n}\n',
          },
        },
        inside_the_class: {
          status: 'refused',
          by: 'converter',
          says: 'has no matching sibling class',
          ...inner(
            'export namespace Sizes {\n  export const BIG = 9;\n}',
            'return $C.Sizes.BIG;',
          ),
        },
        dotted_name: {
          status: 'refused',
          by: 'converter',
          says: 'has no matching sibling class',
          ...inner(
            'export namespace A.B {\n  export const N = 2;\n}',
            'return $C.A.B.N;',
          ),
        },
      },
    },
    cl_ns_merged: {
      name: 'Several namespaces with one name',
      cases: {
        constants: {
          file: `
export class $C extends RefCounted {
  run(): unknown {
    return [$C.A, $C.B, new $C.K().v];
  }
}
export namespace $C {
  export const A = 1;
}
export namespace $C {
  export const B = $C.A + 1;
  export class K extends RefCounted {
    v: int = 5;
  }
}
`,
        },
        before_the_class: {
          namespace: 'export const A = 1;',
          run: 'return $C.A;',
          js: false,
          expect: 1,
        },
        ...valuesThrough(
          'ns_merged',
          (type, value, read) => ({
            ...inner(
              `export const W = 1;\n}\nexport namespace $C {\n  export const V: ${type} = ${value};`,
              `return ${read('$C.V')};`,
            ),
          }),
          IN_A_CONSTANT,
        ),
      },
    },
    cl_ns_merged_with_function: {
      name: 'Namespace merged with a function',
      cases: {
        basic: {
          status: 'refused',
          by: 'converter',
          says: 'nothing else has a place there',
          run: 'return [make(), make.count];',
          top: "import { make } from './cl_ns_func';",
          files: {
            cl_ns_func:
              'export function make(): int {\n  return 3;\n}\nexport namespace make {\n  export const count = 7;\n}\n',
          },
        },
      },
    },
    cl_ns_merged_with_enum: {
      name: 'Namespace merged with an enum',
      cases: {
        basic: {
          status: 'refused',
          by: 'converter',
          says: 'has no matching sibling class',
          ...inner(
            'export enum E { A, B }\nexport namespace E {\n  export const LAST = 1;\n}',
            'return [$C.E.B, $C.E.LAST];',
          ),
        },
      },
    },
    cl_ns_types: {
      name: 'Types in a namespace',
      cases: {
        type_and_interface: {
          ...inner(
            'export type Hit = { damage: int };\nexport interface Unit {\n  hp: int;\n}',
            'const h: $C.Hit = { damage: 3 };\nconst u: $C.Unit = { hp: 5 };\nreturn u.hp - h.damage;',
          ),
        },
        only_types_inside: {
          status: 'refused',
          by: 'converter',
          says: 'has no matching sibling class',
          ...inner(
            'export namespace Deep {\n  export type Id = string;\n}',
            "const id: $C.Deep.Id = 'x';\nreturn id;",
          ),
        },
        ...valuesThrough(
          'ns_types',
          (type, value, read) => ({
            ...inner(
              `export type Hit = { v: ${type} };`,
              `const h: $C.Hit = { v: ${value} };\nreturn ${read('h.v')};`,
            ),
          }),
          IN_AN_OBJECT,
        ),
      },
    },
    cl_ns_alias: {
      name: '`import A = B.C`',
      note: 'Write the full name.',
      cases: {
        value: {
          status: 'refused',
          by: 'converter',
          says: 'ImportEqualsDeclaration',
          file: `
export class $C extends RefCounted {
  run(): unknown {
    return new Inner().v;
  }
}
export namespace $C {
  export class A extends RefCounted {
    v: int = 6;
  }
}
import Inner = $C.A;
`,
        },
        in_a_namespace: {
          status: 'refused',
          by: 'converter',
          says: 'ImportEqualsDeclaration',
          ...inner(
            'export class A extends RefCounted {\n  v: int = 6;\n}\nexport import M = A;',
            'return new $C.M().v;',
          ),
        },
        type_only: {
          status: 'refused',
          by: 'converter',
          says: 'ImportEqualsDeclaration',
          file: `
import Id = $C.Id;
export class $C extends RefCounted {
  run(): unknown {
    const id: Id = 'x';
    return id;
  }
}
export namespace $C {
  export type Id = string;
}
`,
        },
      },
    },
  },
};
