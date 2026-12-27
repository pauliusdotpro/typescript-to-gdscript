import type { Area } from '../feature.ts';

export const typesBasic: Area = {
  title: 'Basic types',
  section: 'types',
  features: {
    ty_number: {
      name: '`number`',
      note: 'Write `int` for whole numbers and `float` for the rest. `number` is a `float`.',
      cases: {
        written: {
          run: `
const a: number = 7;
let b: number = 3;
b += 2;
return [a / 2, b / 2, this.half(5), this.field / 2];`,
          members: `
field: number = 9;
half(n: number): number { return n / 2; }`,
        },
        ints_divided_for_a_float: {
          run: `
const done: int = 1;
const total: int = 4;
const part: float = done / total;
return part;`,
        },
        int_to_a_negative_power: {
          run: 'const n: int = 10; return n ** -2;',
        },
        float_cast_to_int: {
          run: 'const x: float = 7.9; return x as int;',
        },
        int_and_float: {
          run: `
const i: int = 7;
const f: float = 7;
return [i / 2, f / 2];`,
        },
        not_written: {
          run: `
const a = 7;
return [a / 2, this.width() / 2, this.speed / 4];`,
          members: `
speed = 10;
width() { return 5; }`,
        },
        fraction_into_int: {
          run: `
const f: float = 7.9;
const i: int = f;
return [i, this.take(f)];`,
          members: 'take(n: int): number { return n; }',
          status: 'warned',
          gives: [7, 7],
          says: 'may have a fraction',
        },
        ints_divided_into_float: {
          run: `
const done: int = 1;
const total: int = 4;
const part: float = done / total;
return part;`,
        },
        cases_of_a_number: {
          run: `
return [1, 2].map((n: number) => this.name_of(n));`,
          members: `
name_of(n: number): string {
  switch (n) {
    case 1: return 'one';
    default: return 'other';
  }
}`,
        },
        in_text: {
          run: `
const n: number = 3;
return \`level \${n}\`;`,
        },
        as_dictionary_key: {
          run: `
const names: Record<number, string> = { 1: 'one', 2: 'two' };
const key: number = 2;
return names[key] === 'two';`,
        },
        as_array_index: {
          run: `
const list = ['a', 'b', 'c'];
const i: number = 1;
return [list[i], list[i + 1]];`,
        },
        remainder_and_bits: {
          run: `return [this.rest(7), this.bit(7)];`,
          members: `
rest(n: number): number { return n % 4; }
bit(n: number): number { return n & 1; }`,
        },
        loop_counter: {
          run: `
const out: string[] = [];
for (let i: number = 0; i < 2; i++) out.append(str(i));
return out;`,
          status: 'differs',
          gives: ['0.0', '1.0'],
          doc: 'caveats: Text of a value',
        },
        fraction_and_sign: {
          run: `
const a: number = -3;
const b: number = 0.1;
return [a / 2, b + 0.2, -a, a * 1.5];`,
        },
        nan_and_infinity: {
          run: `
const zero: number = 0;
const n: number = zero / zero;
return [n, 1 / zero, -1 / zero, n === n];`,
        },
        negative_zero: {
          run: `
const zero: number = 0;
return [-zero, zero * -1];`,
          status: 'differs',
          gives: [0, 0],
          doc: 'caveats: Other number arithmetic',
        },
        number_over_53_bits: {
          run: `
const n: number = 9007199254740992;
return n + 1;`,
        },
        from_json: {
          run: `
const n = JSON.parse_string('3') as int;
return \`level \${n}\`;`,
          js: false,
          expect: 'level 3',
        },
        int_over_53_bits: {
          run: `
const n: int = 9007199254740992;
return [n + 1, n * n > 0];`,
          status: 'differs',
          gives: ['<int 9007199254740993>', false],
          doc: 'caveats: other number arithmetic',
        },
      },
    },
    ty_string: {
      name: '`string`',
      cases: {
        written: {
          run: `
const a: string = 'x';
let b: string = '';
b += a + 'y';
return [b, this.twice(b), this.field];`,
          members: `
field: string = 'f';
twice(s: string): string { return s + s; }`,
        },
        nullable: {
          run: `
let s: string | null = null;
const was_null = s === null;
s = 'x';
return [was_null, s + 'y'];`,
        },
        string_name_value: {
          run: `
const n: string = StringName('jump');
return [n === 'jump', n + 's'];`,
          js: false,
          expect: [true, 'jumps'],
        },
        compared: {
          run: `
const a: string = 'ab';
return [a === 'a' + 'b', a < 'b', a === 'AB'];`,
        },
        joined_with_a_number: {
          run: `
const n: int = 5;
const s: string = 'a' + n;
return s;`,
        },
        null_in_text: {
          run: 'const s: string | null = this.pick(); return `${s}`;',
          members: 'pick(): string | null { return null; }',
        },
        static_field_and_default: {
          run: 'return [$C.title, this.f()];',
          members: `
static title: string = 't';
f(s: string = 'd'): string { return s + '!'; }`,
        },
        length_without_a_call: {
          run: `
const s: string = 'ab';
return s.length;`,
          status: 'refused',
          by: 'converter',
          says: 'is the method itself, not its result. Write',
        },
      },
    },
    ty_boolean: {
      name: '`boolean`',
      cases: {
        written: {
          run: `
let a: boolean = true;
a = !a;
return [a, this.flip(a), this.on];`,
          members: `
on: boolean = false;
flip(b: boolean): boolean { return !b; }`,
        },
        nullable: {
          run: `
let a: boolean | null = null;
const was = a === null;
a = false;
return [was, a === false, a === null];`,
        },
        literal_type: {
          run: `
const yes: true = true;
return [yes, this.never_on(yes)];`,
          members:
            'never_on(b: boolean): false | null { return b ? null : false; }',
        },
        in_text: {
          run: 'const a: boolean = true; return `${a} ${!a}`;',
        },
        compared_with_a_number: {
          run: 'return this.same(true, 1);',
          members: 'same(a: unknown, b: unknown): boolean { return a === b; }',
        },
        given_a_number: {
          run: `
const x: any = 2;
const b: boolean = x;
return b;`,
          status: 'differs',
          gives: true,
          doc: 'transform-rules: Primitive types',
        },
      },
    },
    ty_null_undefined: {
      name: '`null` and `undefined` types',
      note: 'Write `null`. A value that is not set is `null` in Godot.',
      cases: {
        null_in_a_union: {
          run: `
let n: int | null = null;
const before = n === null;
n = 5;
return [before, n + 1, this.pick(false), this.pick(true)];`,
          members:
            "pick(some: boolean): string | null { return some ? 'x' : null; }",
        },
        null_object: {
          run: `
let list: int[] | null = null;
const before = list === null;
list = [1, 2];
return [before, list.size()];`,
        },
        undefined_type: {
          run: `
const x: int | undefined = this.find(3);
const y = this.find(9);
return [x != null ? x + 1 : -1, y == null];`,
          members: `
list: int[] = [1, 3];
find(n: int): int | undefined { return this.list.has(n) ? n : null!; }`,
        },
        undefined_value: {
          run: 'const x = undefined; return x == null;',
          status: 'refused',
          by: 'converter',
          says: 'undefined',
        },
        in_text: {
          run: 'const n: null = null; return `${n}`;',
        },
        value_type_field: {
          run: `
const before = this.n === null;
this.n = 3;
return [before, this.n / 2];`,
          members: 'n: float | null = null;',
        },
      },
    },
    ty_symbol: {
      name: '`symbol`',
      note: 'Godot has no symbols. A unique string or a `StringName` does the job.',
      cases: {
        made_with_symbol: {
          run: `const s: symbol = Symbol('id'); return s === s;`,
          status: 'refused',
          by: 'typescript',
          says: 'not callable',
        },
        as_parameter_type: {
          run: 'return this.is_set(null);',
          members: 'is_set(s: symbol | null): boolean { return s !== null; }',
        },
      },
    },
    ty_unique_symbol: {
      name: '`unique symbol`',
      cases: {
        brand: {
          run: `
const id = this.make(5);
return [id + 1, this.read(id)];`,
          top: `
declare const brand: unique symbol;
type UserId = int & { readonly [brand]: true };`,
          members: `
make(n: int): UserId { return n as UserId; }
read(id: UserId): int { return id * 2; }`,
        },
        branded_float: {
          run: `
const m = 3 as Meters;
return m / 2;`,
          top: `
declare const unit: unique symbol;
type Meters = float & { readonly [unit]: 'm' };`,
        },
        branded_string: {
          run: `
const id = 'a' as Id;
return [id + '!', id === ('a' as Id)];`,
          top: `
declare const kind: unique symbol;
type Id = string & { readonly [kind]: true };`,
        },
      },
    },
    ty_bigint: {
      name: '`bigint`',
      note: 'An `int` has 64 bits in Godot. There is nothing larger.',
      cases: {
        literal: {
          run: `
const a: bigint = 10n;
return a === 10n;`,
          status: 'refused',
          by: 'converter',
          says: 'BigIntLiteral',
        },
        as_type_only: {
          run: 'return this.f(null);',
          members: 'f(n: bigint | null): boolean { return n === null; }',
        },
        calculated: {
          run: `
const a: bigint = 10n;
return a * 2n === 20n;`,
          status: 'refused',
          by: 'converter',
          says: 'BigIntLiteral',
        },
      },
    },
  },
};
