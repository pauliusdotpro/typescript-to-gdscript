import type { FeatureCase } from '../feature.ts';

/**
 * A program that puts `value` into a place of that type, and reads it back.
 * `file` is a name for another file that no other case has.
 */
export type Place = (
  type: string,
  value: string,
  read: (got: string) => string,
  file: string,
) => FeatureCase;

const same = (got: string) => got;
const half = (got: string) => `${got} / 2`;

/** The type, the value, how it is read, and what JavaScript gives. */
const VALUES = {
  whole_number: ['float', '3', half, 1.5],
  int_variable: ['float', 'int(3)', half, 1.5],
  whole_number_or_null: ['float | null', '3', (got) => `${got}! / 2`, 1.5],
  whole_number_in_a_list: ['float[]', '[1, 3]', (got) => `${got}[1]! / 2`, 1.5],
  whole_number_in_an_object: [
    '{ a: float }',
    '{ a: 3 }',
    (got) => `${got}.a / 2`,
    1.5,
  ],
  whole_number_in_any: ['any', '3', half, 1.5],
  fraction_in_an_int: ['int', '(float(7) / 2)', same, 3.5],
  minus_zero: ['float', '-0', same, '<-0>'],
  as_text: ['float', '3', (got) => `\`\${${got}}\``, '3'],
  null_as_text: ['string | null', 'null', (got) => `\`\${${got}}\``, 'null'],
  number_from_json: [
    'int',
    "(JSON.parse_string('5') as int)",
    (got) => `\`\${${got}}\``,
    '5',
  ],
} satisfies Record<string, [string, string, (got: string) => string, unknown]>;
type Value = keyof typeof VALUES;
type Outcomes = Partial<Record<Value, FeatureCase>>;

/** A place that Godot knows the type of. */
const TYPED: Outcomes = {
  fraction_in_an_int: {
    status: 'warned',
    gives: 3,
    says: 'may have a fraction',
  },
};

/** A member of an object: a dictionary takes every value as it is. */
export const IN_AN_OBJECT: Outcomes = {};

/** A place without a type in Godot, where nothing makes the number a float. */
export const UNTYPED: Outcomes = {};

/**
 * The values that often change on their way, each through the same place. `id`
 * goes into the names of files, and is for this place only.
 */
export function valuesThrough(
  id: string,
  place: Place,
  outcomes: Outcomes = {},
): Record<string, FeatureCase> {
  return Object.fromEntries(
    (Object.keys(VALUES) as Value[]).map((name) => {
      const [type, value, read, result] = VALUES[name];
      const source = place(type, value, read, `clv_${id}_${name}`);
      const needsGodot = source.js === false || name === 'number_from_json';
      return [
        name,
        {
          ...source,
          ...(needsGodot && { js: false as const, expect: result }),
          ...(outcomes[name] ?? TYPED[name]),
        },
      ];
    }),
  );
}

/** A member by a name in a variable: only the variable itself has a type. */
export const BY_KEY: Outcomes = {
  whole_number_in_a_list: {
    status: 'fails',
    says: "Invalid assignment of property or key 'v'",
    why: 'an array goes into a typed place only when it has the same element type',
  },
};

export const IN_A_CONSTANT: Outcomes = {
  number_from_json: {
    status: 'refused',
    by: 'godot',
    says: "isn't a constant expression",
  },
};
