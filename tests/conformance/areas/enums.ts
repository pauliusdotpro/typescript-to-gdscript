import type { Area } from '../feature.ts';
import { inner } from './classes-source.ts';
import { enumUses, inNamespace } from './enums-traps.ts';

export const enums: Area = {
  title: 'Enums',
  section: 'types',
  features: {
    cl_enum_numeric: {
      name: 'Numeric enums',
      cases: {
        counts_up: {
          ...inner(
            'export enum E { A, B, C = 10, D, E = -3, F }',
            'return [$C.E.A, $C.E.B, $C.E.C, $C.E.D, $C.E.E, $C.E.F];',
          ),
        },
        as_a_field_and_parameter: {
          ...inner(
            'export enum Tint { RED, GREEN, BLUE }',
            'const f = (c: $C.Tint = $C.Tint.BLUE): int => c + 1;\nthis.color = $C.Tint.GREEN;\nreturn [this.color, f(), f(this.color)];',
            '  color: $C.Tint = $C.Tint.RED;',
          ),
        },
        compared: {
          ...inner(
            'export enum E { A, B, C }',
            'const e: $C.E = this.pick();\nreturn [e === $C.E.B, e > $C.E.A, e !== $C.E.C, e ? 1 : 0];',
            '  pick(): $C.E {\n    return $C.E.B;\n  }',
          ),
        },
        changed: {
          ...inner(
            'export enum E { A, B, C }',
            'let e: $C.E = $C.E.A;\ne++;\ne += 1;\nreturn [e, e === $C.E.C, ($C.E.C + 1) % 3];',
          ),
        },
        division: {
          ...inner('export enum E { A = 1, B = 3 }', 'return $C.E.B / 2;'),
        },
        number_that_is_no_member: {
          ...inner(
            'export enum E { A = 1, B }',
            'const n: int = 7;\nconst e = n as $C.E;\nreturn e;',
          ),
        },
        quoted_names: {
          status: 'refused',
          by: 'godot',
          says: 'Expected identifier for enum key',
          ...inner(
            "export enum E { 'A', 'B' = 4 }",
            'return [$C.E.A, $C.E.B];',
          ),
        },
        name_with_a_dash: {
          status: 'refused',
          by: 'godot',
          says: 'Expected identifier for enum key',
          ...inner("export enum E { 'a-b' = 4 }", "return $C.E['a-b'];"),
        },
        member_in_quotes_access: {
          ...inner('export enum E { A = 1, B = 4 }', "return $C.E['B'];"),
        },
        other_literals: {
          ...inner(
            'export enum E { HEX = 0x1f, BIN = 0b101, BIG = 1_000 }',
            'return [$C.E.HEX, $C.E.BIN, $C.E.BIG];',
          ),
        },
        octal: {
          ...inner('export enum E { OCT = 0o17 }', 'return $C.E.OCT;'),
        },
        fraction: {
          status: 'refused',
          by: 'converter',
          says: 'Enum member "HALF" is 0.5, and GDScript enums only hold whole',
          ...inner('export enum E { HALF = 0.5 }', 'return $C.E.HALF;'),
        },
        trailing_comma_and_empty: {
          ...inner(
            'export enum E { A, B, }\nexport enum None {}',
            'return $C.E.B;',
          ),
        },
        gdscript_word_as_name: {
          status: 'refused',
          by: 'godot',
          says: 'Expected identifier for enum key',
          ...inner('export enum E { pass, func }', 'return $C.E.func;'),
        },
        name_of_a_dictionary_method: {
          ...inner(
            'export enum E { size = 5, keys = 6 }',
            'return [$C.E.size, $C.E.keys];',
          ),
        },
        name_of_a_class_member: {
          ...inner(
            'export enum State { ON = 3 }',
            'return [$C.State.ON, this.state];',
            '  state: int = 1;',
          ),
        },
        name_of_a_godot_type: {
          status: 'refused',
          by: 'godot',
          says: 'cannot have the same name as a builtin type',
          ...inner('export enum Color { RED = 2 }', 'return $C.Color.RED;'),
        },
        exponent: {
          ...inner('export enum E { EXP = 1e3 }', 'return $C.E.EXP;'),
        },
        unset_field: {
          status: 'differs',
          gives: false,
          doc: 'transform-rules: fields without an initializer',
          ...inner(
            'export enum E { A = 1, B = 2 }',
            'return this.e == null;',
            '  e!: $C.E;',
          ),
        },
        ...enumUses(inNamespace('export enum E { A = 3, B }')),
      },
    },
    cl_enum_computed: {
      name: 'Computed enum members',
      note: 'Write whole numbers.',
      cases: {
        flags: {
          ...inner(
            'export enum F { NONE, A = 1 << 0, B = 1 << 1, C = 1 << 2, AB = A | B, NOT_A = ~A & 7 }',
            'let f: $C.F = $C.F.A;\nf |= $C.F.C;\nreturn [f, (f & $C.F.B) !== 0, (f & $C.F.C) !== 0, $C.F.AB, $C.F.NOT_A];',
          ),
        },
        own_member_with_its_enum: {
          ...inner('export enum E { A = 2, B = E.A + 5 }', 'return $C.E.B;'),
        },
        other_enum: {
          ...inner(
            'export enum E { A = 2 }\nexport enum G { X = E.A * 10, Y }',
            'return [$C.G.X, $C.G.Y];',
          ),
        },
        division: {
          status: 'refused',
          by: 'converter',
          says: 'Enum member "HALF" is 3.5, and GDScript enums only hold whole',
          ...inner('export enum E { HALF = 7 / 2 }', 'return $C.E.HALF;'),
        },
        shift_into_the_sign: {
          ...inner('export enum E { TOP = 1 << 31 }', 'return $C.E.TOP;'),
        },
        imported_constant: {
          js: false,
          expect: [41, 42],
          file: `
import { BASE } from './cl_enum_base';
export class $C extends RefCounted {
  run(): unknown {
    return [$C.E.A, $C.E.B];
  }
}
export namespace $C {
  export enum E { A = BASE + 1, B }
}
`,
          files: { cl_enum_base: 'export const BASE = 40;\n' },
        },
        constant_of_the_namespace: {
          ...inner(
            'export const BASE = 40;\nexport enum E { A = BASE + 1, B }',
            'return [$C.E.A, $C.E.B];',
          ),
        },
        function_call: {
          ...inner(
            'export enum E { A = absi(-4), B = 9 }',
            'return [$C.E.A, $C.E.B];',
          ),
        },
        length_of_a_string: {
          ...inner("export enum E { A = 'abc'.length }", 'return $C.E.A;'),
          js: false,
          expect: 3,
          status: 'refused',
          by: 'converter',
          says: 'is the method itself, not its result. Write',
        },
        ...enumUses(inNamespace('export enum E { A = 1 | 2, B = 1 << 2 }')),
      },
    },
    cl_enum_string: {
      name: 'String enums',
      note: "Use a union such as `'a' | 'b'`, or string constants.",
      cases: {
        basic: {
          status: 'refused',
          by: 'converter',
          says: 'has a string value',
          ...inner(
            "export enum Kind { SWORD = 'sword', BOW = 'bow' }",
            'return [$C.Kind.SWORD, $C.Kind.BOW];',
          ),
        },
        template: {
          status: 'refused',
          by: 'converter',
          says: 'has a string value',
          ...inner(
            "export enum Kind { A = 'a', B = `${A}-b` }",
            'return $C.Kind.B;',
          ),
        },
      },
    },
    cl_enum_mixed: {
      name: 'Enums with numbers and strings',
      note: 'Use constants.',
      cases: {
        basic: {
          status: 'refused',
          by: 'converter',
          says: 'has a string value',
          ...inner(
            "export enum Mixed { NO = 0, YES = 'yes' }",
            'return [$C.Mixed.NO, $C.Mixed.YES];',
          ),
        },
      },
    },
    cl_enum_const: {
      name: '`const enum`',
      cases: {
        basic: {
          ...inner(
            'export const enum K { A, B = 5, C }',
            'const k: $C.K = $C.K.C;\nreturn [$C.K.A, $C.K.B, k];',
          ),
        },
        from_a_module: {
          run: 'return [K.A, K.B];',
          top: "import { K } from './cl_enum_const_mod';",
          files: { cl_enum_const_mod: 'export const enum K { A = 2, B }\n' },
        },
        ...enumUses(inNamespace('export const enum E { A = 3, B }')),
      },
    },
    cl_enum_declare: {
      name: '`declare enum`',
      note: 'It only names an enum that Godot or an addon has.',
      cases: {
        of_godot: {
          status: 'refused',
          by: 'godot',
          says: 'Could not find type "MyKey"',
          file: `
declare enum MyKey { KEY_A = 65 }
export class $C extends RefCounted {
  run(): unknown {
    const k: MyKey = 65;
    return k + 1;
  }
}
`,
        },
        const_one: {
          js: false,
          status: 'refused',
          by: 'godot',
          says: 'MyKey',
          file: `
declare const enum MyKey { A = 65 }
export class $C extends RefCounted {
  run(): unknown {
    return MyKey.A;
  }
}
`,
        },
      },
    },
    cl_enum_merge: {
      name: 'Two enums with one name',
      note: 'Write all members in one enum.',
      cases: {
        basic: {
          status: 'refused',
          by: 'godot',
          says: 'has the same name as a previously declared enum',
          ...inner(
            'export enum E { A }\nexport enum E { B = 1 }',
            'return [$C.E.A, $C.E.B];',
          ),
        },
      },
    },
  },
};
