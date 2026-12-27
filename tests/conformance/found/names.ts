import type { FeatureCase } from '../feature.ts';

/**
 * Names of the user that are Godot's too, or that the converter gives as well:
 * to a variable in front of a line, a local that is renamed, a helper function.
 */
export const found: { feature: string; name: string; case: FeatureCase }[] = [
  {
    feature: 'op_lex_identifiers',
    name: 'nm_locals_named_like_functions_and_types',
    case: {
      members: `f(abs: (n: int) => int, int: (s: float) => float, range: (n: int) => int[]) {
  const out: float[] = [abs(-3), int(2.5) / 2, 7 / 2];
  for (const i of range(2)) out.append(i);
  return out;
}`,
      run: `
const Vector2i = (n: int) => 'v' + str(n);
const PI = 3;
const Engine = { a: 2 };
const len = 5;
return [Vector2i(3), PI, Engine.a, len, this.f((n) => n - 1, (s) => s * 3, (n) => [n, n + 5])];`,
    },
  },
  {
    feature: 'op_lex_identifiers',
    name: 'nm_order_of_calls_to_such_locals',
    case: {
      run: `
let n: int = 1;
const Vector2i = (a: int) => { n += a; return n; };
const abs = (a: int) => { n *= a; return n; };
return [n, Vector2i(3), n, abs(2), n + abs(2) + n];`,
    },
  },
  {
    feature: 'cl_module_beside_class',
    name: 'nm_module_constants_named_like_functions',
    case: {
      top: `import { total } from './nm_constants';`,
      run: `return total();`,
      files: {
        nm_constants: `
const abs = (n: int) => n * 2;
const PI = 3, Key = 4, len = [1];
function Engine(x: int) { return x + 1; }
export function total() { return [abs(-3), PI, Key, len[0]!, len.map((x) => abs(x)), Engine(1)]; }`,
      },
    },
  },
  {
    feature: 'cl_module_beside_class',
    name: 'nm_function_named_like_a_type_used_elsewhere',
    case: {
      top: `import { Vector2i as V } from './nm_type';\nimport * as M from './nm_type';`,
      run: `return [V(1, 2), M.Vector2i(3, 4)];`,
      files: {
        nm_type: `export function Vector2i(x: int, y: int) { return x + y; }`,
      },
    },
  },
  {
    // A bare `abs(-2)` would run Godot's.
    feature: 'cl_static_method',
    name: 'nm_static_of_a_class_without_a_name',
    case: {
      top: `import { _NmStatic } from './nm_static';`,
      run: `return _NmStatic.go();`,
      files: {
        nm_static: `
export class _NmStatic extends RefCounted {
  static abs(n: int): string { return 'own' + str(n); }
  static Vector2i(n: int): string { return 'v' + str(n); }
  static go() { return [this.abs(-2), _NmStatic.abs(-3), this.Vector2i(1), _NmStatic.Vector2i(2)]; }
}`,
      },
    },
  },
  {
    feature: 'op_typeof',
    name: 'nm_member_named_like_a_type_constant',
    case: {
      members: `static TYPE_INT = 9;\nTYPE_STRING = 3;`,
      run: `
const TYPE_FLOAT = 8;
const x: any = 5, y: any = 'a', z: any = 0.5;
return [typeof x, typeof y, typeof z === 'number', TYPE_FLOAT, $C.TYPE_INT, this.TYPE_STRING];`,
    },
  },
  {
    feature: 'st_let',
    name: 'nm_temporary_and_renamed_local',
    case: {
      members: `x: int = 0;\nnext(): int | null { this.x += 1; return this.x > 1 ? this.x : null; }`,
      run: `
const out: any[] = [];
for (const _x of [1, 2]) out.append(_x);
for (let _x: int = 5; _x < 7; _x++) { const y = this.x ?? 4; out.append(_x + y); }
const _x = this.x++ + this.x++;
out.append(_x);
return out;`,
    },
  },
  {
    feature: 'st_switch',
    name: 'nm_value_of_a_guard',
    case: {
      members: `value: int = 1;\nvalue2: int = 5;`,
      run: `
const out: any[] = [];
const s: any = 'q', t: any = 'r';
switch (s) {
  case this.value++: out.append(1); break;
  default:
    switch (t) {
      case this.value2++: out.append(2); break;
      default: out.append(this.value++ + this.value2++);
    }
}
return [out, this.value, this.value2];`,
    },
  },
  {
    // Each class has a type `Shape`, and the parent would run the child's function.
    feature: 'li_gd_json_parse_string',
    name: 'nm_types_of_one_name_in_parent_and_child',
    case: {
      js: false,
      top: `import { NmJson } from './nm_json';\ntype Shape = { n: float; list: string[] };`,
      base: 'NmJson',
      run: `
const s = JSON.parse_string('{"n": 5, "list": ["a"]}') as Shape;
return [s.n / 2, s.list, this.read()];`,
      expect: [2.5, ['a'], ['7', [1, 2]]],
      files: {
        nm_json: `
type Shape = { n: int; m: int[] };
export class NmJson extends RefCounted {
  read() { const s = JSON.parse_string('{"n": 7, "m": [1, 2]}') as Shape; return [str(s.n), s.m]; }
}`,
      },
    },
  },
  {
    feature: 'cl_extends',
    name: 'nm_helper_of_the_parent_and_method_of_the_child',
    case: {
      top: `import { NmText } from './nm_text';`,
      base: 'NmText',
      members: `_text(v: any): string { return 'mine'; }`,
      run: `return [this.show(1.0), this._text(1)];`,
      files: {
        nm_text: `export class NmText extends RefCounted { show(v: any) { return \`\${v}\`; } }`,
      },
    },
  },
];
