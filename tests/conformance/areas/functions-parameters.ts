import type { Area } from '../feature.ts';
import { LOG } from './statements-traps.ts';

export const parameters: Area = {
  title: 'Parameters',
  section: 'syntax',
  features: {
    st_default_parameter: {
      name: 'Default parameter, `(x = 1) => x`',
      test262: ['default-parameters'],
      cases: {
        basic: {
          run: 'return [this.f(), this.f(5), this.f(5, 6)];',
          members: `
  f(a: int = 1, b = a * 10): int[] {
    return [a, b];
  }`,
        },
        runs_only_when_left_out: {
          run: `
this.f(1);
this.f();
this.f();
return this.log;`,
          members: `${LOG}
  f(a: int = this.n(100)): void {
    this.n(a);
  }`,
        },
        run_from_left_to_right: {
          run: `
this.f();
this.f(5);
return this.log;`,
          members: `${LOG}
  f(a: int = this.n(1), b: int = this.n(a + 1), c: int = this.n(b + 1)): int {
    return c;
  }`,
        },
        fresh_array_in_each_call: {
          run: `
this.f();
this.f().append(5);
return this.f();`,
          members: `
  f(list: int[] = []): int[] {
    list.append(1);
    return list;
  }`,
        },
        fresh_object_in_each_call: {
          run: `
const a = this.f();
a.n = 9;
return this.f();`,
          members: `
  f(o: { n: int } = { n: 0 }): { n: int } {
    o.n += 1;
    return o;
  }`,
        },
        reads_a_field: {
          run: `
const before = this.f();
this.base = 7;
return [before, this.f()];`,
          members: `
  base: int = 1;
  f(x: int = this.base): int {
    return x;
  }`,
        },
        in_a_lambda: {
          run: `
const start: int = 5;
const f = (a: int, b: int = a + start) => a * b;
return [f(2), f(2, 3)];`,
        },
        lambda_as_default: {
          run: 'return [this.f(3), this.f(3, (x) => x * 100)];',
          members: `
  f(x: int, g: (x: int) => int = (x) => { return x + 1; }): int {
    return g(x);
  }`,
        },
        in_a_constructor: {
          run: 'return [new $C().hp, new $C(5).hp];',
          members: `
  hp: int;
  constructor(hp: int = 100) {
    this.hp = hp;
  }`,
          js: false,
          expect: [100, 5],
        },
        in_a_static_method: {
          run: 'return [$C.f(), $C.f(2)];',
          members: `
  static start: int = 3;
  static f(x: int = $C.start * 2): int {
    return x;
  }`,
        },
        null_is_a_value: {
          run: 'return [this.f(null) == null, this.f()];',
          members: `
  f(x: string | null = 'default'): string | null {
    return x;
  }`,
        },
        undefined_takes_the_default: {
          status: 'refused',
          by: 'converter',
          says: '`undefined` is restricted',
          run: 'return this.f(undefined, 2);',
          members: `
  f(a: int = 1, b: int = 0): int {
    return a + b;
  }`,
        },
        missing_property_takes_the_default: {
          status: 'refused',
          by: 'converter',
          says: "Argument 'o.size' may be 'undefined'",
          run: `
const o: { size?: int } = {};
return this.f(o.size);`,
          members: `
  f(size: int = 10): int {
    return size;
  }`,
        },
        whole_number_as_a_number: {
          run: 'return [this.f(), this.f(5), this.g()];',
          members: `
  f(x: number = 3): number {
    return x / 2;
  }
  g(x = 3.0): number {
    return x / 2;
  }`,
        },
        override_with_its_own_default: {
          run: 'return this.f();',
          top: "import { $C_Base } from './st_default_parameter_base';",
          base: '$C_Base',
          members: `
  override f(x: int = 2): int {
    return x * 10 + super.f();
  }`,
          files: {
            st_default_parameter_base: `
export class $C_Base extends RefCounted {
  f(x: int = 1): int {
    return x;
  }
}
`,
          },
        },
        array_without_a_type: {
          status: 'fails',
          says: 'Trying to return a value of type "Array" from a function whose return ',
          why: 'the default is an array without an element type, which does not fit the typed result',
          run: 'return this.f(2);',
          members: `
  f(a: int, list = [a, a]): int[] {
    list.append(5);
    return list;
  }`,
        },
        whole_number_in_a_function_type: {
          run: `
const f: (x?: number) => number = (x = 3) => x / 2;
return [f(), f(5)];`,
        },
        whole_number_without_a_type: {
          run: 'return this.f();',
          members: `
  f(x = 3): number {
    return x / 2;
  }`,
        },
        whole_number_in_any: {
          run: 'return this.f();',
          members: `
  f(x: any = 3): any {
    return x / 2;
  }`,
        },
        numbers_in_array_and_object: {
          run: 'return this.f();',
          members: `
  f(list: number[] = [3], o: { x: number } = { x: 5 }): number {
    return list[0]! / 2 + o.x / 2;
  }`,
        },
        fraction_for_an_int: {
          run: 'return this.f();',
          members: `
  f(x: int = 2.5): number {
    return x * 2;
  }`,
          status: 'warned',
          says: 'may have a fraction',
          gives: 4,
        },
        number_in_text: {
          status: 'differs',
          gives: '3.0',
          doc: 'caveats: Text of a value',
          run: 'return this.f();',
          members: `
  f(x: number = 3): string {
    return str(x);
  }`,
        },
        null_for_a_number: {
          run: 'return this.f(null);',
          members: `
  f(x: number | null = 3): number {
    return x === null ? -1 : x / 2;
  }`,
        },
        in_an_async_method: {
          async: true,
          run: 'return [await this.f(), await this.f(1)];',
          members: `
  async f(x: number = 3): Promise<number> {
    return x / 2;
  }`,
        },
        field_changed_by_a_later_default: {
          run: 'return this.f();',
          members: `
  v: int = 1;
  bump(): int {
    this.v = 9;
    return this.v;
  }
  f(a: int = this.v, b: int = this.bump()): int {
    return a * 10 + b;
  }`,
        },
        enum_and_constant: {
          run: 'return this.f();',
          members: `
  static start: int = 3;
  f(x: int = $C.start, y = -x, z = [x, y]): any {
    return [x, y, z];
  }`,
        },
      },
    },
    st_rest_parameter: {
      name: 'Rest parameter, `(...args: T[])`',
      test262: ['rest-parameters'],
      cases: {
        basic: {
          run: "return [this.f('a'), this.f('b', 1), this.f('c', 1, 2, 3)];",
          members: `
  f(name: string, ...list: int[]): string {
    return name + str(list.size());
  }`,
        },
        used_as_an_array: {
          run: 'return this.f(1, 2, 3);',
          members: `
  f(...list: int[]): int[] {
    let sum: int = 0;
    for (const x of list) sum += x;
    list.append(sum);
    return list.map((x) => x * 2);
  }`,
        },
        in_a_lambda: {
          run: `
const f = (first: int, ...more: int[]) => first * 100 + more.size();
return [f(1), f(1, 5, 6)];`,
        },
        fresh_in_each_call: {
          run: `
this.f(1).append(9);
return this.f(2);`,
          members: `
  f(...list: int[]): int[] {
    return list;
  }`,
        },
        kept_in_a_typed_field: {
          status: 'fails',
          says: "Invalid assignment of property or key 'list' with value of type 'Array",
          why: 'the array of a rest parameter does not fit where an array with a type is expected',
          run: `
this.keep(1, 2);
this.list.append(3);
return this.list;`,
          members: `
  list: int[] = [];
  keep(...list: int[]): void {
    this.list = list;
  }`,
        },
        given_to_a_typed_parameter: {
          status: 'fails',
          says: "Invalid type in function 'sum' in base 'RefCounted (C_st_rest_paramete",
          why: 'the array of a rest parameter does not fit where an array with a type is expected',
          run: 'return this.f(1, 2);',
          members: `
  sum(list: int[]): int {
    return list.reduce((a: int, b: int) => a + b, 0);
  }
  f(...list: int[]): int {
    return this.sum(list);
  }`,
        },
        whole_numbers_as_numbers: {
          run: 'return this.f(3, 5);',
          members: `
  f(...list: number[]): number[] {
    return list.map((x) => x / 2);
  }`,
        },
        any_types: {
          run: "return this.f(1, 'a', null, [2]);",
          members: `
  f(...list: any[]): any {
    return [list.size(), list[1], list[2] == null, list[3][0]];
  }`,
        },
        tuple_type: {
          run: "return this.f(1, 'a');",
          members: `
  f(...pair: [int, string]): string {
    return pair[1] + str(pair[0]);
  }`,
        },
        in_a_constructor: {
          js: false,
          expect: [0, 3],
          run: 'return [this.size, new $C(1, 2, 3).size];',
          members: `
  size: int;
  constructor(...list: int[]) {
    this.size = list.size();
  }`,
        },
        numbers_of_type_any: {
          run: 'return this.f(3);',
          members: `
  f(...list: any[]): any {
    return list[0] / 2;
  }`,
        },
        numbers_in_a_tuple: {
          run: "return this.f('a', 3);",
          members: `
  f(...pair: [string, number]): number {
    return pair[1] / 2;
  }`,
        },
        fractions_for_ints: {
          run: 'return this.f(2.5);',
          members: `
  f(...list: int[]): number {
    return list[0]! * 2;
  }`,
          status: 'warned',
          says: 'may have a fraction',
          gives: 4,
        },
        numbers_in_text: {
          status: 'differs',
          gives: '1.02.5',
          doc: 'caveats: Text of a value',
          run: 'return this.f(1, 2.5);',
          members: `
  f(...list: number[]): string {
    return str(list[0]) + str(list[1]);
  }`,
        },
        numbers_from_json: {
          js: false,
          expect: '1',
          run: `
const list = JSON.parse_string('[1]') as int[];
return this.f(list[0]!);`,
          members: `
  f(...list: int[]): string {
    return str(list[0]);
  }`,
        },
        an_array_is_one_argument: {
          run: `
const list: int[] = [1, 2];
return this.f(list, null, [3]);`,
          members: `
  f(...list: any[]): any {
    list[0].append(5);
    return [list.size(), list];
  }`,
        },
        returned_as_a_typed_array: {
          status: 'fails',
          says: 'Trying to assign an array of type "Array" to a variable of type "Array',
          why: 'the array of a rest parameter does not fit where an array with a type is expected',
          run: 'return this.f(1, 2);',
          members: `
  f(...list: int[]) {
    const copy: int[] = list;
    return copy;
  }`,
        },
        arguments_from_left_to_right: {
          run: `
this.f(this.n(1), this.n(2), this.n(3));
return this.log;`,
          members: `${LOG}
  f(...list: int[]): int {
    return list.size();
  }`,
        },
        static_and_async: {
          async: true,
          run: 'return [$C.f(1, 2), await this.g(1, 2, 3)];',
          members: `
  static f(...list: int[]): int {
    return list.size();
  }
  async g(first: int, ...list: int[]): Promise<int> {
    await null;
    return first + list.size();
  }`,
        },
      },
    },
    st_arguments: {
      name: '`arguments`',
      note: 'Use a rest parameter.',
      cases: {
        basic: {
          status: 'refused',
          by: 'godot',
          says: 'Identifier "arguments" not declared in the current scope',
          run: 'return this.f(1, 2);',
          members: `
  f(a: int, b: int): unknown {
    return arguments[1];
  }`,
        },
        count: {
          status: 'refused',
          by: 'godot',
          says: 'Identifier "arguments" not declared in the current scope',
          run: 'return this.f(1, 2);',
          members: `
  f(a: int, b: int): int {
    return arguments.length;
  }`,
        },
        in_a_function_expression: {
          status: 'refused',
          by: 'godot',
          says: 'Identifier "arguments" not declared in the current scope',
          run: `
const f = function (a: int): unknown {
  return arguments[0];
};
return f(5);`,
        },
      },
    },
  },
};
