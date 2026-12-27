import type { Area } from '../feature.ts';
import { valuesThrough } from './classes-traps.ts';
import { inner } from './classes-source.ts';

export const classes: Area = {
  title: 'Classes',
  section: 'syntax',
  features: {
    cl_declaration: {
      name: 'Class declaration, `class A extends B {}`',
      note: 'Each file holds one `export class` that names its base class.',
      test262: ['class'],
      cases: {
        basic: {
          run: 'const other = new $C();\nother.hp -= 4;\nreturn [this.hp, other.hp, other !== this];',
          members: '  hp: int = 10;',
        },
        empty: {
          ...inner(
            'export class E extends RefCounted {}',
            'return [new $C.E() !== new $C.E(), new $C.E() instanceof $C.E];',
          ),
        },
        semicolons: {
          run: 'return this.a + this.b();',
          members: '  ;\n  a: int = 1;;\n  b(): int {\n    return 2;\n  };',
        },
        use_before_declaration: {
          ...inner(
            `
export class B extends RefCounted {
  make(): int {
    return new $C.A().v;
  }
}
export class A extends RefCounted {
  v: int = 7;
}`,
            'return new $C.B().make();',
          ),
        },
        base_declared_later_in_other_file: {
          run: 'return new $C_Kid().both();',
          top: "import { $C_Kid } from './cl_decl_kid';",
          files: {
            cl_decl_kid: `
import { $C_Top } from './cl_decl_top';
export class $C_Kid extends $C_Top {
  both(): int[] {
    return [this.v, this.w()];
  }
}
`,
            cl_decl_top: `
export class $C_Top extends RefCounted {
  v: int = 1;
  w(): int {
    return 2;
  }
}
`,
          },
        },
        compared_by_identity: {
          ...inner(
            'export class P extends RefCounted {\n  x: int = 1;\n}',
            'const a = new $C.P();\nconst b = a;\nreturn [a === b, a === new $C.P(), [a].has(new $C.P()), a !== new $C.P()];',
          ),
        },
        as_a_condition: {
          ...inner(
            'export class P extends RefCounted {}',
            'let p: $C.P | null = null;\nconst before = p ? 1 : 2;\np = new $C.P();\nreturn [before, p ? 1 : 2, !p];',
          ),
        },
        ...valuesThrough('object', (type, value, read) => ({
          ...inner(
            `export class A extends RefCounted {\n  v!: ${type};\n}`,
            `const a = new $C.A();\na.v = ${value};\nreturn ${read('a.v')};`,
          ),
        })),
      },
    },
    cl_no_extends: {
      name: 'Class without `extends`',
      note: 'Write `extends RefCounted`.',
      cases: {
        exported: {
          status: 'refused',
          by: 'converter',
          says: 'Class has no `extends` clause',
          file: `
export class $C {
  hp: int = 3;
  run(): unknown {
    return this.hp;
  }
}
`,
        },
        inner_class: {
          status: 'refused',
          by: 'converter',
          says: 'Class has no `extends` clause',
          ...inner(
            'export class A {\n  v: int = 2;\n}',
            'return new $C.A().v;',
          ),
        },
      },
    },
    cl_several_per_file: {
      name: 'Several classes in one file',
      note: 'Put the others in a namespace with the name of the class, or in files of their own.',
      cases: {
        exported: {
          status: 'refused',
          by: 'converter',
          says: 'Only one `export class` is allowed per file',
          file: `
export class $C extends RefCounted {
  run(): unknown {
    return new $C_Two().v;
  }
}
export class $C_Two extends RefCounted {
  v: int = 2;
}
`,
        },
        not_exported: {
          status: 'refused',
          by: 'converter',
          says: "File-scope class 'Helper' is not supported",
          file: `
class Helper extends RefCounted {
  v: int = 2;
}
export class $C extends RefCounted {
  run(): unknown {
    return new Helper().v;
  }
}
`,
        },
        in_module: {
          status: 'refused',
          by: 'converter',
          says: 'nothing else has a place there',
          run: 'return make();',
          top: "import { make } from './cl_several_mod';",
          files: {
            cl_several_mod: `
class Point extends RefCounted {
  x: int = 4;
}
export function make(): int {
  return new Point().x;
}
`,
          },
        },
      },
    },
    cl_local: {
      name: 'Class inside a function',
      note: 'Put it in the namespace of the class.',
      cases: {
        plain: {
          status: 'refused',
          by: 'converter',
          says: 'Unsupported statement: ClassDeclaration',
          run: `
class Local extends RefCounted {
  v: int = 3;
}
return new Local().v;`,
        },
        closure: {
          status: 'refused',
          by: 'converter',
          says: 'Unsupported statement: ClassDeclaration',
          run: `
const make = (n: int) => {
  class Local extends RefCounted {
    get(): int {
      return n;
    }
  }
  return new Local();
};
return [make(1).get(), make(2).get()];`,
        },
      },
    },
    cl_expression: {
      name: 'Class expression, `const A = class {}`',
      note: 'Declare the class in the namespace of the class.',
      cases: {
        unnamed: {
          status: 'refused',
          by: 'converter',
          says: 'Unsupported expression: ClassExpression',
          run: 'const A = class extends RefCounted {\n  v: int = 5;\n};\nreturn new A().v;',
        },
        named: {
          status: 'refused',
          by: 'converter',
          says: 'Unsupported expression: ClassExpression',
          run: `
const A = class Self extends RefCounted {
  copy(): RefCounted {
    return new Self();
  }
};
return new A().copy() instanceof A;`,
        },
        static_field: {
          status: 'refused',
          by: 'converter',
          says: 'is no longer supported',
          run: 'return new $C.Kind().v;',
          members:
            '  static Kind = class extends RefCounted {\n    v: int = 6;\n  };',
        },
        argument: {
          status: 'refused',
          by: 'converter',
          says: 'Unsupported expression: ClassExpression',
          run: 'const make = (C: new () => RefCounted) => new C();\nreturn make(class extends RefCounted {}) instanceof RefCounted;',
        },
      },
    },
    cl_as_value: {
      name: 'Classes as values',
      note: 'A type `new () => T` takes a class, as in TypeScript.',
      cases: {
        variable: {
          ...inner(
            'export class A extends RefCounted {\n  v: int = 5;\n}',
            'const K = $C.A;\nreturn new K().v;',
          ),
        },
        in_list: {
          ...inner(
            `
export class A extends RefCounted {
  id(): string {
    return 'a';
  }
}
export class B extends A {
  id(): string {
    return 'b';
  }
}`,
            `
const kinds: (new () => $C.A)[] = [$C.A, $C.B, $C.A];
const out: string[] = [];
for (const K of kinds) out.append(new K().id());
return out;`,
          ),
        },
        parameter: {
          ...inner(
            `
export class A extends RefCounted {
  n: int;
  constructor(n: int) {
    this.n = n;
  }
}`,
            'return [this.make($C.A, 2).n, this.make($C.A, 3).n];',
            'make(K: new (n: int) => $C.A, n: int): $C.A {\n    return new K(n * 2);\n  }',
          ),
          js: false,
          expect: [4, 6],
        },
        static_through_variable: {
          ...inner(
            'export class A extends RefCounted {\n  static n: int = 3;\n  static twice(): int {\n    return $C.A.n * 2;\n  }\n}',
            'const K = $C.A;\nK.n += 1;\nreturn [K.twice(), $C.A.n];',
          ),
        },
        equality: {
          ...inner(
            'export class A extends RefCounted {}\nexport class B extends RefCounted {}',
            'const K: unknown = $C.A;\nreturn [K === $C.A, K === $C.B];',
          ),
        },
        dictionary: {
          ...inner(
            'export class A extends RefCounted {\n  v: int = 1;\n}\nexport class B extends RefCounted {\n  v: int = 2;\n}',
            "const kinds = { a: $C.A, b: $C.B };\nreturn [new kinds.a().v, new kinds['b']().v];",
          ),
        },
        generic_factory: {
          ...inner(
            'export class A extends RefCounted {\n  v: int = 3;\n}',
            'return this.make($C.A).v;',
            'make<T>(K: new () => T): T {\n    return new K();\n  }',
          ),
        },
        typeof_class: {
          ...inner(
            'export class A extends RefCounted {\n  static v: int = 3;\n}\nexport class B extends A {}',
            'const f = (K: typeof $C.A): int => K.v + 1;\nreturn f($C.B);',
          ),
        },
        ...valuesThrough('class_value', (type, value, read) => ({
          ...inner(
            `export class A extends RefCounted {\n  v: ${type};\n  constructor(v: ${type}) {\n    this.v = v;\n  }\n}`,
            `const K: new (v: ${type}) => $C.A = $C.A;\nreturn ${read(`new K(${value}).v`)};`,
          ),
          js: false,
        })),
      },
    },
    cl_name_property: {
      name: '`name` of a class',
      cases: {
        own: {
          status: 'refused',
          by: 'typescript',
          says: "Property 'name' does not exist",
          run: 'return $C.name.length > 0;',
        },
      },
    },
  },
};
