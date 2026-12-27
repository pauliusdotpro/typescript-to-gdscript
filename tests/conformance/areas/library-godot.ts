import type { Area } from '../feature.ts';

const SAVE = `type Save = { hp: int; items: int[] };
const save = JSON.parse_string('{"hp": 5, "items": [1, 2]}') as Save;`;

/** What to write instead of a method of JavaScript, where that has traps of its own. */
export const libraryGodot: Area = {
  title: 'Godot methods in place of JavaScript’s',
  section: 'godot',
  features: {
    li_gd_json_parse_string: {
      name: '`JSON.parse_string()`',
      note: 'Cast it to the type it has: `JSON.parse_string(text) as Save`. Without a type, every number is a float.',
      cases: {
        nested: {
          run: `return JSON.parse_string('{"a": [1.5, "x", true, null], "b": {}}');`,
          js: false,
          expect: { a: [1.5, 'x', true, null], b: {} },
        },
        value: {
          run: `return [JSON.parse_string('5.5'), JSON.parse_string('"a"'), JSON.parse_string('null')];`,
          js: false,
          expect: [5.5, 'a', null],
        },
        int_variable: {
          run: `${SAVE} const hp: int = save.hp; return hp / 2;`,
          js: false,
          expect: 2.5,
        },
        int_parameter: {
          run: `${SAVE} return this.half(save.hp);`,
          members: '  half(n: int): int { return n / 2; }',
          js: false,
          expect: 2,
        },
        assign: {
          run: `${SAVE} const items: int[] = []; items.assign(save.items); return [items.has(1), items[1]! / 2];`,
          js: false,
          expect: [true, 1],
        },
        compare: {
          run: `${SAVE} return [save.hp === 5, save.hp > 4, save.items[0] === 1];`,
          js: false,
          expect: [true, true, true],
        },
        division: {
          run: `${SAVE} return save.hp / 2;`,
          js: false,
          expect: 2.5,
        },
        in_switch: {
          run: `${SAVE} switch (save.hp) { case 5: return 'five'; default: return 'other'; }`,
          js: false,
          expect: 'five',
        },
        has: {
          run: `${SAVE} return save.items.has(1);`,
          js: false,
          expect: true,
        },
        text: {
          run: `${SAVE} return \`hp \${save.hp}\`;`,
          js: false,
          expect: 'hp 5',
        },
        key: {
          run: `${SAVE} const names = gd.dict<any, any>([[5, 'a']]); return names.get(save.hp);`,
          js: false,
          expect: 'a',
        },
        large: {
          run: `const n: int = (JSON.parse_string('[9007199254740993]') as int[])[0]!; return n == 9007199254740993;`,
          js: false,
          expect: true,
          status: 'differs',
          gives: false,

          doc: 'caveats: Other number arithmetic',
        },
      },
    },
    li_gd_array_has: {
      name: '`Array.has()` and `Array.find()`',
      note: 'They compare arrays and dictionaries by content. In an array without a type, `2` is not `2.0`.',
      cases: {
        value: {
          run: "const a: int[] = [1, 2]; const b: string[] = ['x']; return [a.has(2), a.has(3), a.find(2), a.find(3), b.has('x'), b.has('')];",
          js: false,
          expect: [true, false, 1, -1, true, false],
        },
        int_in_floats: {
          run: 'const a: float[] = [1, 2]; const n: int = 2; return [a.has(2), a.has(n), a.find(n)];',
          js: false,
          expect: [true, true, 1],
        },
        content: {
          run: 'const a: int[][] = [[1]]; return [a.has([1]), a.find([1])];',
          js: false,
          expect: [true, 0],
        },
        null: {
          run: 'const a: (int | null)[] = [1, null]; return [a.has(null), a.find(null)];',
          js: false,
          expect: [true, 1],
        },
        untyped: {
          run: 'const a: unknown[] = [1.5, 2]; const n: float = 2; return [a.has(n), a.find(n)];',
          js: false,
          expect: [true, 1],
        },
      },
    },
    li_gd_sort_custom: {
      name: '`Array.sort_custom()`',
      note: 'The function says whether the first one comes before the second. Equal elements may change places.',
      cases: {
        numbers: {
          run: 'const a: int[] = [10, 9, 100, 1]; a.sort_custom((x, y) => x < y); return a;',
          js: false,
          expect: [1, 9, 10, 100],
        },
        down: {
          run: 'const a: int[] = [10, 9, 100, 1]; a.sort_custom((x, y) => x > y); return a;',
          js: false,
          expect: [100, 10, 9, 1],
        },
        objects: {
          run: "const a: { n: int; s: string }[] = [{ n: 2, s: 'b' }, { n: 1, s: 'a' }]; a.sort_custom((x, y) => x.n < y.n); return a.map((x) => x.s);",
          js: false,
          expect: ['a', 'b'],
        },
        then_by: {
          run: "const a: { n: int; s: string }[] = [{ n: 1, s: 'b' }, { n: 0, s: 'c' }, { n: 1, s: 'a' }]; a.sort_custom((x, y) => (x.n != y.n ? x.n < y.n : x.s < y.s)); return a.map((x) => x.s);",
          js: false,
          expect: ['c', 'a', 'b'],
        },
        method: {
          run: 'const a: int[] = [3, 1, 2]; a.sort_custom(this.before); return a;',
          members: '  before(x: int, y: int): bool { return x < y; }',
          js: false,
          expect: [1, 2, 3],
        },
        difference: {
          run: 'const a: int[] = [2, 3, 1]; a.sort_custom((x, y) => x - y); return a;',
          js: false,
          status: 'refused',
          by: 'typescript',
          says: "Type 'number' is not assignable to type 'boolean'.",
        },
      },
    },
  },
};
