import type { Area, FeatureCase } from '../feature.ts';
import { godot, NO_TWIN, type GodotCase } from './godot-shared.ts';

/** Runs `f` for each value; its `match` puts the answer in `r`. */
function matched(
  values: string,
  expect: unknown[],
  cases: string,
  gdValues: string,
  branches: string,
  source: FeatureCase = {},
  gdMembers = '',
): GodotCase {
  return godot(
    expect,
    {
      ...source,
      run: `return [${values}].map((v: any) => this.f(v));`,
      members: `${source.members ?? ''}
  f(v: any): unknown {
    let r: unknown = 'none';
    gd.match(v, [${cases}]);
    return r;
  }`,
    },
    `return [${gdValues}].map(f)`,
    `${gdMembers}\nfunc f(v):\n  var r = 'none'\n  match v:\n${branches
      .trim()
      .split('\n')
      .map((line) => `    ${line}`)
      .join('\n')}\n  return r`,
  );
}

export const godotMatch: Area = {
  title: 'GDScript: patterns of `match`',
  section: 'godot',
  features: {
    gd_match_literal: {
      name: '`gd.match`: literals',
      note: 'A plain `switch` does the same.',
      cases: {
        kinds: matched(
          "1, 'test', null, -3, true, 9",
          ['one', 'text', 'nothing', 'minus', 'true', 'none'],
          `
      { match: 1, do: () => { r = 'one'; } },
      { match: 'test', do: () => { r = 'text'; } },
      { match: null, do: () => { r = 'nothing'; } },
      { match: -3, do: () => { r = 'minus'; } },
      { match: true, do: () => { r = 'true'; } },
    `,
          "1, 'test', null, -3, true, 9",
          "1: r = 'one'\n'test': r = 'text'\nnull: r = 'nothing'\n-3: r = 'minus'\ntrue: r = 'true'",
        ),
        only_the_first: matched(
          '1',
          ['a'],
          "{ match: 1, do: () => { r = 'a'; } }, { match: 1, do: () => { r = 'b'; } }",
          '1',
          "1: r = 'a'\n1: r = 'b'",
        ),
        kinds_that_look_alike: matched(
          "'1', false, '', '0', 0",
          ['none', 'none', 'none', 'none', 'zero'],
          "{ match: 1, do: () => { r = 'one'; } }, { match: 0, do: () => { r = 'zero'; } }",
          "'1', false, '', '0', 0",
          "1: r = 'one'\n0: r = 'zero'",
        ),
        string_name: matched(
          "StringName('a'), 'a'",
          ['yes', 'yes'],
          "{ match: 'a', do: () => { r = 'yes'; } }",
          "&'a', 'a'",
          "'a': r = 'yes'",
        ),
        whole_float: {
          ...godot(
            ['one', 'one'],
            {
              run: "return [this.f(1), this.f(JSON.parse_string('1') as float)];",
              members:
                "  f(n: float): string {\n    let r = 'none';\n    gd.match(n, [{ match: 1, do: () => { r = 'one'; } }]);\n    return r;\n  }",
            },
            NO_TWIN.numbers,
          ),
        },
      },
    },
    gd_match_expression: {
      name: '`gd.match`: constants and fields',
      cases: {
        enum_and_constant: matched(
          '1, 7, 8, 9',
          ['running', 'limit', 'field', 'none'],
          `
      { match: $C.State.RUN, do: () => { r = 'running'; } },
      { match: $C.LIMIT, do: () => { r = 'limit'; } },
      { match: this.eight, do: () => { r = 'field'; } },
    `,
          '1, 7, 8, 9',
          "State.RUN: r = 'running'\nLIMIT: r = 'limit'\neight: r = 'field'",
          {
            members: '  eight: int = 8;',
            namespace:
              '  export const LIMIT = 7;\n  export enum State {\n    IDLE,\n    RUN,\n  }',
          },
          'const LIMIT = 7\nenum State {IDLE, RUN}\nvar eight = 8',
        ),
        engine_constant: matched(
          'Vector2.ZERO, Vector2.ONE, 4194305, Vector2(0, 0)',
          ['zero', 'none', 'escape', 'zero'],
          `
      { match: Vector2.ZERO, do: () => { r = 'zero'; } },
      { match: Key.KEY_ESCAPE, do: () => { r = 'escape'; } },
    `,
          'Vector2.ZERO, Vector2.ONE, 4194305, Vector2(0, 0)',
          "Vector2.ZERO: r = 'zero'\nKEY_ESCAPE: r = 'escape'",
        ),
        field_that_changes: godot(
          ['no', 'yes'],
          {
            run: 'let a = this.f(5);\nthis.want = 5;\nreturn [a, this.f(5)];',
            members:
              "  want: int = 1;\n  f(v: int): string {\n    let r = 'no';\n    gd.match(v, [{ match: this.want, do: () => { r = 'yes'; } }]);\n    return r;\n  }",
          },
          'var a = f(5)\nwant = 5\nreturn [a, f(5)]',
          "var want = 1\nfunc f(v):\n  match v:\n    want: return 'yes'\n  return 'no'",
        ),
        type: godot(
          ['int', 'text', 'none'],
          {
            run: "return [1, 'x', [1]].map((v: any) => this.f(v));",
            members: `
  f(v: any): string {
    let r = 'none';
    gd.match(gd.typeof(v), [
      { match: Variant.Type.TYPE_INT, do: () => { r = 'int'; } },
      { match: Variant.Type.TYPE_STRING, do: () => { r = 'text'; } },
    ]);
    return r;
  }`,
          },
          "return [1, 'x', [1]].map(f)",
          "func f(v):\n  match typeof(v):\n    TYPE_INT: return 'int'\n    TYPE_STRING: return 'text'\n  return 'none'",
        ),
        int_field_and_float: {
          ...godot(
            'yes',
            {
              run: "let r = 'no'; let f: float = 5;\ngd.match(f, [{ match: this.want, do: () => { r = 'yes'; } }]);\nreturn r;",
              members: '  want: int = 5;',
            },
            NO_TWIN.numbers,
          ),
        },
        enum_from_json: godot(
          'yes',
          {
            run: "let r = 'no'; let k = JSON.parse_string('1') as $C.K;\ngd.match(k, [{ match: $C.K.B, do: () => { r = 'yes'; } }]);\nreturn r;",
            namespace: '  export enum K {\n    A,\n    B,\n  }',
          },
          NO_TWIN.numbers,
        ),
      },
    },
    gd_match_wildcard: {
      name: '`gd.match`: wildcard `_`',
      note: 'Write `match: undefined`.',
      cases: {
        last: matched(
          '1, 5, null',
          ['one', 'rest', 'rest'],
          "{ match: 1, do: () => { r = 'one'; } }, { match: undefined, do: () => { r = 'rest'; } }",
          '1, 5, null',
          "1: r = 'one'\n_: r = 'rest'",
        ),
        in_array: matched(
          "[1, 9, 'test'], [1, null, 'test'], [1, 9]",
          ['yes', 'yes', 'none'],
          "{ match: [1, undefined, 'test'], do: () => { r = 'yes'; } }",
          "[1, 9, 'test'], [1, null, 'test'], [1, 9]",
          "[1, _, 'test']: r = 'yes'",
        ),
        with_guard: matched(
          '1, 2',
          ['rest', 'even'],
          "{ match: undefined, when: v % 2 === 0, do: () => { r = 'even'; } }, { match: undefined, do: () => { r = 'rest'; } }",
          '1, 2',
          "_ when v % 2 == 0: r = 'even'\n_: r = 'rest'",
        ),
      },
    },
    gd_match_binding: {
      name: '`gd.match`: binding `var x`',
      note: 'A parameter of the case: `(x) => ({ match: x, do: () => ... })`.',
      cases: {
        whole: matched(
          '1, 5',
          ['one', 'got 5'],
          "{ match: 1, do: () => { r = 'one'; } }, (x) => ({ match: x, do: () => { r = 'got ' + str(x); } })",
          '1, 5',
          "1: r = 'one'\nvar x: r = 'got ' + str(x)",
        ),
        in_array: matched(
          "[3, 9, 'test'], [null, 9, 'test']",
          [[3], [null]],
          "(start) => ({ match: [start, undefined, 'test'], do: () => { r = [start]; } })",
          "[3, 9, 'test'], [null, 9, 'test']",
          "[var start, _, 'test']: r = [start]",
        ),
        same_name_in_two_branches: matched(
          '[1, 5], [2, 6]',
          [5, 60],
          '(x: any) => ({ match: [1, x], do: () => { r = x; } }), (x: any) => ({ match: [2, x], do: () => { r = x * 10; } })',
          '[1, 5], [2, 6]',
          '[1, var x]: r = x\n[2, var x]: r = x * 10',
        ),
        name_of_outer_variable: godot(
          [5, 'outer'],
          {
            run: `
let x = 'outer';
let got: unknown = null;
gd.match(5 as any, [(x) => ({ match: x, do: () => { got = x; } })]);
return [got, x];`,
          },
          { none: 'GDScript refuses a second `x`' },
        ),
        in_lambda: godot(
          [5, 6],
          {
            run: 'let fs: (() => unknown)[] = [];\nfor (let v of [[5], [6]]) gd.match(v, [(x) => ({ match: [x], do: () => { fs.append(() => x); } })]);\nreturn [fs[0]!(), fs[1]!()];',
          },
          'var fs = []\nfor v in [[5], [6]]:\n  match v:\n    [var x]: fs.append(func(): return x)\nreturn [fs[0].call(), fs[1].call()]',
        ),
      },
    },
    gd_match_array: {
      name: '`gd.match`: arrays',
      note: '`...[]` at the end stands for `..`, any further elements.',
      cases: {
        exact: matched(
          "[], [1, 3, 'test', null], [1, 3]",
          ['empty', 'four', 'none'],
          "{ match: [], do: () => { r = 'empty'; } }, { match: [1, 3, 'test', null], do: () => { r = 'four'; } }",
          "[], [1, 3, 'test', null], [1, 3]",
          "[]: r = 'empty'\n[1, 3, 'test', null]: r = 'four'",
        ),
        open_ended: matched(
          '[42], [42, 1, 2], [1, 42], 42, null',
          ['yes', 'yes', 'none', 'none', 'none'],
          "{ match: [42, ...[]], do: () => { r = 'yes'; } }",
          '[42], [42, 1, 2], [1, 42], 42, null',
          "[42, ..]: r = 'yes'",
        ),
        nested: matched(
          '[1, [2, 3]], [1, [2, 4]], [1, 2]',
          [3, 4, 'none'],
          '(x) => ({ match: [1, [2, x]], do: () => { r = x; } })',
          '[1, [2, 3]], [1, [2, 4]], [1, 2]',
          '[1, [2, var x]]: r = x',
        ),
        typed_and_packed: matched(
          'this.ints, PackedInt32Array([1, 2])',
          ['yes', 'none'],
          "{ match: [1, 2], do: () => { r = 'yes'; } }",
          'ints, PackedInt32Array([1, 2])',
          "[1, 2]: r = 'yes'",
          { members: '  ints: int[] = [1, 2];' },
          'var ints: Array[int] = [1, 2]',
        ),
        only_open: matched(
          '[], [1], {}',
          ['yes', 'yes', 'none'],
          "{ match: [...[]], do: () => { r = 'yes'; } }",
          '[], [1], {}',
          "[..]: r = 'yes'",
        ),
      },
    },
    gd_match_dictionary: {
      name: '`gd.match`: dictionaries',
      note: '`...{}` at the end stands for `..`, any further keys.',
      cases: {
        exact: matched(
          "{}, { name: 'Bo' }, { name: 'Bo', age: 3 }, { name: 'Al' }",
          ['empty', 'Bo', 3, 'none'],
          `
      { match: {}, do: () => { r = 'empty'; } },
      { match: { name: 'Bo' }, do: () => { r = 'Bo'; } },
      (age) => ({ match: { name: 'Bo', age: age }, do: () => { r = age; } }),
    `,
          "{}, {'name': 'Bo'}, {'name': 'Bo', 'age': 3}, {'name': 'Al'}",
          "{}: r = 'empty'\n{'name': 'Bo'}: r = 'Bo'\n{'name': 'Bo', 'age': var age}: r = age",
        ),
        open_ended: matched(
          '{ a: 1 }, { a: 1, b: 2 }, { b: 2 }, [1]',
          ['yes', 'yes', 'none', 'none'],
          "{ match: { a: 1, ...{} }, do: () => { r = 'yes'; } }",
          "{'a': 1}, {'a': 1, 'b': 2}, {'b': 2}, [1]",
          "{'a': 1, ..}: r = 'yes'",
        ),
        only_key: matched(
          '{ name: 1, age: 2 }, { name: null, age: null }, { name: 1 }',
          ['both', 'both', 'none'],
          "{ match: { name: undefined, age: undefined }, do: () => { r = 'both'; } }",
          "{'name': 1, 'age': 2}, {'name': null, 'age': null}, {'name': 1}",
          "{'name', 'age'}: r = 'both'",
        ),
        nested: matched(
          '{ pos: [1, 2] }, { pos: { x: 1 } }',
          [2, 'x'],
          "(y) => ({ match: { pos: [1, y] }, do: () => { r = y; } }), { match: { pos: { x: 1 } }, do: () => { r = 'x'; } }",
          "{'pos': [1, 2]}, {'pos': {'x': 1}}",
          "{'pos': [1, var y]}: r = y\n{'pos': {'x': 1}}: r = 'x'",
        ),
        number_keys: matched(
          "gd.dict([[1, 'a']]), { 1: 'a' }",
          ['yes', 'yes'],
          "{ match: { 1: 'a' }, do: () => { r = 'yes'; } }",
          "{1: 'a'}, {1: 'a'}",
          "{1: 'a'}: r = 'yes'",
        ),
        parsed_json: {
          ...godot(
            'yes',
            {
              run: "let r = 'none';\nlet v = JSON.parse_string('{\"kind\": 1}') as any;\ngd.match(v, [{ match: { kind: 1 }, do: () => { r = 'yes'; } }]);\nreturn r;",
            },
            NO_TWIN.numbers,
          ),
        },
      },
    },
    gd_match_multiple: {
      name: '`gd.match`: several patterns, `matchMany`',
      cases: {
        match_many: matched(
          "1, 3, 'x', 4",
          ['small', 'small', 'word', 'none'],
          "{ matchMany: [1, 2, 3], do: () => { r = 'small'; } }, { matchMany: ['x', 'y'], do: () => { r = 'word'; } }",
          "1, 3, 'x', 4",
          "1, 2, 3: r = 'small'\n'x', 'y': r = 'word'",
        ),
        arrays_and_guard: matched(
          '[1, 9], [2], 5, 6',
          ['list', 'list', 'none', 'even'],
          "{ matchMany: [[1, ...[]], [2]], do: () => { r = 'list'; } }, { matchMany: [5, 6], when: v % 2 === 0, do: () => { r = 'even'; } }",
          '[1, 9], [2], 5, 6',
          "[1, ..], [2]: r = 'list'\n5, 6 when v % 2 == 0: r = 'even'",
        ),
      },
    },
    gd_match_guard: {
      name: '`gd.match`: guards with `when`',
      cases: {
        guards: matched(
          '[0, 0], [5, 0], [2, 2], [2, -2], [1, 2]',
          ['origin', 'x-axis', 'y=x', 'y=-x', [1, 2]],
          `
      { match: [0, 0], do: () => { r = 'origin'; } },
      { match: [undefined, 0], do: () => { r = 'x-axis'; } },
      (x: any, y: any) => ({ match: [x, y], when: y === x, do: () => { r = 'y=x'; } }),
      (x: any, y: any) => ({ match: [x, y], when: y === -x, do: () => { r = 'y=-x'; } }),
      (x: any, y: any) => ({ match: [x, y], do: () => { r = [x, y]; } }),
    `,
          '[0, 0], [5, 0], [2, 2], [2, -2], [1, 2]',
          "[0, 0]: r = 'origin'\n[_, 0]: r = 'x-axis'\n[var x, var y] when y == x: r = 'y=x'\n[var x, var y] when y == -x: r = 'y=-x'\n[var x, var y]: r = [x, y]",
        ),
        only_when_matching: matched(
          '1, 2, 2',
          ['none', 'none', 'yes'],
          "{ match: 2, when: this.count() > 1, do: () => { r = 'yes'; } }",
          '1, 2, 2',
          "2 when count() > 1: r = 'yes'",
          {
            members:
              '  n: int = 0;\n  count(): int {\n    this.n += 1;\n    return this.n;\n  }',
          },
          'var n = 0\nfunc count():\n  n += 1\n  return n',
        ),
      },
    },
    gd_match_body: {
      name: '`gd.match`: what a branch may do',
      note: '`return` leaves the method, and variables outside can be changed, unlike in other arrow functions.',
      cases: {
        return: godot(
          ['one', 'end'],
          {
            run: 'return [this.f(1), this.f(9)];',
            members: `
  f(v: int): string {
    gd.match(v, [{ match: 1, do: () => { return 'one'; } }]);
    return 'end';
  }`,
          },
          'return [f(1), f(9)]',
          "func f(v):\n  match v:\n    1: return 'one'\n  return 'end'",
        ),
        changes_locals_and_fields: godot(
          [3, 4],
          {
            run: `
let a: int = 1;
gd.match(1 as any, [{ match: 1, do: () => { a = 3; this.b = 4; } }]);
return [a, this.b];`,
            members: '  b: int = 0;',
          },
          'var a = 1\nmatch 1:\n  1:\n    a = 3\n    b = 4\nreturn [a, b]',
          'var b = 0',
        ),
        value_computed_once: godot(
          ['two', 2],
          {
            run: "let r = '';\ngd.match(this.next() + this.next() - 1, [\n  { match: 1, do: () => { r = 'one'; } },\n  { match: 2, do: () => { r = 'two'; } },\n]);\nreturn [r, this.n];",
            members:
              '  n: int = 0;\n  next(): int {\n    this.n += 1;\n    return this.n;\n  }',
          },
          "var r = ''\nmatch next() + next() - 1:\n  1: r = 'one'\n  2: r = 'two'\nreturn [r, n]",
          'var n = 0\nfunc next():\n  n += 1\n  return n',
        ),
        nested_and_await: godot(
          ['b', 'after'],
          {
            async: true,
            run: "let r: string[] = [];\ngd.match([1, 2] as any, [(x) => ({ match: [1, x], do: async () => {\n  gd.match(x, [{ match: 2, do: () => { r.append('b'); } }]);\n  await (Engine.get_main_loop() as SceneTree).process_frame;\n  r.append('after');\n} })]);\nreturn r;",
          },
          "var r = []\nmatch [1, 2]:\n  [1, var x]:\n    match x:\n      2: r.append('b')\n    await Engine.get_main_loop().process_frame\n    r.append('after')\nreturn r",
        ),
      },
    },
  },
};
