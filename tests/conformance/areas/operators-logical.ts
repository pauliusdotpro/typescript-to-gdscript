import type { Area } from '../feature.ts';
import { conditions, LOGGED } from './operators-conditions.ts';
import {
  logicalValues,
  nullishValues,
  optionalChains,
} from './operators-values.ts';

export const operatorsLogical: Area = {
  title: 'Logical operators and conditions',
  section: 'syntax',
  features: {
    op_logical_and: {
      name: 'Logical AND `a && b`',
      cases: {
        booleans: {
          run: `
let a = true; let b = false;
let r = a && !b;
return [r, a && b, b && a || a, (a && b) === false, [a && a]];`,
        },
        condition: {
          run: `
let n: int = 3; let s = ''; let r: string[] = [];
if (n && !s) r.append('if');
while (n && r.size() < 3) r.append('while');
r.append(n && s ? 'both' : 'one');
if (!(n && s)) r.append('not');
return r;`,
        },
        places: {
          run: `
let f = (x: bool) => x && this.on; let list = [this.on && bool(0)]; let d = { k: this.on && bool(1) };
let r = this.on;
r = r && (await this.wait(bool(0)));
return [f(bool(1)), f(bool(0)), list, d, this.field, this.def(), $C.of(bool(1)), this.got, r];`,
          members: `
  on: bool = true;
  field: bool = 1 > 2 && 3 > 2;
  def(x: bool = this.on && 1 > 2): bool {
    return x;
  }
  static of(x: bool): bool {
    return x && 1 > 2;
  }
  get got(): bool {
    return this.on && this.field;
  }
  async wait(x: bool): Promise<bool> {
    return x;
  }`,
          async: true,
        },
        any_and_json: {
          run: `
let x: any = 'x'; let zero: any = 0; let d = JSON.parse_string('{"n": 0, "s": "a", "on": true}') as { n: int; s: string; on: bool };
return [bool(x && zero), d.n && d.s ? 1 : 2, d.on && d.n ? 1 : 2, !(zero && d.s)];`,
          js: false,
          expect: [false, 2, 2, true],
        },
        nan: {
          run: `
let zero: float = 0; let nan = zero / zero;
return nan && bool(1) ? 1 : 2;`,
          status: 'differs',
          gives: 1,
          doc: 'caveats: `NaN` in a condition',
        },
        empty_array: {
          run: `
let list: int[] = [];
return list && bool(1) ? 1 : 2;`,
          status: 'refused',
          by: 'converter',
          says: 'An array is always true',
        },
        nullable_boolean: {
          run: `
let on: bool | null = this.on;
let r = on && 1 > 0;
return r;`,
          members: `
  on: bool | null = null;`,
        },
        any_value: {
          run: `
let x: any = 0;
let r = x && 'b';
return r;`,
        },
        stops_early: {
          run: `
let r = this.t('a', false) && this.t('b', true);
if (this.t('c', true) && this.t('d', false) && this.t('e', true)) return 'no';
return [r, this.log];`,
          members: LOGGED,
        },
        guards_null: {
          run: `
let o: $C | null = this.o;
return [o !== null && o.n > 1, this !== null && this.n > 1];`,
          members: '  o: $C | null = null;\n  n: int = 5;',
        },
        statement: {
          run: `
let yes = true;
yes && this.t('a', true);
!yes && this.t('b', true);
return this.log;`,
          members: LOGGED,
        },
        value: {
          run: `
let s = 'x';
let r = s && 'def';
return r;`,
        },
        object_value: {
          run: 'return this.o && this.o.n;',
          members: '  o: $C | null = null;\n  n: int = 5;',
        },
        ...logicalValues,
      },
    },
    op_logical_or: {
      name: 'Logical OR `a || b`',
      cases: {
        booleans: {
          run: `
let a = true; let b = false; let f = (x: bool, y: bool) => x || y;
return [a || b, b || b, a || b && b, (a || b) && b, f(false, true), !a || a];`,
        },
        condition: {
          run: `
let n: int = 0; let s = 'x'; let r: string[] = [];
if (n || s) r.append('if');
for (let i: int = 0; n || i < 2; i++) r.append('for');
r.append(n || '' ? 'one' : 'none');
return r;`,
        },
        places: {
          run: `
let f = (x: bool) => x || this.on; let list = [this.on || bool(0)]; let d = { k: this.on || bool(1) };
let r = this.on;
r = r || (await this.wait(bool(0)));
return [f(bool(1)), f(bool(0)), list, d, this.field, this.def(), $C.of(bool(1)), this.got, r];`,
          members: `
  on: bool = true;
  field: bool = 1 > 2 || 3 > 2;
  def(x: bool = this.on || 1 > 2): bool {
    return x;
  }
  static of(x: bool): bool {
    return x || 1 > 2;
  }
  get got(): bool {
    return this.on || this.field;
  }
  async wait(x: bool): Promise<bool> {
    return x;
  }`,
          async: true,
        },
        any_and_json: {
          run: `
let x: any = 'x'; let zero: any = 0; let d = JSON.parse_string('{"n": 0, "s": "a", "on": true}') as { n: int; s: string; on: bool };
return [bool(x || zero), d.n || d.s ? 1 : 2, d.on || d.n ? 1 : 2, !(zero || d.s)];`,
          js: false,
          expect: [true, 1, 1, false],
        },
        nan: {
          run: `
let zero: float = 0; let nan = zero / zero;
return nan || bool(0) ? 1 : 2;`,
          status: 'differs',
          gives: 1,
          doc: 'caveats: `NaN` in a condition',
        },
        empty_array: {
          run: `
let list: int[] = [];
return list || bool(0) ? 1 : 2;`,
          status: 'refused',
          by: 'converter',
          says: 'An array is always true',
        },
        nullable_boolean: {
          run: `
let on: bool | null = this.on;
let r = on || 1 > 0;
return r;`,
          members: `
  on: bool | null = null;`,
        },
        any_value: {
          run: `
let x: any = 0;
let r = x || 'b';
return r;`,
        },
        stops_early: {
          run: `
let r = this.t('a', true) || this.t('b', true);
if (this.t('c', false) || this.t('d', true) || this.t('e', true)) this.log.append('!');
return [r, this.log];`,
          members: LOGGED,
        },
        default_value: {
          run: `
let name = '';
let shown = name || 'nobody';
return shown;`,
        },
        argument: {
          run: `
let list: int[] = []; let n: int = 0;
list.append(n || 5);
return list;`,
        },
        compared: {
          run: `
let n: int = 0;
if ((n || 5) === 5) return 'five';
return 'other';`,
        },
      },
    },
    op_logical_not: {
      name: 'Logical NOT `!a`',
      cases: {
        booleans: {
          run: `
let a = true;
return [!a, !!a, !(a && !a), !a === false, !(1 > 2), [!a]];`,
        },
        values: {
          run: `
let n: int = 0; let s = 'x'; let o: RefCounted | null = null; let f: float = 0.5;
let e = ''; let z = '0';
return [!n, !!n, !s, !e, !o, !this, !!f, !z];`,
        },
        places: {
          run: `
let f = (x: int) => !x; let d: Record<string, int> = { k: 0 }; let any: any = '';
return [f(0), f(2), !d['k'], !d['z'], !any, this.field, this.def(), !(await this.wait(0)), !this.n ? 1 : 2];`,
          members: `
  n: int = 0;
  field: bool = !this.n;
  def(x: bool = !this.field): bool {
    return x;
  }
  async wait(x: int): Promise<int> {
    return x;
  }`,
          async: true,
        },
        nan: {
          run: `
let zero: float = 0; let nan = zero / zero;
return [!nan, !!nan];`,
          status: 'differs',
          gives: [false, true],
          doc: 'caveats: `NaN` in a condition',
        },
        json: {
          run: `
let d = JSON.parse_string('{"n": 0, "s": "", "none": null, "one": 1}') as { n: int; s: string; none: any; one: int };
return [!d.n, !d.s, !d.none, !d.one];`,
          js: false,
          expect: [true, true, true, false],
        },
        empty_array: {
          run: `
let list: int[] = [];
return [!list, !!list];`,
          status: 'refused',
          by: 'converter',
          says: 'An array is always true',
        },
      },
    },
    op_nullish_coalescing: {
      name: 'Nullish coalescing `a ?? b`',
      test262: ['coalesce-expression'],
      cases: {
        value: {
          run: `
let hp: int | null = this.hp;
return hp ?? 10;`,
          members: '  hp: int | null = null;',
        },
        dictionary: {
          run: `
let d: Record<string, int> = { a: 0 };
let r = [d['a'] ?? 5, d['b'] ?? 5];
return r;`,
        },
        condition: {
          run: `
if (this.on ?? true) return 'on';
return 'off';`,
          members: '  on: boolean | null = null;',
        },
        ...nullishValues,
      },
    },
    op_optional_chaining: {
      name: 'Optional chaining `a?.b`',
      note: 'A freed object counts as missing.',
      test262: ['optional-chaining'],
      cases: {
        property: {
          run: `
let o: { n: int } | null = this.o;
return o?.n == null;`,
          members: '  o: { n: int } | null = null;',
        },
        method: {
          run: `
this.o?.hit();
return this.n;`,
          members: `
  o: $C | null = null;
  n: int = 0;
  hit(): void {
    this.n += 1;
  }`,
        },
        index: {
          run: `
let list: int[] | null = this.list;
return list?.[0] == null;`,
          members: '  list: int[] | null = null;',
        },
        call: {
          run: `
this.done?.();
return 1;`,
          members: '  done: (() => void) | null = null;',
        },
        ...optionalChains,
      },
    },
    ...conditions,
  },
};
