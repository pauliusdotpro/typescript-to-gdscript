import type { FeatureCase } from '../feature.ts';

/** Tells what an array or a dictionary is typed as, which TypeScript can't. */
const KIND = `
  kind(v: any): string {
    const l: any = v;
    return gd.eval<string>('("ints" if l is Array[int] else "scores" if l is Dictionary[String, int] else "untyped")');
  }`;

/** JavaScript has no \`JSON.parse_string\`, so each says what it has to give. */
const json = (
  expect: unknown,
  run: string,
  more: Partial<FeatureCase> = {},
): FeatureCase => ({ run, js: false, expect, ...more });

const HERO = '{"ids": [1, 2], "hp": 5}';
const HERO_TYPE = '{ ids: int[]; hp: int }';
const READ = '[str(hero.hp), hero.ids.has(1), this.kind(hero.ids)]';
const TYPED = ['5', true, 'ints'];

/** What a type says about a value that comes from JSON. */
export const jsonTypes: Record<string, FeatureCase> = {
  every_kind_of_member: json(
    ['5', '1', 'ints', 'scores', true, '2', 'run', ['1', 'a', '3'], '7'],
    `
const save = JSON.parse_string(\`{
  "hp": 5, "ids": [1, 2], "scores": {"a": 1}, "items": [{"id": 1, "tags": ["x"]}],
  "grid": [[1, 2], [3]], "mode": 1, "modes": [0, 1], "pos": [1, "a", 3], "best": 7
}\`) as Save;
let mode = '';
switch (save.mode) {
  case $C.Mode.RUN:
    mode = 'run';
}
return [
  str(save.hp), str(save.items[0]!.id), this.kind(save.ids), this.kind(save.scores),
  save.grid[0]!.has(2), str(save.grid[0]![1]), mode, save.pos.map((x) => str(x)), str(save.best),
];`,
    {
      members: KIND,
      namespace: 'export enum Mode { IDLE, RUN }',
      top: `
type Item = { id: int; tags: string[] };
type Save = {
  hp: int; ids: int[]; scores: Dictionary<string, int>; items: Item[]; grid: int[][];
  mode: $C.Mode; modes: $C.Mode[]; pos: [int, string, int]; best: int | null; missing?: int;
};`,
    },
  ),
  type_that_contains_itself: json(
    ['1', '2', '3'],
    `
const tree = JSON.parse_string('{"id": 1, "kids": [{"id": 2, "kids": [{"id": 3}]}]}') as Tree;
return [str(tree.id), str(tree.kids![0]!.id), str(tree.kids![0]!.kids![0]!.id)];`,
    { top: 'type Tree = { id: int; kids?: Tree[] };' },
  ),
  number_keys: json(
    ['one', '2', true],
    `
const d = JSON.parse_string('{"names": {"1": "one"}, "levels": {"3": 2}}') as {
  names: Record<int, string>; levels: Dictionary<int, int>;
};
return [d.names[1], str(d.levels[3]!), 3 in d.levels];`,
  ),
  union_told_apart_by_a_number: json(
    ['1', '2.0', '3'],
    `
const read = (text: string): string => {
  const s = JSON.parse_string(text) as Save;
  if (s.v === 1) return str(s.n);
  return s.v === 2 ? str(s.n) : str(s.list[0]);
};
return [read('{"v": 1, "n": 1}'), read('{"v": 2, "n": 2}'), read('{"v": 3, "list": [3]}')];`,
    {
      top: 'type Save = { v: 1; n: int } | { v: 2; n: float } | { v: 3; list: int[] };',
    },
  ),
  union_of_values: json(
    ['1', 'yes', true, null, '1.5'],
    `
const s = JSON.parse_string('[1, "yes", true, null]') as (int | string | boolean | null)[];
const x = JSON.parse_string('1.5') as int | float;
return [str(s[0]), s[1], s[2], s[3], str(x)];`,
  ),
  annotated: json(
    [true, '1'],
    `
const list: int[] = JSON.parse_string('[1, 2]') as any;
const o: { a: int } = JSON.parse_string('{"a": 1}') as any;
return [list.has(2), str(o.a)];`,
  ),
  parts_of_an_untyped_value: json(
    [true, '5', '3', '7'],
    `
const raw: any = JSON.parse_string('{"list": [1, 2], "n": 5, "o": {"d": 3}, "last": [7]}');
const list = raw.list as int[];
const n = raw.n as int;
const o = raw['o'] as { d: int };
let last = 0;
for (const x of raw.last) last = x as int;
return [list.has(2), str(n), str(o.d), str(last)];`,
  ),
  parts_of_a_loosely_typed_value: json(
    [true, '5'],
    `
const raw = JSON.parse_string('{"list": [1, 2], "n": 5}') as Record<string, any>;
return [(raw['list'] as int[]).has(2), str(raw['n'] as int)];`,
  ),
  through_a_parameter: json(
    TYPED,
    `return this.load(JSON.parse_string('${HERO}'));`,
    {
      members: `${KIND}
  load(data: any) {
    const hero = data as ${HERO_TYPE};
    return ${READ};
  }`,
    },
  ),
  through_a_result: json(
    TYPED,
    `const hero = this.load() as ${HERO_TYPE};\nreturn ${READ};`,
    {
      members: `${KIND}
  load(): unknown {
    const text = '${HERO}';
    return JSON.parse_string(text);
  }`,
    },
  ),
  through_a_field: json(
    TYPED,
    `
this.raw = JSON.parse_string('${HERO}');
const hero = this.raw as ${HERO_TYPE};
return ${READ};`,
    { members: `${KIND}\n  raw: any = {};` },
  ),
  through_another_file: json(
    TYPED,
    `const hero = load_it('${HERO}') as ${HERO_TYPE};\nreturn ${READ};`,
    {
      members: KIND,
      top: "import { load_it } from './ty_json_loader';",
      files: {
        ty_json_loader:
          'export function load_it(text: string): unknown {\n  return JSON.parse_string(text);\n}\n',
      },
    },
  ),
  returned_with_a_type: json(
    TYPED,
    `const hero = this.load();\nreturn ${READ};`,
    {
      members: `${KIND}
  load(): ${HERO_TYPE} {
    return JSON.parse_string('${HERO}') as any;
  }`,
    },
  ),
  data_of_a_parser: json(
    TYPED,
    `
const parser = new JSON();
parser.parse('${HERO}');
const hero = parser.data as ${HERO_TYPE};
return ${READ};`,
    { members: KIND },
  ),
  copy: json(
    TYPED,
    `
const first: ${HERO_TYPE} = { ids: [1, 2], hp: 5 };
const hero = JSON.parse_string(JSON.stringify(first)) as typeof first;
return ${READ};`,
    { members: KIND },
  ),
  computed_types: json(
    ['5', '1', true],
    `
const a = JSON.parse_string('{"hp": 5}') as Pick<Hero, 'hp'>;
const b = JSON.parse_string('{"at": {"id": 1}}') as Partial<Hero>;
const c = JSON.parse_string('[4]') as Hero['ids'];
return [str(a.hp), str(b.at!.id), c.has(4)];`,
    { top: 'type Hero = { hp: int; at: { id: int }; ids: int[] };' },
  ),
  in_an_inner_class: json('5', 'return str(new $C.Loader().load().hp);', {
    namespace: `
export class Loader extends RefCounted {
  load(): { hp: int } {
    return JSON.parse_string('{"hp": 5}') as { hp: int };
  }
}`,
  }),
  missing_and_wrong_values: json(
    [null, true, 'x', null],
    `
const nothing = JSON.parse_string('null') as ${HERO_TYPE} | null;
const d = JSON.parse_string('{"a": "x"}') as { a: int; b: int };
return [nothing, nothing === null, d.a, d.b];`,
  ),
  not_from_json: json(
    [5, 'x'],
    `
const d: Dictionary = { a: 5 };
return [d.get('a') as int, this.get('t') as string];`,
    { members: "  t = 'x';" },
  ),
  type_parameter: {
    ...json('5.0', `return str(this.load<{ n: int }>('{"n": 5}').n);`, {
      members:
        '  load<T>(text: string): T {\n    return JSON.parse_string(text) as T;\n  }',
    }),
    expect: '5',
    status: 'warned',
    says: 'All numbers in parsed JSON are floats',
    gives: '5.0',
  },
};
