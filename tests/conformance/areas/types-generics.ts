import type { Area } from '../feature.ts';
import { objectCases, tupleCases } from './types-shared.ts';

const WRITE_T =
  'Write `3.0` or `float(n)` where `T` is a `float`: Godot does not know what `T` stands for.';

export const typesGenerics: Area = {
  title: 'Generics',
  section: 'types',
  features: {
    ty_generic_function: {
      name: 'Generic functions',
      note: WRITE_T,
      cases: {
        identity: {
          run: `
const s = this.same('x');
const n = this.same<int>(3);
return [s + 'y', n + 1];`,
          members: 'same<T>(x: T): T { return x; }',
        },
        whole_number_as_float: {
          run: 'return this.same<float>(3) / 2;',
          members: 'same<T>(x: T): T { return x; }',
        },
        whole_number_not_written_as_float: {
          run: `
const f: float = this.first([1, 2]);
return [f / 2, this.last(1.5, 3) / 2];`,
          members: `
first<T>(list: T[]): T { return list[0]!; }
last<T>(a: T, b: T): T { return b; }`,
        },
        float_variable: {
          run: `
const speed: float = 3;
return this.same(speed) / 2;`,
          members: 'same<T>(x: T): T { return x; }',
        },
        array_through: {
          run: `
const own: int[] = [1, 2];
const back: int[] = this.same(own);
back.append(3);
return [own.size(), this.count(this.same(own)), this.count(this.same([1]))];`,
          members: `
same<T>(x: T): T { return x; }
count(l: int[]): int { return l.size(); }`,
        },
        makes_an_array: {
          run: `
const a = this.pair(1, 2);
a.append(3);
return a;`,
          members: `pair<T>(a: T, b: T): T[] { return [a, b]; }`,
        },
        array_into_a_typed_place: {
          run: `
const a: int[] = this.pair(1, 2);
return a;`,
          members: `pair<T>(a: T, b: T): T[] { return [a, b]; }`,
          status: 'refused',
          by: 'converter',
          says: 'Array[int]',
        },
        fills_an_array: {
          run: `
const a: float[] = [];
this.add(a, 3);
return a[0]! / 2;`,
          members: 'add<T>(list: T[], x: T): void { list.append(x); }',
        },
        with_callback: {
          run: `return this.apply([1, 3], (n: float) => n / 2);`,
          members: `
apply<T, U>(list: T[], f: (x: T) => U): U[] {
  const out: U[] = [];
  for (const x of list) out.append(f(x));
  return out;
}`,
        },
        lambda: {
          run: `
const last = <T,>(list: T[]): T => list[list.size() - 1]!;
return [last([1, 2]), last(['a', 'b'])];`,
        },
        returns_an_object: {
          run: `
const o: { v: float } = this.box<float>(3);
return o.v / 2;`,
          members: 'box<T>(v: T): { v: T } { return { v }; }',
        },
        static_method: {
          run: `return [$C.or_else(null, 'b'), $C.or_else<float>(null, 3) / 2];`,
          members: `
static or_else<T>(x: T | null, y: T): T { return x !== null ? x : y; }`,
        },
        value_in_text: {
          run: `
const n: number = 3;
return this.show(n);`,
          members: 'show<T>(x: T): string { return `${x}`; }',
        },
      },
    },
    ty_generic_constraint: {
      name: 'Generic constraints `<T extends U>`',
      note: WRITE_T,
      cases: {
        by_property: {
          run: `
const a = this.longest({ name: 'ab', n: 1 }, { name: 'abc', n: 2 });
return a.n;`,
          members: `
longest<T extends { name: string }>(a: T, b: T): T { return len(a.name) > len(b.name) ? a : b; }`,
        },
        by_class: {
          run: `
const c = this.touch(new $C());
return c.hits;`,
          members: `
hits: int = 0;
touch<T extends $C>(c: T): T { c.hits += 1; return c; }`,
        },
        by_key: {
          run: `
const o = { a: 1, b: 'x' };
return [this.read(o, 'a'), this.read(o, 'b'), this.read(this, 'hits')];`,
          members: `
hits: int = 7;
read<T, K extends keyof T>(o: T, key: K): T[K] { return o[key]; }`,
        },
        write_by_key: {
          run: `
const o = { a: 1.5, b: 'x' };
this.put(o, 'a', 3);
this.put(o, 'b', 'y');
return [o.a / 2, o.b];`,
          members:
            'put<T, K extends keyof T>(o: T, key: K, v: T[K]): void { o[key] = v; }',
        },
        by_primitive: {
          run: `return [this.twice('ab'), this.twice('')];`,
          members: `twice<S extends string>(s: S): string { return s + s; }`,
        },
        by_float: {
          run: 'return [this.half(3), this.half(this.n)];',
          members: `
n: int = 5;
half<T extends float>(x: T): float { return x / 2; }`,
        },
        object_with_floats: {
          run: 'return this.half({ v: 3 });',
          members:
            'half<T extends { v: float }>(o: T): float { return o.v / 2; }',
        },
        engine_value: {
          run: 'return this.x_of(Vector2(3, 4));',
          members: 'x_of<T extends { x: float }>(v: T): float { return v.x; }',
          js: false,
          expect: 3,
        },
      },
    },
    ty_generic_default: {
      name: 'Defaults for type parameters `<T = U>`',
      cases: {
        in_an_alias: {
          run: `
const a: Box = { v: 'a' };
const b: Box<int> = { v: 1 };
return [a.v + '!', b.v + 1];`,
          top: 'type Box<T = string> = { v: T };',
        },
        in_a_function: {
          run: `
const list = this.empty();
list.append('a');
return list;`,
          members: 'empty<T = string>(): T[] { return []; }',
        },
        ...objectCases('Box', {
          top: 'type Box<T = float> = { speed: T; level: int; name: string };',
        }),
      },
    },
    ty_generic_interface: {
      name: 'Generic object types and interfaces',
      cases: {
        filled_with_two_types: {
          run: `
const a: Box<string> = { v: 'a', list: ['b'] };
const b: Box<int> = { v: 7, list: [7] };
a.list.append(a.v);
return [a.list, b.v + 1];`,
          top: 'interface Box<T> { v: T; list: T[] }',
        },
        list_of_floats: {
          run: `
const a: Box<float> = { list: [1] };
a.list.append(5);
return [a.list[0]! / 2, a.list[1]! / 2];`,
          top: 'interface Box<T> { list: T[] }',
        },
        filled_with_an_array: {
          run: `
const c: Box<int[]> = { v: [1, 2] };
return this.count(c.v);`,
          top: 'type Box<T> = { v: T };',
          members: 'count(l: int[]): int { return l.size(); }',
        },
        nested: {
          run: `
const o: Box<Pair<float, int>> = { v: { a: 3, b: 3 } };
return [o.v.a / 2, o.v.b % 2];`,
          top: `
type Box<T> = { v: T };
type Pair<A, B> = { a: A; b: B };`,
        },
        result_type: {
          run: `return [this.load(true), this.load(false)].map((r) => (r.ok ? r.value / 2 : r.error));`,
          top: `type Result<T, E = string> = { ok: true; value: T } | { ok: false; error: E };`,
          members: `
load(good: boolean): Result<float> { return good ? { ok: true, value: 3 } : { ok: false, error: 'e' }; }`,
        },
        ...objectCases('Box<float>', {
          top: 'interface Box<T> { speed: T; level: int; name: string }',
        }),
        ...tupleCases('Row<float>', { top: 'type Row<T> = [T, int, string];' }),
      },
    },
    ty_const_type_parameter: {
      name: '`const` type parameters',
      note: WRITE_T,
      cases: {
        literal_kept: {
          run: `
const names = this.keep(['a', 'b']);
const first: 'a' = names[0];
return [first, names.size()];`,
          members:
            'keep<const T extends readonly string[]>(list: T): T { return list; }',
        },
        object: {
          run: `
const o = this.keep({ mode: 'fast', n: 1 });
const m: 'fast' = o.mode;
return [m, o.n];`,
          members: 'keep<const T>(o: T): T { return o; }',
        },
        floats: {
          run: 'return this.keep([1, 3])[1] / 2;',
          members:
            'keep<const T extends readonly float[]>(list: T): T { return list; }',
        },
        object_with_floats: {
          run: 'return this.keep({ v: 3 }).v / 2;',
          members: 'keep<const T extends { v: float }>(o: T): T { return o; }',
        },
        array_into_a_typed_place: {
          run: `
const l: readonly int[] = this.keep([1, 2]);
return l.size();`,
          members:
            'keep<const T extends readonly int[]>(list: T): T { return list; }',
        },
      },
    },
    ty_variance: {
      name: 'Variance annotations `in` and `out`',
      cases: {
        out_and_in: {
          run: `
const s: Source<string> = { get_it: () => 'a' };
const wide: Source<int | string> = s;
const t: Sink<string> = { put: (x) => { this.got = x; } };
t.put('b');
return [wide.get_it(), this.got];`,
          top: `
interface Source<out T> { get_it: () => T }
interface Sink<in T> { put: (x: T) => void }`,
          members: `got: string = '';`,
        },
        floats: {
          run: `
const s: Source<float> = { get_it: () => 3 };
const t: Sink<float> = { put: (x) => { this.got = x; } };
t.put(5);
return [s.get_it() / 2, this.got / 2];`,
          top: `
interface Source<out T> { get_it: () => T }
interface Sink<in T> { put: (x: T) => void }`,
          members: 'got: float = 0;',
        },
        ...objectCases('Box<float>', {
          top: 'type Box<in out T> = { speed: T; level: int; name: string };',
        }),
      },
    },
    ty_instantiation_expression: {
      name: 'Instantiation expressions `f<T>`',
      note: 'Leave the type out, or write a lambda: `(x: string) => f(x)`.',
      cases: {
        of_a_method: {
          run: `
const f = this.same<string>;
return f('a');`,
          members: 'same<T>(x: T): T { return x; }',
          status: 'refused',
          by: 'converter',
          says: 'ExpressionWithTypeArguments',
        },
        of_a_lambda: {
          run: `
const same = <T,>(x: T): T => x;
const same_string = same<string>;
return same_string('a');`,
          status: 'refused',
          by: 'converter',
          says: 'ExpressionWithTypeArguments',
        },
        replaced_by_a_lambda: {
          run: `
const f = (x: string) => this.same(x);
const g = this.same;
return [f('a'), g('b')];`,
          members: 'same<T>(x: T): T { return x; }',
        },
        in_a_type: {
          run: `
const o: Made = { v: 3 };
return o.v / 2;`,
          top: `
declare function box<T>(v: T): { v: T };
type Made = ReturnType<typeof box<float>>;`,
        },
      },
    },
    ty_generic_inference: {
      name: 'Type inference',
      cases: {
        from_a_callback: {
          run: `
const r = this.fold([1, 2, 3], '', (acc, n) => acc + str(n));
return r + '!';`,
          members: `
fold<T, R>(list: T[], start: R, f: (acc: R, x: T) => R): R {
  let acc = start;
  for (const x of list) acc = f(acc, x);
  return acc;
}`,
        },
        from_another_member: {
          run: 'return this.chain({ make: () => 3, use: (n) => n + 1 });',
          members:
            'chain<T>(o: { make: () => T; use: (x: T) => int }): int { return o.use(o.make()); }',
        },
        fold_to_a_float: {
          run: `
const r = this.fold<int, float>([3], 0, (acc, n) => acc + n);
return r / 2;`,
          members: `
fold<T, R>(list: T[], start: R, f: (acc: R, x: T) => R): R {
  let acc = start;
  for (const x of list) acc = f(acc, x);
  return acc;
}`,
        },
        best_common_type: {
          run: `
const l = [1.5, 3];
return [l[0]! / 2, l[1]! / 2];`,
        },
        of_a_result: {
          run: 'return [this.width() / 2, this.speed / 4];',
          members: `
speed = 10;
width() { return 5; }`,
        },
        of_a_conditional: {
          run: `
const x = this.big ? 3 : 1.5;
return x / 2;`,
          members: 'big: boolean = true;',
        },
        of_a_later_value: {
          run: `
let x = 1.5;
x = 3;
return x / 2;`,
        },
        of_an_object_member: {
          run: `
const o = { v: 1.5 };
o.v = 3;
return o.v / 2;`,
        },
      },
    },
  },
};
