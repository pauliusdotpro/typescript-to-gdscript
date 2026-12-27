import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { join } from 'path';
import * as ts from '../../src/typescript/index.ts';
import { convertTsToGd } from '../../src/converter/ts-to-gd/index.ts';
import { GodotProject, parseGodotJson } from '../godot-project.ts';

const TYPINGS = join(__dirname, '..', '..', 'typings', 'index.d.ts');
const project = new GodotProject('runtime-cases');

/**
 * What converted code COMPUTES in Godot. A fixture pins the text, and Godot's
 * check of it says that it parses; neither notices an expression that groups
 * another way than in TypeScript. Each case is the body of a method; `members`
 * and `top` go next to it. For code that means the same in JavaScript, a case in
 * `tests/runtime/` says less: it gets its expected value from there.
 */
interface Case {
  name: string;
  body: string;
  expected: unknown;
  members?: string;
  top?: string;
}

const PARAMS = 'a: int, b: int, c: int, p: boolean, q: boolean';
const ARGS = '7, 3, 2, true, false';

const CASES: Case[] = [
  // ---- Grouping ----
  {
    name: 'a ternary in the true branch of a ternary',
    body: `return [1, 5, 0].map((hp: int) => hp > 0 ? hp < 3 ? 'low' : 'ok' : 'dead');`,
    expected: ['low', 'ok', 'dead'],
  },
  {
    name: '** groups to the right',
    body: 'return [c ** b ** c, (c ** b) ** c, -(c ** b), (-c) ** b];',
    expected: [512, 64, -8, -8],
  },
  {
    name: '! binds tighter than a comparison',
    body: 'return [!p === q, !(p === q), !p === !q, p === !q === q, !a === q];',
    expected: [true, true, false, false, true],
  },
  {
    name: 'comparisons do not chain',
    body: `let d = { k: 1 }; return [a > b !== b > c, p === a > b, 'k' in d === true, (a > b) === ('z' in d)];`,
    expected: [false, true, true, false],
  },
  {
    name: 'a condition may mix || with values',
    body: `let s = ''; return [c || s ? 'x' : 'y', (a - 7) || s ? 'x' : 'y'];`,
    expected: ['x', 'y'],
  },
  {
    name: 'gd helpers as operands',
    body: `return [
      gd.ops.mul(p ? a : b, c), gd.as(a / 2.0, int) + 1, gd.is(p ? a : 1.5, int) === p,
      gd.orNull(p ? a : null) === null, gd.eval<int>('a if q else b') * 2,
    ];`,
    expected: [14, 4, true, false, 6],
  },
  {
    name: 'instanceof and in beside other operators',
    body: `let o = new RefCounted(); return [
      o instanceof RefCounted === p, !(o instanceof RefCounted) || q, !('k' in { k: 1 }) === q,
    ];`,
    expected: [true, false, true],
  },
  {
    name: 'await takes only the call after it',
    body: `return [
      await this.two() + 1, -(await this.two() ** c), await this.two() ** c, !await this.two(),
      await this.made() instanceof RefCounted, (await this.made()).get_class(),
    ];`,
    members: `  async two(): Promise<int> {
    await gd.as(Engine.get_main_loop(), SceneTree)!.process_frame;
    return 2;
  }
  async made(): Promise<RefCounted> {
    await gd.as(Engine.get_main_loop(), SceneTree)!.process_frame;
    return new RefCounted();
  }`,
    expected: [3, -4, 4, false, true, 'RefCounted'],
  },
  {
    name: 'the user keeps their parentheses',
    body: 'return [(a + b) * c, a - (b - c), (p || q) && q, ~(a & b) | c];',
    expected: [20, 6, false, -2],
  },
  // ---- Number keys ----
  {
    name: 'number keys of a dictionary with number keys',
    body: `let d: Dictionary<int, string> = { 1: 'a', 0x10: 'b', [-1]: 'c', 2.5: 'f' };
      let i: int = 16;
      return [d[1], d['1'], d[i], d[-1], d.has(1), 1 in d, d.get(2.5), d.size(), this.costs[20], M.COST[1]];`,
    members: '  costs: Dictionary<int, int> = { 10: 1, 20: 2 };',
    top: 'export namespace M {\n  export const COST: Dictionary<int, int> = { 1: 9 };\n}',
    expected: ['a', 'a', 'b', 'c', true, true, 'f', 4, 2, 9],
  },
  {
    name: 'number keys of a dictionary with string keys',
    body: `let d: Record<string, int> = { 1: 5, '2': 6 }; d[3] = 7; d['3'] += 1;
      return [d[1], d['1'], d[2], d['3'], d.keys(), '3' in d];`,
    expected: [5, 5, 6, 8, ['1', '2', '3'], true],
  },
  {
    name: 'number keys with no declared type go by how they are written',
    body: `let d = { 1: 'a', b: 'b', '3': 'c' };
      let r = 'no';
      gd.match({ 1: 'a' } as any, [{ match: { 1: 'a' }, do: () => { r = 'yes'; } }]);
      return [r, d[1], d['1'], d.b, d[3], d['3']];`,
    expected: ['yes', 'a', 'a', 'b', 'c', 'c'],
  },
  // ---- match ----
  {
    name: 'own fields as case labels',
    body: `let out: string[] = [];
      for (let v of [7, 3, 4, 5, 6, 0] as int[]) {
        switch (v) {
          case this.cfg.limit: out.append('cfg');
          case this.limit: out.append('field');
          case this.getter: out.append('getter');
          case M.shared: out.append('static');
          case M.TOP: out.append('const');
          default: out.append('none');
        }
      }
      return out;`,
    members: `  limit: int = 3;
  cfg: M.Cfg = new M.Cfg();
  static shared: int = 5;
  get getter(): int { return 4; }`,
    top: `export namespace M {
  export const TOP = 6;
  export class Cfg extends RefCounted { limit: int = 7; }
}`,
    expected: ['cfg', 'field', 'getter', 'static', 'const', 'none'],
  },
  // ---- Statements ----
  {
    name: 'for await waits for each element',
    body: `this.later();
      let got: int[] = [];
      for await (const v of [this.one, this.two]) got.append(v);
      for await (const v of [3, 4]) got.append(v);
      return got;`,
    members: `  one = gd.signal<[v: int]>();
  two = gd.signal<[v: int]>();
  async later() {
    let tree = gd.as(Engine.get_main_loop(), SceneTree)!;
    await tree.process_frame;
    this.one.emit(1);
    await tree.process_frame;
    this.two.emit(2);
  }`,
    expected: [1, 2, 3, 4],
  },
  {
    name: 'a commented-out triple quote does not end the comment',
    body: `let x: int = 1;
      /* say "hi" */
      /* C:\\path\\ */
      /*
        """
        x = 99
        """
      */
      return x;`,
    expected: 1,
  },
  {
    name: 'a local that starts fractional stays a float',
    body: `let x = 1.0; x = 3; let y = -1.5; y = 1; let i = 1; i = 3;
      let half = a * 0.5; half = 1;
      return [x / 2, y / 2, i / 2, half / 2];`,
    expected: [1.5, 0.5, 1.5, 0.5],
  },
  {
    name: 'const locals',
    body: `const N = 5, HALF = N * 0.5, NAME = 'a' + 'b', F: float = 3, LIST = [1], ON = !false;
      LIST.append(N);
      let f = () => N + 1;
      switch (5 as int) { case N: return [HALF, NAME, F / 2, LIST, ON, f()]; }
      return null;`,
    expected: [2.5, 'ab', 1.5, [1, 5], true, 6],
  },
  // ---- Calls ----
  {
    name: 'a method of an object type',
    body: `let h: H = { go: (x: int) => x + a, box: { go: (x) => x } };
      let o: { twice(x: int): int } = this;
      return [h.go(1), h.box.go(5), o.twice(4)];`,
    top: 'export type H = { go(x: int): int; box: { go(x: int): int } };',
    members: '  twice(x: int): int { return x * 2; }',
    expected: [8, 5, 8],
  },
  {
    name: 'String() of anything',
    body: `return [String(a), String(1.5), String(p), String('s'), String(StringName('n')), String(NodePath('A/B')), String(a) + '!'];`,
    expected: ['7', '1.5', 'true', 's', 'n', 'A/B', '7!'],
  },
  // ---- Strings: the code units of what TypeScript means ----
  ...(
    [
      ['shared escapes', String.raw`'\b\f\n\r\t\v\\\'\"'`],
      ['the same in double quotes', String.raw`"\b\f\n\r\t\v\\\'\""`],
      ['code points', String.raw`'\x41\u00e9\u{41}\u{1F600}\uD83D\uDE00'`],
      ['unknown escapes', String.raw`"\a\q\ \U0041\8"`],
      ['a backslash', String.raw`'C:\\path\\' + "\\" + '\\n'`],
      ['quotes', `'say "hi"' + "it's" + '"'`],
      ['a line continuation', `'a\\\nb'`],
      ['a template', '`tick \\` ${p} "q" \\a \\n \\${ $ \\x42 ${a}\\t"`'],
      ['a template over two lines', '`a\n  "b"\\\\`'],
      ['direction characters', `'a\u202eb\u200f'`],
    ] as const
  ).map(([name, source]) => ({
    name: `string: ${name}`,
    body: `return ${source};`,
    // eslint-disable-next-line no-new-func -- the source is the list above
    expected: new Function('a', 'p', `return ${source}`)(7, true),
  })),
  // ---- Numbers ----
  {
    name: 'number notations',
    body: 'return [0o17, 0xFF, 0b101, 1_000, .5, 5., 1e3, 0XfF, 0x7fffffffffff];',
    expected: [15, 255, 5, 1000, 0.5, 5, 1000, 255, 0x7fffffffffff],
  },
  {
    name: 'a whole number past 64 bits is a float',
    body: 'return [99999999999999999999, 0xFFFFFFFFFFFFFFFF];',
    expected: [1e20, 2 ** 64],
  },
];

const results: unknown[] = [];
let log = '';

beforeAll(async () => {
  const files = CASES.map(({ body, members, top }, i) => {
    const rename = (text = '') => text.replace(/\bM\b/g, `Case${i}`);
    project.write(
      `case${i}.ts`,
      `${rename(top)}\nexport class Case${i} extends RefCounted {\n` +
        `${rename(members)}\n  async run(${PARAMS}): Promise<any> {\n` +
        `      ${rename(body)}\n  }\n}\n`,
    );
    return join(project.dir, `case${i}.ts`);
  });
  const program = ts.createProgram([...files, TYPINGS], {
    target: ts.ScriptTarget.ESNext,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    strict: true,
    noEmit: true,
    noLib: true,
    types: [],
  });
  files.forEach((filePath, i) => {
    const { code, diagnostics } = convertTsToGd({
      filePath,
      rootDir: project.dir,
      program,
    });
    const errors = diagnostics.filter((d) => d.severity === 'error');
    expect(errors, CASES[i]!.name).toEqual([]);
    project.write(`case${i}.gd`, code);
  });
  project.write(
    'main.gd',
    `extends SceneTree
func _init():
	process_frame.connect(go, CONNECT_ONE_SHOT)
func go():
	for i in ${CASES.length}:
		var script = load("res://case%d.gd" % i)
		var value = "does not parse"
		if script != null and script.can_instantiate():
			value = await script.new().run(${ARGS})
		print("CASE ", i, " ", Marshalls.utf8_to_base64(JSON.stringify(value)))
	quit()
`,
  );
  await project.registerClasses();
  const run = await project.run(['--script', 'res://main.gd']);
  log = run.stderr;
  for (const [, i, value] of run.stdout.matchAll(/^CASE (\d+) (\S+)/gm)) {
    results[Number(i)] = parseGodotJson(value!);
  }
}, 180_000);

afterAll(() => project.remove());

describe('TS to GD: what the output computes in Godot', () => {
  CASES.forEach(({ name, expected }, i) => {
    it(name, () => {
      const errors = log
        .split('\n')
        .filter((l, at, all) => all[at + 1]?.includes(`case${i}.gd`));
      expect({ value: results[i], errors }).toEqual({
        value: expected,
        errors: [],
      });
    });
  });
});
