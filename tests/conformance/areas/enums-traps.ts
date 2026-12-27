import type { FeatureCase } from '../feature.ts';
import { inner } from './classes-source.ts';

/**
 * What an enum with `A = 3` and `B = 4` is used for. `program` writes the
 * declaration around the statements and members. `E` is the enum in them, and
 * also its type.
 */
export function enumUses(
  program: (run: string, members?: string) => FeatureCase,
  outcomes: Record<string, FeatureCase> = {},
): Record<string, FeatureCase> {
  const cases: Record<string, FeatureCase> = {
    divided: program('const e: E = E.A;\nreturn [E.A / 2, e / 2];'),
    in_a_float: program(
      'const half = (x: float): float => x / 2;\nconst x: float = E.A;\nconst list: float[] = [E.A];\nreturn [half(E.A), x / 2, list[0]! / 2];',
    ),
    as_text: program(
      "const e: E = E.B;\nreturn [`${E.A}`, str(e), 'n' + str(E.A)];",
    ),
    compared: program(
      'const e: E = E.B;\nconst n: float = 3;\nreturn [e === E.B, (e as int) === 4, n === E.A, E.A < 3.5, e > E.A];',
    ),
    in_a_switch: program(
      "const e: E = E.B;\nswitch (e as E) {\n  case E.A:\n    return 'a';\n  case E.B:\n    return 'b';\n}\nreturn '?';",
    ),
    float_in_a_switch: {
      ...program(
        "const n: float = 4;\nswitch (n) {\n  case E.A:\n    return 'a';\n  case E.B:\n    return 'b';\n}\nreturn '?';",
      ),
    },
    as_a_key: program(
      "const names: Record<int, string> = { [E.A]: 'a', [E.B]: 'b' };\nconst e: E = E.B;\nreturn [names[e], names[E.A], names[3]];",
    ),
    in_a_list: program(
      'const list: E[] = [E.A];\nlist.append(E.B);\nreturn [list.has(E.B), list[1]];',
    ),
    or_null: program(
      'let e: E | null = null;\nconst before = e === null;\ne = E.A;\nreturn [before, e, e === E.A];',
    ),
    from_json: {
      ...program(
        "const e: E = JSON.parse_string('3') as E;\nreturn [e === E.A, `${e}`];",
      ),
      js: false,
      expect: [true, '3'],
    },
    from_json_in_an_object: {
      ...program(
        "const o = JSON.parse_string('{\"e\": 3}') as { e: E };\nswitch (o.e) {\n  case E.A:\n    return 'a';\n}\nreturn '?';",
      ),
      js: false,
      expect: 'a',
    },
    in_every_place: program(
      'const f = (e: E = E.B): E => e;\nconst g = () => E.A;\nreturn [this.field, $C.shared(), this.got, this.method(), f(), g()];',
      '  field: E = E.A;\n  static shared(): E {\n    return E.B;\n  }\n  get got(): E {\n    return E.A;\n  }\n  method(e: E = E.B): E {\n    return e;\n  }',
    ),
    member_with_the_name_of_the_enum: program(
      'return [this.e, this.a];',
      '  e: E = E.A;\n  a: int = E.B + 1;',
    ),
  };
  return Object.fromEntries(
    Object.entries(cases).map(([name, source]) => [
      name,
      { ...source, ...outcomes[name] },
    ]),
  );
}

/** The enum written in the namespace of the class. */
export const inNamespace =
  (declaration: string) =>
  (run: string, members = ''): FeatureCase =>
    inner(
      declaration,
      run.replace(/\bE\b/g, '$C.E'),
      members.replace(/\bE\b/g, '$C.E'),
    );

/** The enum of another file, which has the name `file`. */
export const inModule =
  (declaration: string, file: string, imported = '{ E }') =>
  (run: string, members = ''): FeatureCase => ({
    run,
    members,
    top: `import ${imported} from './${file}';`,
    files: { [file]: declaration },
  });
