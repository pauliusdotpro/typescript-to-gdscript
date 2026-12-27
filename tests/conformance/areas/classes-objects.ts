import type { Area } from '../feature.ts';
import { inner } from './classes-source.ts';

export const classesObjects: Area = {
  title: 'Classes: instances at runtime',
  section: 'syntax',
  features: {
    cl_new_target: {
      name: '`new.target`',
      test262: ['new.target'],
      cases: {
        in_a_constructor: {
          status: 'refused',
          by: 'converter',
          says: 'Unsupported expression: MetaProperty',
          ...inner(
            'export class A extends RefCounted {\n  direct: boolean = false;\n  constructor() {\n    this.direct = new.target === $C.A;\n  }\n}\nexport class B extends A {}',
            'return [new $C.A().direct, new $C.B().direct];',
          ),
          js: false,
          expect: [true, false],
        },
        in_a_method: {
          status: 'refused',
          by: 'converter',
          says: 'Unsupported expression: MetaProperty',
          run: 'return this.go() == null;',
          members: '  go(): unknown {\n    return new.target;\n  }',
        },
      },
    },
    cl_to_string: {
      name: '`toString()` of a class',
      note: 'Name the method `_to_string`.',
      cases: {
        in_a_template: {
          status: 'refused',
          by: 'converter',
          says: 'Godot never calls `toString()`',
          ...inner(
            "export class T extends RefCounted {\n  toString(): string {\n    return 'custom';\n  }\n}",
            "const t = new $C.T();\nreturn `<${t}>` === '<custom>';",
          ),
        },
        called: {
          status: 'refused',
          by: 'converter',
          says: 'Godot never calls `toString()`',
          run: 'return this.toString();',
          members: "  toString(): string {\n    return 'custom';\n  }",
        },
        with_str: {
          status: 'refused',
          by: 'converter',
          says: 'Godot never calls `toString()`',
          ...inner(
            "export class T extends RefCounted {\n  toString(): string {\n    return 'custom';\n  }\n}",
            "return str(new $C.T()) === 'custom';",
          ),
        },
        in_a_list: {
          status: 'refused',
          by: 'converter',
          says: 'Godot never calls `toString()`',
          ...inner(
            "export class T extends RefCounted {\n  toString(): string {\n    return 'custom';\n  }\n}",
            "const list = [new $C.T()];\nreturn str(list[0]) === 'custom';",
          ),
        },
        default_text: {
          status: 'differs',
          gives: false,
          doc: 'caveats: Text of a value',
          run: "return `${this}` === '[object Object]';",
        },
        godot_method: {
          ...inner(
            "export class T extends RefCounted {\n  _to_string(): string {\n    return 'custom';\n  }\n}",
            'return `<${new $C.T()}>`;',
          ),
          js: false,
          expect: '<custom>',
        },
      },
    },
    cl_value_of: {
      name: 'Objects as numbers: `valueOf()` and `[Symbol.toPrimitive]()` of a class',
      note: 'Call the method yourself.',
      test262: ['Symbol.toPrimitive'],
      cases: {
        in_arithmetic: {
          status: 'fails',
          says: "Invalid operands 'Object' and 'int'",
          why: "an object can't be used as a number",
          ...inner(
            'export class Money extends RefCounted {\n  valueOf(): int {\n    return 4;\n  }\n}',
            'const m: any = new $C.Money();\nreturn m + 1;',
          ),
        },
        called: {
          run: 'return this.valueOf() + 1;',
          members: '  valueOf(): int {\n    return 4;\n  }',
        },
        compared: {
          status: 'fails',
          says: "Invalid operands 'Object' and 'Object'",
          why: "an object can't be used as a number",
          ...inner(
            'export class Money extends RefCounted {\n  n: int = 0;\n  valueOf(): int {\n    return this.n;\n  }\n}',
            'const a = new $C.Money();\nconst b = new $C.Money();\nb.n = 3;\nreturn a < b;',
          ),
        },
        symbol_to_primitive: {
          status: 'refused',
          by: 'godot',
          says: 'Expected function name after "func"',
          ...inner(
            'export class Money extends RefCounted {\n  [Symbol.toPrimitive](): int {\n    return 4;\n  }\n}',
            'const m: any = new $C.Money();\nreturn m + 1;',
          ),
        },
      },
    },
  },
};
