import type { Area } from '../feature.ts';
import { inner } from './classes-source.ts';

export const classesPrivate: Area = {
  title: 'Classes: private members',
  section: 'syntax',
  features: {
    cl_private_field: {
      name: 'Private fields, `#x`',
      note: 'Use the `private` keyword of TypeScript.',
      test262: [
        'class-fields-private',
        'class-static-fields-private',
        'nonextensible-applies-to-private',
      ],
      cases: {
        basic: {
          status: 'refused',
          by: 'godot',
          says: 'Expected variable name after "var"',
          run: 'this.#n += 2;\nreturn this.#n;',
          members: '  #n: int = 1;',
        },
        of_another_object: {
          status: 'refused',
          by: 'godot',
          says: 'Expected variable name after "var"',
          run: 'return this.same(new $C());',
          members:
            '  #n: int = 1;\n  same(o: $C): boolean {\n    return this.#n === o.#n;\n  }',
        },
        declared_only: {
          status: 'refused',
          by: 'godot',
          says: 'Expected variable name after "var"',
          run: 'return this.n;',
          members:
            '  #secret: int = 1;\n  n: int = 2;\n  read(): int {\n    return this.#secret;\n  }',
        },
        same_name_in_parent_and_child: {
          status: 'refused',
          by: 'godot',
          says: 'Expected variable name after "var"',
          ...inner(
            'export class A extends RefCounted {\n  #n: int = 1;\n  a(): int {\n    return this.#n;\n  }\n}\nexport class B extends A {\n  #n: int = 2;\n  b(): int {\n    return this.#n;\n  }\n}',
            'const b = new $C.B();\nreturn [b.a(), b.b()];',
          ),
        },
        static_field: {
          status: 'refused',
          by: 'godot',
          says: 'Expected variable name after "var"',
          run: 'return $C.#n;',
          members: '  static #n: int = 1;',
        },
      },
    },
    cl_private_method: {
      name: 'Private methods and accessors, `#m() {}`',
      note: 'Use the `private` keyword of TypeScript.',
      test262: ['class-methods-private', 'class-static-methods-private'],
      cases: {
        method: {
          status: 'refused',
          by: 'godot',
          says: 'Expected function name after "func"',
          run: 'return this.#go(2);',
          members: '  #go(n: int): int {\n    return n * 2;\n  }',
        },
        getter: {
          status: 'refused',
          by: 'converter',
          says: 'Accessor names must be plain identifiers',
          run: 'return this.#v;',
          members: '  get #v(): int {\n    return 3;\n  }',
        },
        static_method: {
          status: 'refused',
          by: 'godot',
          says: 'Expected function name after "func"',
          run: 'return $C.#go();',
          members: '  static #go(): int {\n    return 2;\n  }',
        },
      },
    },
    cl_private_in: {
      name: '`#x in object`',
      note: 'Use `instanceof`.',
      test262: ['class-fields-private-in'],
      cases: {
        basic: {
          status: 'refused',
          by: 'converter',
          says: 'Unsupported expression: PrivateIdentifier',
          run: 'return [$C.is(this), $C.is(new RefCounted())];',
          members:
            '  #brand: boolean = true;\n  static is(o: RefCounted): boolean {\n    return #brand in o;\n  }',
        },
      },
    },
  },
};
