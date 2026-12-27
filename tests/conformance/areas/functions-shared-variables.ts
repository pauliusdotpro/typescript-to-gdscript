import type { Area } from '../feature.ts';

export const sharedVariables: Area = {
  title: 'Shared variables',
  section: 'syntax',
  features: {
    st_shared: {
      name: 'Variable written in or after a closure',
      note: 'In the GDScript it is an array of one element: `count[0] += 1`.',
      cases: {
        every_kind_of_value: {
          run: `
let i: int = 1, x: float = 1, b = false, s = 'a', n: string | null = null;
let list: int[] = [1], dict: Record<string, int> = { a: 1 }, any_: any = 1;
const all = () => [i, x / 2, b, s, n, list, dict, any_];
const first = all();
i = 2; x = 3; b = true; s += 'b'; n = 'n'; list = [2, 3]; dict = { b: 2 }; any_ = 'z';
return [first, all()];`,
        },
        written_in_every_way: {
          run: `
let n: int = 20;
const change = () => {
  n++; ++n; n--; n += 5; n -= 1; n *= 3; n %= 50; n <<= 2; n >>= 1; n |= 1; n &= 31; n ^= 2; n **= 2;
};
change();
return n;`,
        },
        without_a_value: {
          run: `
let i: int, s: string, list: int[], o: { a: int } | null;
const set = () => { i = 3; s = 'x'; list = [1]; list.append(2); o = { a: 5 }; };
set();
return [i!, s!, list!, o!];`,
        },
        object_of_a_class: {
          run: `
let other: $C | null = null;
const make = () => { other = new $C(); other.n = 5; };
make();
return [other!.n, this.n];`,
          members: '  n: int = 1;',
        },
        field_of_the_object_only: {
          run: `
const other = new $C();
const f = () => { other.n += 1; return other.n; };
other.n = 5;
return [f(), other.n];`,
          members: '  n: int = 1;',
        },
        element_of_the_array_only: {
          run: `
const list: int[] = [1, 2];
const f = () => { list[0] = 7; list.append(3); };
f();
return list;`,
        },
        three_levels: {
          run: `
let n: int = 0;
const a = () => {
  let m: int = 10;
  const b = () => {
    const c = () => { n += 1; m += n; };
    c();
    c();
  };
  b();
  return m;
};
return [a(), n, a(), n];`,
        },
        parameter_of_a_closure: {
          run: `
const make = (n: int, step: int = 2) => () => { n += step; step += 1; return n; };
const f = make(1), g = make(1, 10);
return [f(), f(), g(), f(), g()];`,
        },
        rest_parameter: {
          run: `
const f = (...all: int[]) => {
  const more = () => { all = [len(all)]; };
  more();
  return all;
};
return f(4, 5, 6);`,
        },
        parameter_of_a_constructor: {
          js: false,
          expect: [4, 5],
          run: 'const c = new $C(3); return [c.next!(), c.next!()];',
          members: `
  next: (() => int) | null = null;
  constructor(n: int = 0) {
    this.next = () => { n += 1; return n; };
  }`,
        },
        parameter_with_the_same_name: {
          run: `
const f = (n: int) => {
  const g = (n: int) => { const h = () => { n += 1; }; h(); return n; };
  const k = () => { n *= 2; };
  k();
  return [g(n), n];
};
return f(4);`,
        },
        names_already_in_use: {
          run: `
const f = (n: int) => {
  const n_box = 'mine';
  const add = () => { n += 1; };
  add();
  return [n, n_box];
};
return f(1);`,
        },
        inner_variable_of_the_same_name: {
          run: `
let x: int = 1;
const f = () => { x += 1; };
{
  let x = 'inner';
  const g = () => x;
  f();
  this.log.append(g());
}
f();
this.log.append(str(x));
return this.log;`,
          members: '  log: string[] = [];',
        },
        for_of_variable: {
          run: `
const fs: (() => int)[] = [];
for (let x of [1, 2, 3]) {
  if (x === 2) continue;
  fs.append(() => { x += 10; return x; });
  x *= 2;
}
return fs.map((f) => f() + f());`,
        },
        for_with_continue: {
          run: `
const fs: (() => int)[] = [];
for (let i: int = 0, k: int = 5; i < 6; i++) {
  if (i === 1) continue;
  if (i === 4) { fs.append(() => k); continue; }
  fs.append(() => { i += 1; return i * 100 + k; });
  k += 1;
}
return fs.map((f) => [f(), f()]);`,
        },
        for_step_and_condition: {
          run: `
const fs: (() => int)[] = [];
const keep = (f: () => int) => { fs.append(f); return true; };
for (let i: int = 0; keep(() => i) && i < 3; i++) i += 0;
return fs.map((f) => f());`,
        },
        for_initializer: {
          run: `
const seen: int[] = [];
for (let i: int = 0, f = () => i; i < 3; i++) { i += 0; seen.append(f()); }
return seen;`,
        },
        for_only_the_step_writes: {
          run: `
const fs: (() => int)[] = [];
for (let i: int = 0; i < 3; i++) fs.append(() => i);
return fs.map((f) => f());`,
        },
        nested_loops: {
          run: `
const fs: (() => string)[] = [];
let total: int = 0;
for (let i: int = 0; i < 2; i++) {
  for (let j: int = 0; j < 2; j++) {
    fs.append(() => { total += 1; j += 5; return str(i) + str(j) + str(total); });
  }
}
return [fs.map((f) => f()), fs.map((f) => f()), total];`,
        },
        while_with_locals: {
          run: `
const fs: (() => int)[] = [];
let i: int = 0;
while (i < 3) {
  let own = i;
  fs.append(() => { own += 1; return own * 10 + i; });
  i += 1;
}
return [fs.map((f) => f()), fs.map((f) => f())];`,
        },
        branch_of_an_if: {
          run: `
const f = (c: boolean) => {
  let n: int = 1;
  let g = () => 0;
  if (c) { g = () => n; } else { n = 5; }
  const first = g();
  if (c) n = 9;
  return [first, g(), n];
};
return [f(true), f(false)];`,
        },
        in_a_switch: {
          run: `
const f = (k: int) => {
  switch (k) {
    case 1: {
      let n: int = 1;
      const g = () => { n += 1; };
      g();
      return n;
    }
    default:
      let m: int = 5;
      const h = () => { m += 1; };
      h();
      return m;
  }
};
return [f(1), f(2)];`,
        },
        in_a_getter_and_setter: {
          run: 'this.hp = 5; return [this.hp, this.hp];',
          members: `
  stored: int = 0;
  get hp(): int {
    let n = this.stored;
    const add = () => { n += 1; };
    add();
    add();
    return n;
  }
  set hp(value: int) {
    const twice = () => { value *= 2; };
    twice();
    this.stored = value;
  }`,
        },
        in_a_getset_helper: {
          js: false,
          expect: [22, 11],
          run: 'this.hp = 5; const a = this.hp; return [a, this.stored];',
          members: `
  stored: int = 0;
  hp = gd.getset<int>({
    get: () => { let n = this.stored; const f = () => { n *= 2; }; f(); return n; },
    set: (value: int) => { const f = () => { value = value * 2 + 1; }; f(); this.stored = value; },
  });`,
        },
        in_a_match: {
          js: false,
          expect: [5, 60, 6],
          run: `
let hits: int = 0;
const out: int[] = [];
const value: any = [1, 5];
gd.match(value, [
  (x: any) => ({
    match: [1, x],
    when: x > 2,
    do: () => {
      out.append(x);
      const f = () => { x += 1; hits += x; };
      f();
      hits *= 10;
      out.append(hits);
      out.append(x);
    },
  }),
]);
return out;`,
        },
        used_before_its_declaration: {
          run: `
const read = () => later;
const add = () => { later += 1; };
let later: int = 5;
add();
return [read(), later];`,
        },
        function_used_before_its_declaration: {
          run: `
const start = () => step(2);
const step = (n: int) => n * 2;
return start();`,
        },
        used_in_its_own_initializer: {
          run: `
const fs: (() => int)[] = [];
const keep = (f: () => int) => { fs.append(f); return 7; };
const id: int = keep(() => id);
return [id, fs[0]!()];`,
        },
        conditional_and_nested_expression: {
          run: `
let n: int = 1;
const f = () => n;
n = n > 0 ? n + 1 : 0;
const o = { n, twice: n * 2, list: [n, f()] };
n = 7;
return [o, f(), \`\${n}\`, -n, !n];`,
        },
        given_to_a_method: {
          run: `
let best: int = -1, name = '';
this.each([['a', 3], ['b', 9], ['c', 4]], (who, points) => {
  if (points > best) { best = points; name = who; }
});
return [name, best];`,
          members: `
  each(list: [string, int][], f: (who: string, points: int) => void): void {
    for (const pair of list) f(pair[0], pair[1]);
  }`,
        },
        debounce_state: {
          run: `
const once = <T>(f: () => T) => {
  let done = false, result: T | null = null;
  return () => {
    if (!done) { done = true; result = f(); }
    return result;
  };
};
let calls: int = 0;
const g = once(() => { calls += 1; return calls * 10; });
return [g(), g(), calls];`,
        },
        static_method: {
          run: 'return $C.go();',
          members: `
  static go(): int {
    let n: int = 1;
    const f = () => { n += 1; };
    f();
    return n;
  }`,
        },
        module_function: {
          top: "import { counter } from './st_shared_mod';",
          files: {
            st_shared_mod: `
export function counter(n: int): () => int {
  return () => { n += 1; return n; };
}`,
          },
          run: 'const a = counter(1), b = counter(5); return [a(), a(), b()];',
        },
        in_an_async_function: {
          async: true,
          run: `
let n: int = 0;
const add = async (k: int) => { await this.idle(); n += k; return n; };
const a = await add(1);
n = 10;
const b = await add(2);
return [a, b, n];`,
          members: '  async idle(): Promise<void> {}',
        },
        raw_gdscript: {
          status: 'refused',
          by: 'converter',
          says: "Raw GDScript can't use `n`",
          js: false,
          run: `
let n: int = 0;
const add = () => { gd.eval('n += 1'); };
add();
return n;`,
        },
        raw_gdscript_with_a_copy: {
          js: false,
          expect: 14,
          run: `
let n: int = 0;
const add = () => { n += 7; };
add();
const copy = n;
return gd.eval('copy * 2');`,
        },
        in_a_default_value: {
          status: 'refused',
          by: 'converter',
          says: "A function in this place can't share `n`",
          run: 'return this.f(1);',
          members: `
  f(n: int, g: () => int = () => n): int {
    n = 5;
    return g();
  }`,
        },
        types_of_the_class_and_its_namespace: {
          js: false,
          expect: [5, 5, 7, 2, 7],
          namespace: `
export enum Kind { A, B = 5 }
export class Child extends RefCounted { n: int = 1; }`,
          run: `
let k: $C.Kind = $C.Kind.A, none: $C.Kind, child: $C.Child = new $C.Child(), many: $C.Child[] = [child];
const change = () => { k = $C.Kind.B; none = k; child = new $C.Child(); child.n = 7; many = [child, child]; };
change();
return [k, none!, child.n, many.size(), many[1]!.n];`,
        },
        typed_collections_passed_on: {
          js: false,
          expect: [6, 3, 1],
          run: `
let list: int[] = [], dict = Dictionary<string, int>(), named: Dictionary<string, int> = {};
const fill = () => { list = [1, 2, 3]; dict = { a: 3 }; named['x'] = 1; };
fill();
fill();
const more = () => { named = named; };
more();
return [this.sum(list), this.count(dict), this.count(named)];`,
          members: `
  sum(list: int[]): int { return list.reduce((a, b) => a + b, 0); }
  count(d: Dictionary<string, int>): int { return d.values()[0]!; }`,
        },
        parts_of_value_types: {
          js: false,
          expect: [4, 5, 0.5],
          run: `
let v = Vector2(1, 2), t = Transform2D(), c = Color(1, 1, 1);
const f = () => { v.x += 3; t.origin.x = 5; c.a = 0.5; };
f();
return [v.x, t.origin.x, c.a];`,
        },
        value_type_of_a_field: {
          js: false,
          expect: [9, 1],
          run: `
const v = this.at, f = () => { this.at.x = 9; };
f();
return [this.at.x, v.x];`,
          members: '  at: Vector2 = Vector2(1, 2);',
        },
        optional_parameter: {
          run: 'return [this.f(), this.f(4)];',
          members: `
  f(p?: int | null, q: int | null = null): unknown {
    const set = () => { if (p == null) p = 1; q = p + 1; };
    set();
    return [p, q];
  }`,
        },
        setter_with_the_name_of_its_field: {
          run: 'this.hp = 3; return this.hp;',
          members: `
  _hp: int = 0;
  get hp(): int { return this._hp; }
  set hp(hp: int) {
    const more = () => { hp += 1; };
    more();
    this._hp = hp;
  }`,
        },
        declared_below_in_a_case: {
          run: `
const f = (k: int) => {
  switch (k) {
    case 1:
      const get = () => late;
      const late = k * 5;
      return get();
    default:
      return 0;
  }
};
return [f(1), f(2)];`,
        },
        read_in_a_switch_and_loops: {
          run: `
let mode = 'a', list: int[] = [1, 2], out: string[] = [];
const next = () => { mode = 'b'; list = [3]; };
for (const _i of [0, 1]) {
  switch (mode) {
    case 'a': out.append('first');
    default: out.append('other');
  }
  for (const x of list) out.append(str(x));
  while (list.size() < 3) list.append(9);
  next();
}
return out;`,
          js: false,
          expect: ['first', '1', '2', 'other', '3'],
        },
        two_functions_of_a_shared_list: {
          run: `
const make = () => {
  let items: int[] = [];
  return { add: (x: int) => { items.append(x); return items.size(); }, reset: () => { const old = items; items = []; return old; } };
};
const a = make(), b = make();
a.add(1); a.add(2); b.add(9);
return [a.reset(), a.add(5), b.add(3)];`,
        },
        state_machine: {
          run: `
let next: () => string = () => '';
const a = () => { next = b; return 'a'; };
const b = () => { next = a; return 'b'; };
next = a;
return [next(), next(), next()];`,
        },
      },
    },
  },
};
