import type { Area } from '../feature.ts';
import { DOC } from './operators-traps.ts';

/** Logs each call, and gives its second argument. */
export const LOGGED = `
  log: string[] = [];
  t(n: string, v: bool): bool {
    this.log.append(n);
    return v;
  }`;

/** The rest of the area of `operators-logical.ts`. */
export const conditions: Area['features'] = {
  op_conditional: {
    name: 'Conditional operator `a ? b : c`',
    cases: {
      nested: {
        run: `
let r: string[] = [];
for (let n of [1, 2, 3, 4]) {
  r.append(n > 2 ? n > 3 ? 'd' : 'c' : n === 1 ? 'a' : 'b');
  r.append((n > 2 ? n < 4 : n > 1) ? 'x' : 'y');
}
return r;`,
      },
      runs_one_side: {
        run: `
let r = this.t('c', true) ? this.t('x', false) : this.t('y', true);
return [r, this.log];`,
        members: LOGGED,
      },
      places: {
        run: `
let yes = true;
let f = (n: int) => n > 1 ? 'many' : 'one';
let list = [yes ? 1 : 2, 1 + (yes ? 2 : 3) * 2];
let d = { k: yes ? 'y' : 'n' };
return [f(2), list, d, this.kind, this.pick(), len(yes ? 'abc' : ''), (yes ? [1, 2] : [3])[1], (yes ? f : f)(1)];`,
        members: `
  kind: string = 1 > 2 ? 'a' : 'b';
  pick(n: int = 2 > 1 ? 5 : 6): int {
    return n > 5 ? n : -n;
  }`,
      },
      statement: {
        run: `
let yes = true;
yes ? this.t('a', true) : this.t('b', true);
!yes ? this.t('c', true) : this.t('d', true);
return this.log;`,
        members: LOGGED,
      },
      awaited: {
        run: `
let yes = true;
let r = yes ? await this.later(1) : await this.later(2);
return [r, (await this.later(0)) ? 'x' : 'y', this.log];`,
        members: `
  log: int[] = [];
  async later(n: int): Promise<int> {
    this.log.append(n);
    return n;
  }`,
        async: true,
      },
      conditions: {
        run: `
let zero: int = 0; let s = ''; let any: any = 0.5; let d: Record<string, int> = { k: 1 };
return [zero ? 1 : 2, s ? 1 : 2, any ? 1 : 2, d['z'] ? 1 : 2, d['k'] ? 1 : 2, this ? 1 : 2];`,
      },
      nan: {
        run: `
let zero: float = 0;
return zero / zero ? 1 : 2;`,
        status: 'differs',
        gives: 1,
        doc: 'caveats: `NaN` in a condition',
      },
      empty_array: {
        run: `
let list: int[] = [];
return list ? 1 : 2;`,
        status: 'refused',
        by: 'converter',
        says: 'An array is always true',
      },
      typed_places: {
        run: `
let yes = bool(1);
let a: int[] = yes ? [1] : []; let b: float[] = yes ? [1] : [2]; let d: Dictionary<string, float> = yes ? { k: 3 } : {}; let x: int | null = yes ? null : 1;
a.append(2); b.append(5);
return [a, b[0]! / 2, b[1]! / 2, d['k']! / 2, x];`,
      },
      without_a_type: {
        run: `
let yes = bool(1);
let n = yes ? 7 : 2;
return [n / 2, (yes ? 3 : 1) / 2];`,
      },
      int_or_float: {
        run: `
let whole = true;
let step = whole ? 1 : 0.5;
return step / 2;`,
      },
      int_or_float_annotated: {
        run: `
let whole = true;
let step: float = whole ? 1 : 0.5;
return [step / 2, this.half(whole ? 3 : 0.5)];`,
        members: `
  half(x: float): float {
    return x / 2;
  }`,
      },
    },
  },
  op_comma: {
    name: 'Comma operator `a, b`',
    note: 'Each part takes a line of its own in the `.gd`.',
    cases: {
      value: {
        run: `
let a: int = 1;
let r = (a += 1, a * 2);
return r;`,
      },
      loop_step: {
        run: `
let r: int[] = [];
for (let i: int = 0, j: int = 3; i < j; i++, j--) r.append(i * 10 + j);
return r;`,
      },
      statement: {
        run: `
let a: int = 1; let b: int = 2;
a++, b++;
return [a, b];`,
      },
    },
  },
  op_truthiness: {
    name: 'Truthy and falsy values',
    note: 'A condition on an array, a dictionary or a vector that is never `null` is an error.',
    cases: {
      numbers_and_strings: {
        run: `
let zero: int = 0; let none: float = 0; let e = ''; let s = '0'; let t = 'false'; let neg: int = -1; let r: int[] = [];
if (zero) r.append(1);
if (none) r.append(2);
if (-none) r.append(3);
if (e) r.append(4);
if (s) r.append(5);
if (neg) r.append(6);
if (none + 0.1) r.append(7);
if (t) r.append(8);
return r;`,
      },
      objects: {
        run: `
let none: RefCounted | null = null; let f: any = () => 0;
return [none ? 1 : 2, this ? 1 : 2, f ? 1 : 2, this.o ? 1 : 2, bool(1) ? 1 : 2];`,
        members: '  o: RefCounted | null = null;',
      },
      nullable_values: {
        js: false,
        expect: [1, 1, 1, 2, 2, 1, true],
        run: `
let at: Vector2 | null = this.zero(); let list: int[] | null = this.empty(); let d: Record<string, int> = { a: 0 };
let packed: PackedStringArray | null = PackedStringArray();
return [at ? 1 : 2, list ? 1 : 2, packed ? 1 : 2, this.none ? 1 : 2, d['b'] ? 1 : 2, this.mixed ? 1 : 2, !!at];`,
        members: `
  none: Vector2 | null = null;
  mixed: Node | Vector2 | null = Vector2.ZERO;
  zero(): Vector2 | null {
    return Vector2.ZERO;
  }
  empty(): int[] | null {
    return [];
  }`,
      },
      several_types: {
        run: `
const f = (x: int[] | string) => (x ? 1 : 2);
return f([]);`,
        status: 'refused',
        by: 'converter',
        says: 'Whether this is true differs',
      },
      empty_array_in_any: {
        run: `
const f = (x: any) => (x ? 1 : 2);
return [f([]), f({}), f(null), f('a')];`,
        status: 'differs',
        gives: [2, 2, 2, 1],
        doc: DOC.truthy,
      },
      filled_collections: {
        run: `
let list = [0]; let d = { a: null };
return [list ? 1 : 2, d ? 1 : 2, !list, d && list ? 1 : 2];`,
        status: 'refused',
        by: 'converter',
        says: 'An array is always true',
      },
      any_and_missing: {
        run: `
let values: any[] = [0, 0.5, '', 'a', null, false, true, -1]; let d: { n?: int } = {}; let r: int[] = [];
for (let x of values) r.append(x ? 1 : 0);
while (d.n) r.append(9);
return [r, d.n ? 1 : 2, this.opt ? 1 : 2];`,
        members: `
  opt?: RefCounted;`,
      },
      nan: {
        run: `
let zero: float = 0; let nan: float = zero / zero;
return [nan ? 1 : 2, !nan];`,
        status: 'differs',
        gives: [1, false],
        doc: 'caveats: `NaN` in a condition',
      },
      empty_array: {
        run: `
let list: int[] = []; let n: int = 0;
if (list) n = 1;
return [n, list ? 1 : 2];`,
        status: 'refused',
        by: 'converter',
        says: 'An array is always true',
      },
      empty_dictionary: {
        run: `
let d = {};
return d ? 1 : 2;`,
        status: 'refused',
        by: 'converter',
        says: 'An object is always true',
      },
      empty_or_null: {
        run: `
let r: string[] = [];
for (let save of [null, [], [1]] as (int[] | null)[]) r.append(save ? 'loaded' : 'none');
return r;`,
      },
      zero_vector: {
        run: `
let target: Vector2 | null = Vector2.ZERO;
return target ? 1 : 2;`,
        js: false,
        expect: 1,
      },
    },
  },
};
