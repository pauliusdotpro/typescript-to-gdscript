import type { Area } from '../feature.ts';
import { objectCases } from './types-shared.ts';

export const typesObjects: Area = {
  title: 'Object types',
  section: 'types',
  features: {
    ty_object_type: {
      name: 'Object types `{ x: T }`',
      note: 'A value of an object type is a `Dictionary` in Godot. An engine value such as a `Vector2` does not fit one.',
      cases: {
        written: {
          run: `
const p: { x: int; label: string } = { x: 1, label: 'a' };
p.x = 3;
p.label += 'b';
return [p.x + 1, p.label, this.sum({ x: 1, y: 2 }), this.make(5).x];`,
          members: `
sum(o: { x: int; y: int }): int { return o.x + o.y; }
make(n: int): { x: int } { return { x: n }; }`,
        },
        nested: {
          run: `
const hero: Hero = { stats: { hp: 3, speed: 3 }, bag: [{ id: 'a', n: 1 }] };
hero.stats.speed = 5;
hero.bag.append({ id: 'b', n: 2 });
return [hero.stats.speed / 2, hero.stats.hp / 3, hero.bag[1]!.id, hero.bag.size()];`,
          top: `type Hero = { stats: { hp: int; speed: float }; bag: { id: string; n: int }[] };`,
        },
        shared_not_copied: {
          run: `
const a: { n: int } = { n: 1 };
const b = a;
b.n = 2;
this.change(a);
return [a.n, b.n];`,
          members: 'change(o: { n: int }): void { o.n += 10; }',
        },
        compared: {
          status: 'refused',
          by: 'converter',
          says: 'whether both are the very same array or dictionary',
          run: `
const a: { n: int } = { n: 1 };
const b: { n: int } = { n: 1 };
return [a === b, [a].has(b)];`,
        },
        in_text: {
          run: 'const o: { n: int } = { n: 1 }; return `${o}`;',
          status: 'differs',
          gives: '{ "n": 1 }',
          doc: 'caveats: Text of a value',
        },
        names_of_dictionary_methods: {
          run: `
const o: { size: int; keys: string; get: int; values: int[] } = { size: 3, keys: 'k', get: 4, values: [1] };
return [o.size + 1, o.keys, o.get, o.values];`,
        },
        number_and_quoted_names: {
          run: `
const o: { 1: string; 'a-b': int } = { 1: 'one', 'a-b': 2 };
return [o[1], o['a-b']];`,
        },
        member_with_function: {
          run: `
const o: { double: (n: int) => int; n: int } = { double: (n) => n * 2, n: 4 };
return o.double(o.n);`,
        },
        order_of_side_effects: {
          run: `
const o: { a: int; b: int } = { b: this.next(), a: this.next() };
return [o.a, o.b, this.n];`,
          members: `
n: int = 0;
next(): int { this.n += 1; return this.n; }`,
        },
        computed_number_in_a_switch: {
          run: `
const f: float = 6;
const s: { n: int } = { n: f / 2 };
switch (s.n) {
  case 3: return 'three';
  default: return 'other';
}`,
        },
        rounded_number_in_text: {
          run: `
const o: { page: int } = { page: floor(3.5) };
return \`page \${o.page}\`;`,
          js: false,
          expect: 'page 3',
        },
        ...objectCases('{ speed: float; level: int; name: string }'),
      },
    },
    ty_optional_property: {
      name: 'Optional properties `x?: T`',
      note: 'Test with `!= null`.',
      cases: {
        tested_with_null: {
          run: `
const a: Opt = { n: 1 };
const b: Opt = { n: 1, f: 3 };
a.f = 5;
const c: Opt = { n: 2 };
return [a.f, b.f! + 1, c.f == null, 'f' in c, 'f' in b];`,
          top: 'type Opt = { n: int; f?: int };',
        },
        compared_with_undefined: {
          run: `
const a: Opt = { n: 1 };
return a.f === undefined;`,
          top: 'type Opt = { n: int; f?: float };',
          status: 'refused',
          by: 'converter',
          says: 'undefined',
        },
        narrowed_by_truth: {
          run: `return [this.f({}), this.f({ s: 'x' }), this.f({ s: '' })];`,
          members: `f(o: { s?: string }): string { return o.s ? o.s : 'none'; }`,
        },
        empty_array_member: {
          run: `return [this.f({}), this.f({ tags: ['x'] }), this.f({ tags: [] })];`,
          members: `f(o: { tags?: string[] }): string { return o.tags ? 'given' : 'missing'; }`,
        },
        compared_with_null: {
          run: `
const o: { s?: string | null } = {};
return o.s === null;`,
          status: 'refused',
          by: 'converter',
          says: 'may be `undefined`, which is `null` in GDScript',
        },
        missing_in_text: {
          run: 'const o: { s?: string } = {}; return `${o.s}`;',
        },
        given_as_argument: {
          run: `
const o: { s?: string } = { s: 'x' };
return this.f(o.s);`,
          members: `f(s: string | undefined): string { return s != null ? s : 'none'; }`,
          status: 'refused',
          by: 'converter',
          says: 'undefined',
        },
        ...objectCases('{ speed?: float; level?: int; name?: string }'),
      },
    },
    ty_readonly_property: {
      name: '`readonly` properties',
      note: 'Checked by TypeScript only.',
      cases: {
        read: {
          run: `
const o: { readonly x: int; readonly list: int[] } = { x: 3, list: [1] };
o.list.append(2);
return [o.x, o.list];`,
        },
        changed_through_another_type: {
          run: `
const inner: { x: int } = { x: 1 };
const o: { readonly x: int } = inner;
inner.x = 2;
return o.x;`,
        },
        ...objectCases(
          '{ readonly speed: float; readonly level: int; readonly name: string }',
          { readonly: true },
        ),
      },
    },
    ty_index_signature: {
      name: 'Index signatures `[key: string]: T`',
      cases: {
        string_keys: {
          run: `
const d: { [name: string]: int } = { a: 1 };
d['b'] = 3;
d.c = 5;
const k = 'b';
return [d['a'], d[k]! + 1, d.c, d['zz'] == null];`,
        },
        floats: {
          run: `
const d: { [name: string]: float } = { a: 1 };
d['b'] = 3;
d.c = 5;
return [d['a']! / 2, d['b']! / 2, d.c! / 2];`,
        },
        number_keys: {
          run: `
const d: { [id: number]: string } = { 1: 'a' };
d[2] = 'b';
let i: int = 2;
return [d[1], d[i], d[7] == null];`,
        },
        computed_number_key: {
          run: `
const d: { [id: number]: string } = { 2: 'b' };
const four: float = 4;
return d[four / 2] === 'b';`,
        },
        with_known_properties: {
          run: `
const d: { n: int; [name: string]: int } = { n: 1, x: 2 };
d['n'] += 5;
return [d.n, d['x']];`,
        },
        template_pattern_keys: {
          run: `
const d: { [k: \`data_\${string}\`]: float } = { data_a: 1 };
d['data_b'] = 3;
return [d['data_a']! / 2, d.data_b! / 2];`,
        },
        in_an_interface: {
          run: `
const s: Scores = { a: 1 };
s['b'] = 3;
return s['b']! / 2 + s['a']! / 2;`,
          top: 'interface Scores { [name: string]: float }',
        },
        number_for_string_key: {
          run: `
const d: { [k: string]: int } = {};
const i: int = 3;
d[i] = 1;
return d['3'];`,
        },
        key_order_after_dot_write: {
          run: `
const d: { [k: string]: int } = {};
d.zed = 1;
d['alpha'] = 2;
d.mid = 3;
const keys = d.keys();
keys.sort();
return keys;`,
        },
        from_json: {
          run: `
const d = JSON.parse_string('{"a": 1}') as { [k: string]: int };
return \`a \${d['a']}\`;`,
          js: false,
          expect: 'a 1',
        },
      },
    },
    ty_getter_setter_type: {
      name: 'Accessors in object types',
      cases: {
        read_from_an_instance: {
          run: `return this.read(new $C());`,
          members: `
get level(): int { return 4; }
read(o: Leveled): int { return o.level + 1; }`,
          top: 'interface Leveled { get level(): int; }',
        },
        write_to_an_instance: {
          run: `
const c = new $C();
this.raise(c);
return [c.kept, c.level];`,
          members: `
kept: int = 1;
get level(): int { return this.kept; }
set level(v: int) { this.kept = v * 2; }
raise(o: Leveled): void { o.level = 5; }`,
          top: 'interface Leveled { get level(): int; set level(v: int); }',
        },
        different_read_and_write_types: {
          run: `
const o: Sized = { size: 3 };
const before = o.size / 2;
o.size = '8';
return [before, o.size];`,
          top: 'interface Sized { get size(): float; set size(v: float | string); }',
        },
        ...objectCases('Hero', {
          top: `
interface Hero {
  get speed(): float;
  set speed(v: float);
  level: int;
  name: string;
}`,
        }),
      },
    },
    ty_method_signature: {
      name: 'Methods in object types',
      cases: {
        of_a_literal_and_an_instance: {
          run: `
const o: Named = { hi: (who) => 'hi ' + who };
return [o.hi('x'), this.greet(o), this.greet(new $C())];`,
          members: `
hi(who: string): string { return 'yo ' + who; }
greet(n: Named): string { return n.hi('y'); }`,
          top: 'interface Named { hi(who: string): string; }',
        },
        float_result: {
          run: `
const o: Timer2 = { left: () => 3 };
return o.left() / 2;`,
          top: 'type Timer2 = { left(): float };',
        },
        float_result_as_property: {
          run: `
const o: Timer2 = { left: () => 3 };
return o.left() / 2;`,
          top: 'type Timer2 = { left: () => float };',
        },
        float_result_written: {
          run: `
const o: Timer2 = { left: () => 3.0 };
return o.left() / 2;`,
          top: 'type Timer2 = { left(): float };',
        },
        float_parameter: {
          run: `
const o: Halver = { half: (n) => n / 2 };
return o.half(3);`,
          top: 'type Halver = { half(n: float): float };',
        },
        optional_method: {
          run: `
const a: Plugin = { name: 'a' };
const b: Plugin = { name: 'b', start: () => 5 };
return [this.go(a), this.go(b)];`,
          members: 'go(p: Plugin): int { return p.start ? p.start() : -1; }',
          top: 'interface Plugin { name: string; start?(): int; }',
        },
        optional_method_of_an_instance: {
          run: 'return this.go(new $C());',
          members: `
start(): int { return 7; }
go(p: Plugin): int { return p.start ? p.start() : -1; }`,
          top: 'interface Plugin { start?(): int; }',
        },
      },
    },
  },
};
