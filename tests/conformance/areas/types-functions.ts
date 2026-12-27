import type { Area } from '../feature.ts';

export const typesFunctions: Area = {
  title: 'Function types',
  section: 'types',
  features: {
    ty_function_type: {
      name: 'Function types `(x: T) => U`',
      note: 'Becomes a `Callable`. Godot checks neither its arguments nor its result.',
      cases: {
        variable_parameter_result: {
          run: `
const half: (n: float) => float = (n) => n / 2;
return [half(3), this.use(half), this.make(2)(5)];`,
          members: `
use(f: (n: float) => float): float { return f(5); }
make(by: int): (n: int) => int { return (n) => n * by; }`,
        },
        field: {
          run: `
const before = this.on_hit(3);
this.on_hit = this.double;
return [before, this.on_hit(3)];`,
          members: `
on_hit: (n: int) => int = (n) => n + 1;
double(n: int): int { return n * 2; }`,
        },
        nullable: {
          run: `
const a = this.f === null;
this.f = (n) => n + 1;
return [a, this.f(1), this.go(null), this.go((n) => n * 3)];`,
          members: `
f: ((n: int) => int) | null = null;
go(g: ((n: int) => int) | null): int { return g ? g(2) : -1; }`,
        },
        in_object: {
          run: `
const o: { run: (n: float) => float } = { run: (n) => n / 2 };
return o.run(3);`,
        },
        in_dictionary: {
          run: `
const table: Record<string, (n: float) => float> = { half: (n) => n / 2, same: (n) => n };
const k = 'half';
return [table[k](3), table['same'](5) / 2];`,
        },
        result_as_float: {
          run: `
const f: () => float = () => 3;
return f() / 2;`,
        },
        optional_parameter: {
          run: `
const f: (a: int, b?: int) => int = (a, b) => (b != null ? a + b : a);
return [f(1, 2), f(1)];`,
          status: 'fails',
          says: 'argument',
          why: 'a function value can not be called without its optional arguments',
        },
        alias: {
          run: `
const f: Op = (a, b) => a / b;
return [f(3, 2), this.twice(f)];`,
          top: 'type Op = (a: float, b: float) => float;',
          members: 'twice(f: Op): float { return f(f(3, 2), 2); }',
        },
        rest_parameter: {
          run: `
const f: (...n: float[]) => float = (...n) => n[0]! / 2;
return f(3, 4);`,
        },
        compared_and_kept: {
          run: `
const f: (n: int) => int = (n) => n + 1;
const g = f;
const list: ((n: int) => int)[] = [f];
return [f === g, list[0]!(1)];`,
        },
        float_through_a_method_reference: {
          run: `
const f: (n: float) => float = this.half;
return [f(3), [1, 3].map(this.half)];`,
          members: 'half(n: float): float { return n / 2; }',
        },
        int_result_as_float: {
          run: `
const count: () => int = () => 3;
const f: () => float = count;
return f() / 2;`,
        },
        any_argument: {
          run: `
const x: any = 3;
const f: (n: float) => float = (n) => n / 2;
return f(x);`,
        },
        returns_null: {
          run: `
const f: (n: int) => string | null = (n) => (n > 0 ? 'a' : null);
return [f(1), f(0)];`,
        },
        uses_a_field_later: {
          run: `
const f: () => int = () => this.n;
this.n = 5;
return f();`,
          members: 'n: int = 1;',
        },
      },
    },
    ty_function_interface: {
      name: 'The `Function` type',
      cases: {
        called: {
          run: `
const f: Function = (n: int) => n + 1;
return f(1);`,
          status: 'refused',
          by: 'godot',
          says: 'Function "f()" not found',
        },
        passed_on: {
          run: `
const f: Function = (n: int) => n + 1;
return this.go(f);`,
          members: `go(f: Function): int { return f(4); }`,
          status: 'refused',
          by: 'godot',
          says: 'Function "f()" not found',
        },
        in_a_field: {
          run: 'return this.f(1);',
          members: 'f: Function = (n: int) => n + 1;',
        },
      },
    },
    ty_type_predicate: {
      name: 'Type predicates `x is T`',
      cases: {
        written: {
          run: `return [this.f({ r: 3 }), this.f({ w: 5 })];`,
          top: `
type Circle = { r: float };
type Box = { w: float };`,
          members: `
is_circle(s: Circle | Box): s is Circle { return 'r' in s; }
f(s: Circle | Box): float { return this.is_circle(s) ? s.r / 2 : s.w * 2; }`,
        },
        of_this: {
          run: `
const c = new $C();
const r = c.has_boss() ? c.boss : 'none';
c.boss = 'b';
return [r, c.has_boss() ? c.boss : 'none'];`,
          members: `
boss: string | null = null;
has_boss(): this is { boss: string } { return this.boss !== null; }`,
        },
        inferred: {
          run: `
const l: (int | null)[] = [1, null, 3];
let sum = 0;
for (const n of l.filter((x) => x !== null)) sum += n!;
return sum;`,
        },
        lambda: {
          run: `
const is_text = (x: unknown): x is string => gd.is(x, String);
const x: int | string = this.pick();
return is_text(x) ? x + '!' : 'no';`,
          members: `pick(): int | string { return 'a'; }`,
          js: false,
          expect: 'a!',
        },
        static_helper: {
          run: `
const x: $C | null = new $C();
return $C.is_set(x) ? x.n : -1;`,
          members: `
n: int = 4;
static is_set<T>(x: T | null): x is T { return x !== null; }`,
        },
        float_member: {
          run: `return this.half({ r: 3 });`,
          top: 'type Circle = { r: float };',
          members: `
is_circle(s: unknown): s is Circle { return s !== null; }
half(s: unknown): float { return this.is_circle(s) ? s.r / 2 : -1; }`,
        },
        filter_with_floats: {
          run: `
const l: ({ hp: float } | null)[] = [{ hp: 3 }, null];
const real = l.filter((x): x is { hp: float } => x !== null);
return [real.size(), real[0]!.hp / 2];`,
        },
        wrong_about_the_type: {
          run: `
const x: int | string = this.pick();
return this.is_text(x) ? x.length() : -1;`,
          members: `
pick(): int | string { return 5; }
is_text(x: unknown): x is string { return true; }`,
          js: false,
          expect: null,
          status: 'fails',
          says: 'length',
          why: 'Godot checks no type predicate, and a method of the wrong type stops the function',
        },
      },
    },
    ty_assertion_function: {
      name: 'Assertion functions `asserts x is T`',
      note: 'Godot has no exceptions, so an assertion can not stop the caller. Check with `if` and return.',
      cases: {
        condition: {
          run: `
const s: string | null = this.pick();
this.need(s !== null);
return s + '!';`,
          members: `
pick(): string | null { return 'a'; }
need(ok: boolean): asserts ok { if (!ok) this.failed = true; }
failed: boolean = false;`,
        },
        narrows_to_a_type: {
          run: `
const s: int | string = this.pick();
this.need_text(s);
return s + '!';`,
          members: `
pick(): int | string { return 'a'; }
need_text(x: unknown): asserts x is string { this.checked += 1; }
checked: int = 0;`,
        },
        godot_assert: {
          run: `
const s: string | null = this.pick();
assert(s !== null);
return s + '!';`,
          members: `pick(): string | null { return 'a'; }`,
          js: false,
          expect: 'a!',
        },
        throws: {
          run: `
this.need(true);
return 1;`,
          members: `need(ok: boolean): asserts ok { if (!ok) throw 'no'; }`,
          status: 'refused',
          by: 'converter',
          says: 'ThrowStatement',
        },
        asserts_this: {
          run: `
this.need_name();
return this.label + '!';`,
          members: `
label: string | null = 'a';
need_name(): asserts this is { label: string } { if (this.label === null) this.label = ''; }`,
        },
        float_member: {
          run: `
const o: { v: float | null } = { v: 3 };
this.need(o.v !== null);
return o.v / 2;`,
          members: `
ok: boolean = true;
need(c: boolean): asserts c { this.ok = c; }`,
        },
      },
    },
    ty_contextual_typing: {
      name: 'Contextual typing of function parameters',
      cases: {
        callback: {
          run: `return this.go((n, s) => s + str(n + 1));`,
          members: `go(f: (n: int, s: string) => string): string { return f(1, 'a'); }`,
        },
        float_parameter: {
          run: `return this.go((n) => n / 2);`,
          members: `go(f: (n: float) => float): float { return f(3); }`,
        },
        object_member: {
          run: `
const h: { on: (n: float) => float } = { on: (n) => n / 2 };
return h.on(3);`,
        },
        returned_function: {
          run: `return this.make()(3);`,
          members: `make(): (n: float) => float { return (n) => n / 2; }`,
        },
        object_argument: {
          run: `return this.go((o) => o.w / 2);`,
          members: `go(f: (o: { w: float }) => float): float { return f({ w: 3 }); }`,
        },
        float_result: {
          run: `return [this.go(() => 3), this.go(() => { return 5; })];`,
          members: 'go(f: () => float): float { return f() / 2; }',
        },
        float_from_a_map: {
          run: `
const l: float[] = [1, 3].map((n) => n);
const m = [1, 3].map((n): { v: float } => ({ v: n }));
return [l[1]! / 2, m[1]!.v / 2];`,
        },
        float_result_in_a_union: {
          run: `return this.go(() => 3);`,
          members: 'go(f: () => float | null): float { return f()! / 2; }',
        },
        object_result: {
          run: `return this.go(() => ({ v: 3 }));`,
          members: 'go(f: () => { v: float }): float { return f().v / 2; }',
        },
        generic_parameter: {
          run: `return this.go(3, (n) => n / 2);`,
          members: 'go<T>(x: T, f: (x: T) => float): float { return f(x); }',
        },
      },
    },
    ty_optional_parameter: {
      name: 'Optional parameters `x?: T`',
      note: 'Prefer `x: T | null = null`.',
      cases: {
        left_out_or_given: {
          run: `return [this.f(1), this.f(1, 3)];`,
          members: `f(a: int, b?: float): float { return b != null ? b / 2 : a; }`,
        },
        text: {
          run: `return [this.f(), this.f('a')];`,
          members: `f(s?: string): string { return s ? s + '!' : 'none'; }`,
        },
        compared_with_null: {
          run: `return this.f();`,
          members: `f(s?: string | null): boolean { return s === null; }`,
          status: 'refused',
          by: 'converter',
          says: 'may be `undefined`, which is `null` in GDScript',
        },
        float_argument: {
          run: `
const i: int = 3;
return [this.f(i), this.g({ v: 3 })];`,
          members: `
f(b?: float): float { return b != null ? b / 2 : -1; }
g(o?: { v: float }): float { return o != null ? o.v / 2 : -1; }`,
        },
        zero_and_empty_text: {
          run: `return [this.f(0, ''), this.f()];`,
          members: `f(n?: int, s?: string): string { return (n != null ? 'n' : '-') + (s != null ? 's' : '-'); }`,
        },
        missing_in_text: {
          run: 'return this.f();',
          members: 'f(s?: string): string { return `${s}`; }',
        },
        computed_number_for_an_int: {
          run: `
const six: float = 6;
return this.f(six / 2);`,
          members: 'f(n?: int): string { return `level ${n}`; }',
        },
        inherited: {
          run: `return [new TyOptB().f(), new TyOptB().f(3)];`,
          top: `import { TyOptB } from './TyOptB';`,
          files: {
            TyOptA:
              'export class TyOptA extends RefCounted { f(n?: float): float { return n != null ? n / 2 : -1; } }',
            TyOptB: `
import { TyOptA } from './TyOptA';
export class TyOptB extends TyOptA { f(n?: float): float { return super.f(n!) * 2; } }`,
          },
        },
      },
    },
    ty_rest_parameter_type: {
      name: 'Rest parameters with a tuple type',
      cases: {
        tuple: {
          run: `return this.f('a', 3);`,
          members: `f(...args: [name: string, n: float]): unknown { return [args[0], args[1] / 2]; }`,
        },
        into_typed_array: {
          run: 'return this.f(1, 2);',
          members: `
f(...n: int[]): int { const l: int[] = n; return this.count(l); }
count(l: int[]): int { return l.size(); }`,
          status: 'fails',
          says: 'Trying to assign an array of type "Array"',
          why: 'a rest parameter is an untyped array in Godot',
        },
        union_of_tuples: {
          run: `return [this.f('a', 3), this.f('b')];`,
          members: `f(...args: ['a', float] | ['b']): float { return args[0] === 'a' ? args[1] / 2 : -1; }`,
        },
        tuple_of_whole_numbers: {
          run: 'return this.f(3, 5);',
          members:
            'f(...n: [a: float, b: float]): float { return n[0] / 2 + n[1] / 2; }',
        },
      },
    },
  },
};
