import type { Area } from '../feature.ts';
import { inner } from './classes-source.ts';
import { enumUses, inModule, inNamespace } from './enums-traps.ts';

export const enumsUse: Area = {
  title: 'Enums: uses',
  section: 'types',
  features: {
    cl_enum_reverse: {
      name: 'Reverse mapping, `E[value]`',
      note: 'Use `E.find_key(int(value))`; when two names share a value, it gives the first.',
      cases: {
        basic: {
          status: 'refused',
          by: 'godot',
          says: 'Cannot get index "5"',
          ...inner('export enum E { A, B = 5 }', 'return $C.E[5];'),
        },
        by_variable: {
          status: 'refused',
          by: 'godot',
          says: 'can be used as index for type',
          ...inner(
            'export enum E { A, B = 5 }',
            'const e: $C.E = $C.E.B;\nreturn $C.E[e];',
          ),
        },
        untyped_value: {
          status: 'refused',
          by: 'godot',
          says: 'Cannot get index "5"',
          ...inner(
            'export enum E { A, B = 5 }',
            'const e: any = 5;\nreturn $C.E[e];',
          ),
        },
        name_to_value: {
          ...inner(
            'export enum E { A, B = 5 }',
            "const k: 'A' | 'B' = this.name_of();\nreturn $C.E[k];",
            "  name_of(): 'A' | 'B' {\n    return 'B';\n  }",
          ),
        },
      },
    },
    cl_enum_member_type: {
      name: 'Enum members as types',
      cases: {
        discriminated_union: {
          ...inner(
            'export enum Shape { CIRCLE, SQUARE }\nexport type Any = { kind: Shape.CIRCLE; r: int } | { kind: Shape.SQUARE; side: int };',
            'const area = (s: $C.Any): int => (s.kind === $C.Shape.CIRCLE ? s.r * 3 : s.side ** 2);\nreturn [area({ kind: $C.Shape.CIRCLE, r: 2 }), area({ kind: $C.Shape.SQUARE, side: 3 })];',
          ),
        },
        keyof_typeof: {
          ...inner(
            'export enum E { A, B }',
            "const k: keyof typeof $C.E = 'B';\nreturn k;",
          ),
        },
        template_type: {
          ...inner(
            'export enum E { A = 1, B = 2 }',
            "const k: `level-${$C.E}` = 'level-2';\nreturn k;",
          ),
        },
        float_member: {
          ...inner(
            'export enum Kind { A, B }\nexport type Item = { kind: Kind.A; r: float } | { kind: Kind.B; side: float };',
            'const items: $C.Item[] = [{ kind: $C.Kind.A, r: 3 }, { kind: $C.Kind.B, side: 5 }];\nconst out: float[] = [];\nfor (const i of items) out.append(i.kind === $C.Kind.A ? i.r / 2 : i.side / 2);\nreturn out;',
          ),
        },
        narrowed_from_json: {
          ...inner(
            'export enum Kind { A, B }\nexport type Item = { kind: Kind.A; r: float } | { kind: Kind.B; side: float };',
            'const i = JSON.parse_string(\'{"kind": 1, "side": 5}\') as $C.Item;\nreturn i.kind === $C.Kind.A ? i.r : i.side / 2;',
          ),
          js: false,
          expect: 2.5,
        },
        exhaustive_switch: {
          ...inner(
            'export enum E { A, B }',
            'return [this.v($C.E.A), this.v($C.E.B)];',
            '  v(e: $C.E): int {\n    switch (e) {\n      case $C.E.A:\n        return 1;\n      case $C.E.B:\n        return 2;\n    }\n  }',
          ),
        },
        unknown_value_in_a_switch: {
          ...inner(
            'export enum E { A = 1, B }',
            "const f = (e: $C.E): string => {\n  switch (e) {\n    case $C.E.A:\n    case $C.E.B:\n      return 'known';\n    default:\n      return 'other';\n  }\n};\nreturn [f($C.E.A), f($C.E.B), f(9 as $C.E)];",
          ),
        },
        divided: {
          ...inner(
            'export enum E { A = 3, B }',
            'const e: $C.E.A = $C.E.A;\nreturn e / 2;',
          ),
        },
        switch_on_json: {
          ...inner(
            'export enum Kind { A, B }\nexport type Item = { kind: Kind.A; r: float } | { kind: Kind.B; side: float };',
            'const i = JSON.parse_string(\'{"kind": 1, "side": 5}\') as $C.Item;\nswitch (i.kind) {\n  case $C.Kind.B:\n    return i.side;\n}\nreturn \'?\';',
          ),
          js: false,
          expect: 5,
        },
        wider_and_narrower: {
          ...inner(
            'export enum E { A = 1, B, C }',
            "const pick = (e: $C.E.A | $C.E.C): string => (e === $C.E.A ? 'a' : `${e}`);\nconst list: ($C.E.A | $C.E.C)[] = [$C.E.A, $C.E.C];\nreturn list.map(pick);",
          ),
        },
      },
    },
    cl_enum_key: {
      name: 'Enums as dictionary keys',
      cases: {
        record: {
          ...inner(
            'export enum E { A, B = 4 }',
            "const names: Record<$C.E, string> = { [$C.E.A]: 'a', [$C.E.B]: 'b' };\nconst e: $C.E = $C.E.B;\nreturn [names[$C.E.A], names[e]];",
          ),
        },
        written_later: {
          ...inner(
            'export enum E { A, B = 4 }',
            'const counts: Record<$C.E, int> = { [$C.E.A]: 0, [$C.E.B]: 0 };\ncounts[$C.E.B] += 2;\ncounts[$C.E.B] += 3;\nreturn [counts[$C.E.A], counts[$C.E.B], counts.size()];',
          ),
        },
        list_by_enum: {
          ...inner(
            'export enum E { A, B }',
            "const list = ['x', 'y'];\nreturn list[$C.E.B];",
          ),
        },
        number_key_in_the_literal: {
          ...inner(
            'export enum E { A = 1, B = 4 }',
            "const names: Record<$C.E, string> = { 1: 'a', 4: 'b' };\nreturn names[$C.E.B];",
          ),
        },
        missing_key: {
          ...inner(
            'export enum E { A, B }',
            "const names: Partial<Record<$C.E, string>> = { [$C.E.A]: 'a' };\nreturn [names[$C.E.B] == null, names[$C.E.A]];",
          ),
        },
        divided_value: {
          ...inner(
            'export enum E { A, B }',
            'const speed: Record<$C.E, float> = { [$C.E.A]: 3, [$C.E.B]: int(5) };\nspeed[$C.E.B] = 7;\nreturn [speed[$C.E.A] / 2, speed[$C.E.B] / 2];',
          ),
        },
        loop_over_keys: {
          ...inner(
            'export enum E { A = 1, B = 2 }',
            "const names: Record<$C.E, string> = { [$C.E.A]: 'a', [$C.E.B]: 'b' };\nconst out: string[] = [];\nfor (const k of names.keys()) out.append(`${k}` + names[k as $C.E]);\nreturn out;",
          ),
        },
        key_from_json: {
          ...inner(
            'export enum E { A = 1, B = 2 }',
            "const names: Record<$C.E, string> = { [$C.E.A]: 'a', [$C.E.B]: 'b' };\nconst o = JSON.parse_string('{\"e\": 2}') as { e: $C.E };\nreturn names[o.e] == null ? 'missing' : names[o.e];",
          ),
          js: false,
          expect: 'b',
        },
        read_from_a_plain_object: {
          ...inner(
            'export enum E { A = 1, B = 2 }',
            "const names = { [$C.E.A]: 'a', [$C.E.B]: 'b' };\nconst e: $C.E = $C.E.B;\nreturn [names[e], names[$C.E.A]];",
          ),
        },
      },
    },
    cl_enum_as_object: {
      name: 'An enum as an object',
      note: 'An enum is a dictionary from name to value: it has `keys()` and `values()`.',
      cases: {
        passed_on: {
          ...inner(
            'export enum E { A, B = 5 }',
            'const read = (e: typeof $C.E): int => e.B;\nreturn read($C.E);',
          ),
        },
        in_a_variable: {
          ...inner(
            'export enum E { A, B = 5 }',
            'const e = $C.E;\nreturn [e.A, e.B];',
          ),
        },
        in_check: {
          ...inner(
            'export enum E { A, B = 5 }',
            "return ['A' in $C.E, 'Z' in $C.E];",
          ),
        },
        same_object: {
          ...inner(
            'export enum E { A, B = 5 }',
            'const e = $C.E;\nconst list = [$C.E];\nreturn [e === $C.E, list[0]!.B / 2];',
          ),
        },
        by_a_name_in_a_variable: {
          ...inner(
            'export enum E { A, B = 5 }',
            "const out: int[] = [];\nfor (const k of ['A', 'B'] as (keyof typeof $C.E)[]) out.append($C.E[k]);\nreturn out;",
          ),
        },
        missing_name: {
          status: 'fails',
          says: "Invalid access to property or key 'Z'",
          why: 'a missing key stops the function instead of giving `undefined`',
          ...inner(
            'export enum E { A, B = 5 }',
            "const e: any = $C.E;\nconst k = 'Z';\nreturn e[k] == null;",
          ),
        },
        in_a_field_and_a_default_parameter: {
          ...inner(
            'export enum E { A, B = 5 }\nexport class Holder extends RefCounted {\n  e = $C.E;\n  read(e: typeof $C.E = $C.E): int {\n    return e.B + this.e.B;\n  }\n}',
            'const h = new $C.Holder();\nconst f = () => h.e.B;\nreturn [h.read(), f()];',
          ),
        },
      },
    },
    cl_enum_like_object: {
      name: '`as const` object instead of an enum',
      cases: {
        basic: {
          ...inner(
            "export const Kind = { SWORD: 'sword', BOW: 'bow' } as const;\nexport type Kind = (typeof Kind)[keyof typeof Kind];",
            "const k: $C.Kind = $C.Kind.BOW;\nconst text = (x: $C.Kind): string => (x === $C.Kind.SWORD ? 'cuts' : 'shoots');\nreturn [k, text(k), text('sword')];",
          ),
        },
        ...enumUses(
          inNamespace(
            'export const E = { A: 3, B: 4 } as const;\nexport type E = (typeof E)[keyof typeof E];',
          ),
          {},
        ),
      },
    },
    cl_enum_module: {
      name: 'Enums in a module',
      cases: {
        imported: {
          run: 'const c: Tint = Tint.BLUE;\nreturn [Tint.RED, c, c === Tint.BLUE];',
          top: "import { Tint } from './cl_enum_mod';",
          files: { cl_enum_mod: 'export enum Tint { RED = 1, GREEN, BLUE }\n' },
        },
        renamed: {
          run: 'return [Hue.B, new $C().t];',
          top: "import { Tint as Hue } from './cl_enum_mod2';",
          members: '  t: Hue = Hue.A;',
          files: { cl_enum_mod2: 'export enum Tint { A = 1, B }\n' },
        },
        beside_a_class: {
          status: 'refused',
          by: 'converter',
          says: 'File-scope `enum Level` is not supported',
          file: `
enum Level { LOW, HIGH = 4 }
export class $C extends RefCounted {
  run(): unknown {
    return Level.HIGH;
  }
}
`,
        },
        ...enumUses(
          inModule(
            'export enum F { A = 3, B }\n',
            'cl_enum_uses',
            '{ F as E }',
          ),
        ),
      },
    },
    cl_enum_local: {
      name: 'Enum inside a function',
      note: 'Put it in the namespace of the class.',
      cases: {
        basic: {
          status: 'refused',
          by: 'converter',
          says: 'Unsupported statement: EnumDeclaration',
          run: 'enum E { A, B = 3 }\nreturn E.B;',
        },
      },
    },
  },
};
