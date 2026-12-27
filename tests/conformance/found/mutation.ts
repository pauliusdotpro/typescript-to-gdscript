import type { FeatureCase } from '../feature.ts';

const NEEDS_TYPE = 'does not have the same element type';

/**
 * What no other test noticed when the converter was broken on purpose
 * (`scripts/mutation-test.ts`): each case that is not `wrong` fails for one such
 * change. The `wrong` ones are bugs that came up on the way.
 */
export const found: {
  /** The id of the feature it belongs to. */
  feature: string;
  name: string;
  case: FeatureCase;
}[] = [
  // ─── Ints and floats ───────────────────────────────────────
  {
    feature: 'st_function_declaration',
    name: 'mu_float_result_kept_in_a_variable',
    case: {
      top: `import { three_and_a_half } from './mu_float_result';`,
      run: `
let a = three_and_a_half();
a = 5;
return a / 2;`,
      files: {
        mu_float_result: `export function three_and_a_half() { return 3.5; }`,
      },
    },
  },
  {
    feature: 'st_arrow_function',
    name: 'mu_float_result_kept_in_a_variable',
    case: {
      run: `
const f = () => 1.5;
let a = f();
a = 3;
return a / 2;`,
    },
  },
  {
    feature: 'ty_generic_function',
    name: 'mu_float_result_kept_in_a_variable',
    case: {
      members: `pick<T>(x: T): T { return x; }`,
      run: `
let a = this.pick(1.5);
a = 3;
return a / 2;`,
    },
  },
  {
    feature: 'ty_tuple_named',
    name: 'mu_whole_number_in_a_named_rest',
    case: {
      run: `
const t: [first: string, ...rest: float[]] = ['a', 1, 3];
return [(t[1] as float) / 2, (t[2] as float) / 2];`,
    },
  },
  {
    feature: 'ty_tuple_rest',
    name: 'mu_whole_number_after_a_rest',
    case: {
      run: `
const t: [string, ...string[], float] = ['a', 'b', 3];
return (t[2] as float) / 2;`,
    },
  },
  {
    feature: 'op_lit_computed_key',
    name: 'mu_float_after_a_key_in_brackets',
    case: {
      top: `type Held = { ['a b']: string; b: float };`,
      run: `
const h: Held = { ['a b']: 'x', b: 3 };
return h.b / 2;`,
    },
  },
  {
    feature: 'gd_dictionary',
    name: 'mu_whole_number_to_an_entry_read_with_get',
    case: {
      js: false,
      run: `
const d: Dictionary<string, [string, float]> = { a: ['x', 1] };
const pair = d.get('a')!;
pair[1] = 3;
return pair[1] / 2;`,
      expect: 1.5,
    },
  },
  {
    feature: 'gd_dict',
    name: 'mu_whole_numbers_without_a_variable',
    case: {
      js: false,
      run: `return gd.dict<string, float>([['a', 1], ['b', 3]]).get('b')! / 2;`,
      expect: 1.5,
    },
  },
  {
    feature: 'gd_dict',
    name: 'mu_whole_numbers_passed_on_as_any',
    case: {
      js: false,
      members: `half(d: any) { return d['b'] / 2; }`,
      run: `return this.half(gd.dict<string, float>([['a', 1], ['b', 3]]));`,
      expect: 1.5,
    },
  },
  {
    feature: 'gd_or_null',
    name: 'mu_whole_number_to_a_float_property',
    case: {
      js: false,
      members: `held(): { v: float } | null { return { v: 1 }; }`,
      run: `
const h = gd.orNull(this.held())!;
h.v = 3;
return h.v / 2;`,
      expect: 1.5,
    },
  },
  {
    feature: 'gd_getset',
    name: 'mu_float_without_a_written_type',
    case: {
      js: false,
      members: `
speed = gd.getset({
  value: 1.5,
  get: (): float => { return this.speed; },
  set: null,
});`,
      run: `
this.speed = 3;
return this.speed / 2;`,
      expect: 1.5,
    },
  },
  {
    feature: 'ty_as',
    name: 'mu_whole_numbers_in_an_array_cast_to_floats',
    case: {
      run: `return ([1, 3] as float[]).map((x) => x / 2);`,
    },
  },
  {
    feature: 'ty_null_undefined',
    name: 'mu_whole_number_in_a_type_with_undefined',
    case: {
      top: `type Held = { pair: [string, float] | undefined };`,
      run: `
const h: Held = { pair: ['a', 3] };
return h.pair![1] / 2;`,
    },
  },
  {
    feature: 'op_unary_plus',
    name: 'mu_constant_of_plus_zero',
    case: {
      run: `
const zero = +0;
return zero !== 0 ? 5 / zero : 1;`,
    },
  },
  // ─── Element types of arrays and dictionaries ──────────────
  {
    feature: 'ty_array',
    name: 'mu_variable_that_gets_a_typed_array_later',
    case: {
      members: `count(list: int[]): int { return list.size(); }`,
      run: `
const typed: int[] = [1, 2, 3];
let list = [1];
list = typed;
return this.count(list);`,
    },
  },
  {
    feature: 'ty_array',
    name: 'mu_untyped_array_in_a_variable_that_starts_with_null',
    case: {
      members: `count(list: int[]): int { return list.size(); }`,
      run: `
let list = null;
list = [1];
return this.count(list);`,
      status: 'refused',
      by: 'converter',
      says: 'This goes into an `Array[int]`',
    },
  },
  {
    feature: 'gd_typed_dictionary',
    name: 'mu_untyped_dictionary_as_an_argument',
    case: {
      members: `count(d: Dictionary<string, int>): int { return d.size(); }`,
      run: `
const plain = { a: 1 };
return this.count(plain);`,
      status: 'refused',
      by: 'converter',
      says: '`const d: Dictionary<K, V> = { ... }`',
    },
  },
  {
    feature: 'gd_typed_dictionary',
    name: 'mu_duplicate_of_an_untyped_dictionary',
    case: {
      js: false,
      members: `count(d: Dictionary<string, int>): int { return d.size(); }`,
      run: `
const plain = { a: 1 };
return this.count(plain.duplicate());`,
      expect: 1,
    },
  },
  {
    feature: 'gd_array',
    name: 'mu_array_of_an_array_is_the_same_one',
    case: {
      js: false,
      members: `grow(list: int[]): void { list.append(2); }`,
      run: `
const list: int[] = [1];
this.grow(Array(list));
return list;`,
      expect: [1, 2],
    },
  },
  {
    feature: 'cl_method',
    name: 'mu_own_methods_named_like_those_of_a_dictionary',
    case: {
      members: `
held: int[] = [1];
keys(): int[] { return this.held; }
duplicate(): int[] { return this.held; }
grow(list: int[]): void { list.append(5); }`,
      run: `
this.grow(this.keys());
this.grow(this.duplicate());
return this.held;`,
    },
  },
  {
    feature: 'ty_as',
    name: 'mu_array_to_a_method_of_an_element_of_a_cast_value',
    case: {
      members: `
twins: $C[] = [];
count(list: int[]): int { return list.size(); }
ask(x: unknown): int {
  const other = x as $C;
  return other.twins[0]!.count([1, 2]);
}`,
      run: `
this.twins = [new $C()];
return this.ask(this);`,
    },
  },
  {
    feature: 'ty_any',
    name: 'mu_typed_array_stored_through_any',
    case: {
      members: `
sacks = [1];
count(list: int[]): int { return list.size(); }
store(o: any): void {
  const typed: int[] = [1, 2, 3];
  o.sacks = typed;
}`,
      run: `
this.store(this);
return this.count(this.sacks);`,
    },
  },
  {
    feature: 'st_return',
    name: 'mu_untyped_array_or_nothing',
    case: {
      members: `
list(none: boolean): any {
  if (none) return;
  return [1];
}
count(list: int[]): int { return list.size(); }`,
      run: `return this.count(this.list(false));`,
      status: 'fails',
      says: NEEDS_TYPE,
      why: 'an array that a function returns as `any` has no element type',
    },
  },
  {
    feature: 'ty_json_cast',
    name: 'mu_typed_array_stored_in_a_property',
    case: {
      js: false,
      members: `count(list: int[]): int { return list.size(); }`,
      run: `
const data = JSON.parse_string('{"boxes": [1]}') as { boxes: int[] };
const typed: int[] = [1, 2];
data.boxes = typed;
return this.count(data.boxes);`,
      expect: 2,
    },
  },
  {
    feature: 'ty_json_cast',
    name: 'mu_typed_array_stored_by_key',
    case: {
      js: false,
      members: `count(list: int[]): int { return list.size(); }`,
      run: `
const data = JSON.parse_string('{"crates": [1]}') as { crates: int[] };
const typed: int[] = [1, 2];
data['crates'] = typed;
return this.count(data.crates);`,
      expect: 2,
    },
  },
  {
    feature: 'ty_json_cast',
    name: 'mu_array_read_with_get_or_add',
    case: {
      js: false,
      members: `count(list: int[]): int { return list.size(); }`,
      run: `
const data = JSON.parse_string('{"bags": [1]}') as Record<string, int[]>;
return this.count(data.get_or_add('bags', []));`,
      expect: 1,
    },
  },
  {
    feature: 'gd_dictionary',
    name: 'mu_keys_of_a_dictionary_typed_as_any',
    case: {
      js: false,
      members: `count(list: string[]): int { return list.size(); }`,
      run: `
const d: any = { a: 1 };
return this.count(d.keys());`,
      expect: 1,
      status: 'fails',
      says: NEEDS_TYPE,
      why: 'the keys of a dictionary typed as `any` have no element type',
    },
  },
  {
    feature: 'gd_typed_dictionary',
    name: 'mu_merged_untyped_dictionaries',
    case: {
      js: false,
      members: `count(d: Dictionary<string, int>): int { return d.size(); }`,
      run: `
const a: Record<string, int> = { a: 1 };
const b: Record<string, int> = { b: 2 };
return this.count(a.merged(b));`,
      expect: 2,
    },
  },
  {
    feature: 'cl_ns_constants',
    name: 'mu_untyped_array_constant_as_a_result',
    case: {
      file: `
export class $C extends RefCounted {
  list(): int[] { return $C.LIST; }
  run() { return this.list(); }
}
export namespace $C {
  export const LIST = [1, 2];
}`,
    },
  },
  {
    feature: 'ty_any',
    name: 'mu_untyped_array_cast_to_any_as_an_argument',
    case: {
      members: `count(list: int[]): int { return list.size(); }`,
      run: `
const list = [1];
return this.count(list! as any);`,
      status: 'fails',
      says: NEEDS_TYPE,
      why: 'an array without element types does not fit, also when it is cast to `any`',
    },
  },
  {
    feature: 'gd_or_null',
    name: 'mu_untyped_array_as_an_argument',
    case: {
      js: false,
      members: `count(list: int[]): int { return list.size(); }`,
      run: `
const list = [1];
return this.count(gd.orNull(list)!);`,
      status: 'refused',
      by: 'converter',
      says: 'This goes into an `Array[int]`',
    },
  },
  {
    feature: 'ty_json_cast',
    name: 'mu_array_from_a_function_of_a_module',
    case: {
      js: false,
      expect: 1,
      top: `import { load_cans } from './mu_load_cans';`,
      members: `count(list: int[]): int { return list.size(); }`,
      run: `return this.count(load_cans().cans);`,
      files: {
        mu_load_cans: `
export function load_cans() {
  return JSON.parse_string('{"cans": [1]}') as { cans: int[] };
}`,
      },
    },
  },
  // ─── Properties ────────────────────────────────────────────
  {
    feature: 'cl_setter',
    name: 'mu_setter_that_sets_it_on_another_object',
    case: {
      members: `
twin: $C | null = null;
stored: int = 1;
get hp(): int { return this.stored; }
set hp(v: int) {
  this.stored = v * 2;
  const twin = this.twin;
  if (twin != null) twin.hp = v;
}`,
      run: `
const other = new $C();
this.twin = other;
this.hp = 3;
return [this.hp, other.hp];`,
    },
  },
  {
    feature: 'gd_getset',
    name: 'mu_getter_function_that_writes',
    case: {
      js: false,
      members: `
hp: int = gd.getset({ value: 1, get: this.get_hp, set: this.set_hp });
get_hp(): int { this.hp += 1; return this.hp; }
set_hp(v: int): void { this.hp = v; }`,
      run: `return [this.hp, this.hp];`,
      expect: [2, 3],
    },
  },
  {
    feature: 'gd_getset',
    name: 'mu_getter_that_writes_past_a_setter_with_a_fixed_value',
    case: {
      js: false,
      top: `import { LIMIT } from './mu_limit';`,
      files: { mu_limit: `export const LIMIT: int = 9;` },
      members: `
hp: int = gd.getset({
  value: 1,
  get: () => { this.hp = 1; return this.hp; },
  set: (v) => { this.hp = LIMIT; },
});`,
      run: `return this.hp;`,
      status: 'refused',
      by: 'converter',
      says: '`hp` runs its own setter here',
    },
  },
  {
    feature: 'gd_getset',
    name: 'mu_setter_that_writes_in_parentheses',
    case: {
      js: false,
      members: `
hp: int = gd.getset({
  value: 1,
  get: () => { return this.hp * 2; },
  set: (v) => { (this.hp) = v; },
});`,
      run: `
this.hp = 3;
return this.hp;`,
      expect: 6,
    },
  },
  {
    feature: 'gd_getset',
    name: 'mu_function_of_another_object',
    case: {
      js: false,
      members: `
twin: $C | null = null;
get_hp(): int { return 1; }
hp: int = gd.getset({ value: 0, get: this.twin!.get_hp, set: null });`,
      run: `return this.hp;`,
      status: 'refused',
      by: 'converter',
      says: 'function-reference form requires `this.fn_name`',
    },
  },
  {
    feature: 'cl_getter',
    name: 'mu_getter_with_a_switch_over_every_value',
    case: {
      members: `
kind: 'a' | 'b' = 'b';
get n(): int {
  switch (this.kind) {
    case 'a': return 1;
    case 'b': return 2;
  }
}`,
      run: `return this.n;`,
    },
  },
  {
    feature: 'gd_getset',
    name: 'mu_getter_with_parentheses_and_a_lambda_in_the_setter',
    case: {
      js: false,
      members: `
seen: int = 0;
hp: int = gd.getset({
  value: 1,
  get: () => { return (this.hp); },
  set: (v) => {
    this.hp = v;
    const read = () => this.hp;
    this.seen = read();
  },
});`,
      run: `
this.hp = 3;
return [this.hp, this.seen];`,
      expect: [3, 3],
    },
  },
  {
    feature: 'gd_getset',
    name: 'mu_setter_function_that_reads_through_the_getter',
    case: {
      js: false,
      members: `
stored: int = 5;
hp: int = gd.getset({ value: 1, get: this.get_hp, set: this.set_hp });
get_hp(): int { return this.stored; }
set_hp(v: int): void { this.stored = this.hp + v; }`,
      run: `
this.hp = 3;
return [this.hp, this.stored];`,
      expect: [8, 8],
    },
  },
  {
    feature: 'gd_getset',
    name: 'mu_raw_code_with_names_that_contain_the_property',
    case: {
      js: false,
      members: `
hp_max: int = 10;
max_hp: int = 20;
hp: int = gd.getset({
  value: 1,
  get: () => {
    const hp = 5;
    return this.hp + hp + gd.eval<int>('hp_max + max_hp');
  },
  set: null,
});`,
      run: `return this.hp;`,
      expect: 36,
    },
  },
  {
    feature: 'gd_getset',
    name: 'mu_parts_from_a_variable',
    case: {
      js: false,
      members: `
parts = { value: 1, get: null, set: null };
hp = gd.getset(this.parts as any);`,
      run: `return this.hp;`,
      status: 'refused',
      by: 'converter',
      says: 'requires a single object literal argument',
    },
  },
  {
    feature: 'gd_export_range',
    name: 'mu_on_getter_and_setter',
    case: {
      js: false,
      base: 'Node',
      members: `
stored: int = 1;
@export_range(0, 10) get n(): int { return this.stored; }
@export_range(0, 10) set n(v: int) { this.stored = v; }`,
      run: `
this.n = 3;
return this.n;`,
      expect: 3,
    },
  },
  // ─── Modules and names ─────────────────────────────────────
  {
    feature: 'cl_module_shared_state',
    name: 'mu_variable_without_a_first_value',
    case: {
      top: `import { put, held_value } from './mu_unset_variable';`,
      run: `
put(3);
return held_value();`,
      files: {
        mu_unset_variable: `
let held: int;
export function put(v: int): void { held = v; }
export function held_value(): int { return held; }`,
      },
    },
  },
  {
    feature: 'cl_module_live_binding',
    name: 'mu_constant_made_from_a_variable',
    case: {
      top: `import { bump, twice } from './mu_constant_of_variable';`,
      run: `return [twice, bump(), twice];`,
      files: {
        mu_constant_of_variable: `
let one: int = 1;
export const twice: int = one * 2;
export function bump(): int { one += 1; return one; }`,
      },
    },
  },
  {
    feature: 'cl_module_beside_class',
    name: 'mu_local_constant_made_from_a_chosen_one',
    case: {
      top: `import { twice } from './mu_chosen_constant';`,
      run: `return twice();`,
      files: {
        mu_chosen_constant: `
export const K = true ? 3 : 4;
export function twice() { const m = K * 2; return m; }`,
      },
    },
  },
  {
    feature: 'cl_import_renamed',
    name: 'mu_base_class_renamed_to_object',
    case: {
      js: false,
      file: `
import { MuBase as Object } from './mu_renamed_base';
export class $C extends Object {
  run() { return this.n; }
}`,
      files: {
        mu_renamed_base: `export class MuBase extends RefCounted { n: int = 4; }`,
      },
      status: 'refused',
      by: 'godot',
      says: '"Object" shadows a native class',
    },
  },
  {
    feature: 'cl_static_field',
    name: 'mu_parameter_with_the_name_of_a_static_field',
    case: {
      top: `import { _MuShadowed } from './mu_shadowed';`,
      run: `return _MuShadowed.add(1);`,
      files: {
        mu_shadowed: `
export class _MuShadowed extends RefCounted {
  static n: int = 1;
  static add(n: int) { return _MuShadowed.n + n; }
}`,
      },
    },
  },
  {
    feature: 'cl_static_field',
    name: 'mu_second_variable_of_a_let_with_the_name_of_a_static_field',
    case: {
      top: `import { _MuSecond } from './mu_second';`,
      run: `return _MuSecond.sum();`,
      files: {
        mu_second: `
export class _MuSecond extends RefCounted {
  static n: int = 1;
  static sum() { let a = 10, n = 5; return a + n + _MuSecond.n; }
}`,
      },
    },
  },
  {
    feature: 'cl_static_method',
    name: 'mu_this_as_a_value_without_a_class_name',
    case: {
      top: `import { _MuNameless } from './mu_nameless';`,
      run: `return _MuNameless.itself() != null;`,
      files: {
        mu_nameless: `
export class _MuNameless extends RefCounted {
  static itself() { return this; }
}`,
      },
    },
  },
  {
    feature: 'cl_enum_module',
    name: 'mu_name_of_a_member_of_every_script',
    case: {
      top: `import { source_code } from './mu_enum_name';`,
      run: `return source_code.B;`,
      files: {
        mu_enum_name: `
export enum source_code { A, B }
export function one(): int { return 1; }`,
      },
      status: 'refused',
      by: 'converter',
      says: 'Rename `source_code`',
    },
  },
  {
    feature: 'gd_match_body',
    name: 'mu_local_that_hides_another',
    case: {
      js: false,
      run: `
const seen: int[] = [];
gd.match(2, [
  {
    match: 2,
    do: () => {
      const n: int = 1;
      { const n: int = 2; seen.append(n); }
      seen.append(n);
    },
  },
]);
return seen;`,
      expect: [2, 1],
    },
  },
  {
    feature: 'cl_static_inherited',
    name: 'mu_this_in_a_static_method_says_what_to_write',
    case: {
      file: `
import { MuOwner } from './mu_owner';
export class $C extends MuOwner {
  static n: int = 2;
  run() { return $C.current(); }
}`,
      files: {
        mu_owner: `
export class MuOwner extends RefCounted {
  static n: int = 1;
  static current() { return this.n; }
}`,
      },
      status: 'refused',
      by: 'converter',
      says: 'Write `MuOwner.n` to mean `MuOwner`',
    },
  },
  {
    feature: 'cl_ns_declare',
    name: 'mu_call_of_a_function_in_a_property',
    case: {
      top: `declare interface MuHook { on_hit: (n: int) => int; }`,
      members: `hit(hook: MuHook): int { return hook.on_hit(1); }`,
      run: `return this.hit({ on_hit: (n: int) => n + 1 });`,
    },
  },
  {
    feature: 'cl_import_renamed',
    name: 'mu_function_renamed_to_a_value_type',
    case: {
      top: `import { score } from './mu_score';`,
      run: `return score;`,
      files: {
        mu_score: `
import { make as Color } from './mu_make';
export const score = Color(1);`,
        mu_make: `export function make(x: int) { return x + 1; }`,
      },
    },
  },
  {
    feature: 'cl_module_beside_class',
    name: 'mu_function_with_the_name_of_a_value_type',
    case: {
      top: `import { total } from './mu_own_vector';`,
      run: `return total();`,
      files: {
        mu_own_vector: `
function Vector2i(x: int, y: int) { return x + y; }
export function total() { return str(Vector2i(1, 2)); }`,
      },
      status: 'refused',
      by: 'converter',
      says: 'it is a type of Godot',
    },
  },
  // ─── Operators ─────────────────────────────────────────────
  {
    feature: 'gd_is',
    name: 'mu_type_of_a_computed_value',
    case: {
      js: false,
      members: `
kinds(a: any, b: any): boolean[] {
  return [
    gd.is(a % b, int), gd.is(a >> b, int), gd.is(a << b, int),
    gd.is(a ^ b, int), gd.is(a <= b, bool), gd.is(a >= b, bool),
  ];
}`,
      run: `return this.kinds(17, 5);`,
      expect: [true, true, true, true, true, true],
    },
  },
  // ─── Text and messages ─────────────────────────────────────
  {
    feature: 'op_lex_block_comment',
    name: 'mu_block_comment_over_two_lines_beside_code',
    case: {
      members: `
a: int = 1; /* one
  two */
b: int = 2;`,
      run: `
const list = [this.a, /* three
  four */ this.b /* five
  six */];
return list;`,
    },
  },
  {
    feature: 'gd_eval',
    name: 'mu_tabs_and_spaces',
    case: {
      js: false,
      run: 'gd.eval(`\n\tif true:\n        pass\n`);\nreturn 1;',
      status: 'refused',
      by: 'converter',
      says: 'mixed tabs and spaces',
    },
  },
  {
    feature: 'op_in',
    name: 'mu_in_a_boolean',
    case: {
      js: false,
      run: `
const b = true;
return 'a' in b;`,
      status: 'refused',
      by: 'converter',
      says: '`in` operator cannot be used with a boolean',
    },
  },
  {
    feature: 'op_in',
    name: 'mu_in_a_vector',
    case: {
      js: false,
      run: `
const v = Vector2(1, 2);
return 'x' in v;`,
      status: 'refused',
      by: 'converter',
      says: '`in` operator cannot be used with the value type `Vector2`',
    },
  },
  {
    feature: 'li_promise_catch',
    name: 'mu_catch_says_what_to_do',
    case: {
      members: `async one() { return 1; }`,
      async: true,
      run: `return this.one().catch(() => 2);`,
      status: 'refused',
      by: 'converter',
      says: 'so there is nothing to catch',
    },
  },
];
