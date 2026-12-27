import type { Area, FeatureCase } from '../feature.ts';
import { found as combined } from './combined.ts';
import { found as corpus } from './corpus.ts';
import { found as fuzz } from './fuzz.ts';
import { found as merged } from './merged.ts';
import { found as mutation } from './mutation.ts';
import { found as names } from './names.ts';

/** The feature of a find, where its file uses other words than the feature. */
const FEATURE: Record<string, string> = {
  'Module-level variables': 'cl_module_shared_state',
  'Static fields': 'cl_static_field',
  'Block scope of `let` and `const`': 'st_block',
  Identifiers: 'op_lex_identifiers',
  'Conditional operator `? :`': 'op_conditional',
  '`Array.prototype.reduce`': 'li_array_reduce',
  '`Array.prototype.map`': 'li_array_map',
  'Generic classes': 'cl_ts_generic_class',
  'Generic functions': 'ty_generic_function',
  'Function type expressions': 'ty_function_type',
  '`Record<K, V>`': 'ty_record',
  'Numeric literals': 'op_lit_exponent',
  'Number to string conversion': 'op_string_conversion',
  'Bitwise shift operators `<<` and `>>`': 'op_left_shift',
  'Bitwise operators `&`, `|`, `^` and `~`': 'op_bitwise_or',
  'Unary minus `-`': 'op_unary_minus',
  'Relational operators on strings': 'op_less_than',
  Setters: 'cl_setter',
  Enums: 'cl_enum_numeric',
  Lambdas: 'st_arrow_function',
  Namespaces: 'cl_ns_constants',
  '`in` operator': 'op_in',
  'Rest parameters': 'st_rest_parameter',
  'Optional parameters': 'ty_optional_parameter',
};

/**
 * The areas with the cases that searches found added to their features. They
 * come last, as the first case of a feature is its ordinary use.
 */
export function withFound(areas: Record<string, Area>): Record<string, Area> {
  const byName = new Map(
    Object.values(areas).flatMap(({ features }) =>
      Object.entries(features).map(([id, { name }]) => [name, id] as const),
    ),
  );
  const cases = new Map<string, Record<string, FeatureCase>>();
  for (const { feature, name, case: found } of [
    ...fuzz,
    ...mutation,
    ...corpus,
    ...merged,
    ...names,
    ...combined,
  ]) {
    const id = FEATURE[feature] ?? byName.get(feature) ?? feature;
    cases.set(id, { ...cases.get(id), [name]: found });
  }
  const result = Object.fromEntries(
    Object.entries(areas).map(([name, area]) => [
      name,
      {
        ...area,
        features: Object.fromEntries(
          Object.entries(area.features).map(([id, feature]) => {
            const more = cases.get(id);
            cases.delete(id);
            return [id, { ...feature, cases: { ...feature.cases, ...more } }];
          }),
        ),
      },
    ]),
  );
  if (cases.size > 0) {
    throw new Error(`No such feature: ${[...cases.keys()].join(', ')}`);
  }
  return result;
}
