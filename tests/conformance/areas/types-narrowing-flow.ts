import type { Area } from '../feature.ts';

export const typesNarrowingFlow: Area = {
  title: 'Narrowing by control flow',
  section: 'types',
  features: {
    ty_narrow_control_flow: {
      name: 'Control flow analysis',
      cases: {
        early_return: {
          run: `return [this.f(null), this.f({ hp: 3 })];`,
          members: `
f(o: { hp: float } | null): float {
  if (o === null) return -1;
  o.hp += 2;
  return o.hp / 2;
}`,
        },
        continue_in_loop: {
          run: `
const list: ({ n: int } | null)[] = [{ n: 1 }, null, { n: 3 }];
let sum = 0;
for (const o of list) { if (o === null) continue; sum += o.n; }
return sum;`,
        },
        while_condition: {
          run: `
let n: Link | null = { v: 1, next: { v: 2, next: null } };
let sum = 0;
while (n !== null) { sum += n.v; n = n.next; }
return sum;`,
          top: 'type Link = { v: int; next: Link | null };',
        },
        field: {
          run: `
if (this.name_ !== null) return this.name_ + '!';
return 'none';`,
          members: `name_: string | null = 'a';`,
        },
        field_changed_by_a_call: {
          run: `
if (this.v !== null) {
  this.reset();
  return this.v === null ? 'reset' : 'kept';
}
return 'none';`,
          members: `
v: int | null = 3;
reset(): void { this.v = null; }`,
        },
        float_after_a_check: {
          run: `return [this.f(3), this.f(null)];`,
          members: `f(n: float | null): float { if (n === null) return -1; const half = () => n / 2; return half(); }`,
        },
        ternary_and_and: {
          run: `return [this.f({ v: 3 }), this.f(null)];`,
          members: `f(o: { v: float } | null): float { return o !== null && o.v > 1 ? o.v / 2 : -1; }`,
        },
        after_await: {
          async: true,
          run: `
if (this.v === null) return 'none';
await this.reset();
return this.v === null ? 'reset' : 'kept';`,
          members: `
v: int | null = 3;
async reset(): Promise<void> { this.v = null; }`,
        },
        empty_array: {
          run: `return [this.f([]), this.f(null)];`,
          members: `f(l: int[] | null): int { if (!l) return -1; return l.size(); }`,
        },
      },
    },
    ty_narrow_assignment: {
      name: 'Narrowing by assignment',
      cases: {
        union: {
          run: `
let x: int | string = 5;
const a = x + 1;
x = 'b';
const b = x.to_upper();
return [a, b];`,
        },
        in_a_loop: {
          run: `
let x: string | int = 0;
const out: string[] = [];
for (let i = 0; i < 3; i++) {
  x = i;
  const n = x + 1;
  x = str(n) + '!';
  out.append(x);
}
return out;`,
        },
        evolving_let: {
          run: `
let x;
x = 1.5;
const a = x / 2;
x = 'b';
return [a, x + '!'];`,
        },
        evolving_let_whole_number: {
          run: `
let x;
x = 3;
return x / 2;`,
        },
        evolving_array: {
          run: `
const list = [];
list.append(1);
list.append('a');
return list;`,
          status: 'refused',
          by: 'typescript',
          says: "implicitly has type 'any[]'",
        },
        float_after_text: {
          run: `
let x: float | string = 'a';
x = 3;
return x / 2;`,
        },
        field_narrowed: {
          run: `
this.v = 3;
return this.v / 2;`,
          members: `v: float | string | null = null;`,
        },
      },
    },
    ty_narrow_alias: {
      name: 'Conditions kept in a constant',
      cases: {
        written: {
          run: `return [this.f('a'), this.f(null)];`,
          members: `
f(s: string | null): string {
  const given = s !== null;
  if (given) return s + '!';
  return 'none';
}`,
        },
        discriminant: {
          run: `return [this.f({ k: 'a', n: 3 }), this.f({ k: 'b', s: 'x' })];`,
          members: `
f(o: { k: 'a'; n: float } | { k: 'b'; s: string }): unknown {
  const is_a = o.k === 'a';
  return is_a ? o.n / 2 : o.s;
}`,
        },
        kind_in_a_variable: {
          run: `return [this.f({ k: 'a', n: 3 }), this.f({ k: 'b', s: 'x' })];`,
          members: `
f(o: { k: 'a'; n: float } | { k: 'b'; s: string }): unknown {
  const kind = o.k;
  switch (kind) { case 'a': return o.n / 2; case 'b': return o.s; }
}`,
        },
        float_or_null: {
          run: `return [this.f(3), this.f(null)];`,
          members: `f(x: float | null): float { const ok = x !== null; return ok ? x / 2 : -1; }`,
        },
        empty_array: {
          run: `return [this.f([1]), this.f([]), this.f(null)];`,
          members: `f(l: int[] | null): string { const given = !!l; return given ? 'given' : 'none'; }`,
        },
      },
    },
    ty_narrow_closure: {
      name: 'Narrowing kept in closures',
      cases: {
        const_variable: {
          run: `
const s: string | null = this.pick();
if (s === null) return 'none';
const f = () => s + '!';
return f();`,
          members: `pick(): string | null { return 'a'; }`,
        },
        after_last_assignment: {
          run: `
let s: string | null = this.pick();
if (s === null) s = 'b';
const f = () => s.to_upper();
return f();`,
          members: `pick(): string | null { return null; }`,
        },
        float_value: {
          run: `
const x: float | null = this.pick();
if (x === null) return 0;
const g = () => x / 2;
return g();`,
          members: `pick(): float | null { return 3; }`,
        },
        changed_later: {
          run: `
let s: string | null = this.pick();
if (s === null) return 'none';
const f = () => s + '!';
s = 'b';
return f();`,
          members: `pick(): string | null { return 'a'; }`,
        },
      },
    },
    ty_narrow_exhaustive: {
      name: 'Exhaustive `switch`',
      cases: {
        without_default: {
          run: `return (['n', 's', 'e'] as Dir[]).map((d) => this.turn(d));`,
          top: `type Dir = 'n' | 's' | 'e';`,
          members: `
turn(d: Dir): int {
  switch (d) {
    case 'n': return 0;
    case 's': return 180;
    case 'e': return 90;
  }
}`,
        },
        default_with_never: {
          run: `return this.turn('s');`,
          top: `type Dir = 'n' | 's';`,
          members: `
turn(d: Dir): int {
  switch (d) {
    case 'n': return 0;
    case 's': return 180;
    default: {
      const rest: never = d;
      return rest;
    }
  }
}`,
        },
        value_outside_the_type: {
          run: `return this.turn('west' as Dir) == null;`,
          top: `type Dir = 'n' | 's';`,
          members: `
turn(d: Dir): int {
  switch (d) {
    case 'n': return 0;
    case 's': return 180;
  }
}`,
          status: 'fails',
          says: 'Out of bounds',
          why: 'a value outside the type stops the function instead of giving `undefined`',
        },
      },
    },
  },
};
