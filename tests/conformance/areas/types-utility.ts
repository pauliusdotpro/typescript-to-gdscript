import type { Area } from '../feature.ts';
import { numberCases, objectCases } from './types-shared.ts';

const HERO = 'type Hero = { speed: float; level: int; name: string };';
const STATS = 'type Stats = { hp: int; name: string; tags: string[] };';

export const typesUtility: Area = {
  title: 'Utility types',
  section: 'types',
  features: {
    ty_partial: {
      name: '`Partial<T>`',
      note: 'Test a member with `!= null`.',
      cases: {
        update_function: {
          run: `
const s: Stats = { hp: 1, name: 'a', tags: [] };
this.update(s, { hp: 5 });
this.update(s, { name: 'b' });
return [s.hp, s.name];`,
          top: STATS,
          members: `
update(s: Stats, change: Partial<Stats>): void {
  if (change.hp != null) s.hp = change.hp;
  if (change.name != null) s.name = change.name;
}`,
        },
        zero_and_empty_text_are_given: {
          run: `return [this.f({ hp: 0, name: '' }), this.f({})];`,
          top: STATS,
          members: `
f(p: Partial<Stats>): string[] {
  return [p.hp != null ? 'hp' : '-', p.name != null ? 'name' : '-'];
}`,
        },
        missing_member_in_text: {
          run: 'const p: Partial<Stats> = {}; return `hp ${p.hp}`;',
          top: STATS,
        },
        ...objectCases('Partial<Hero>', { top: HERO }),
      },
    },
    ty_required: {
      name: '`Required<T>`',
      cases: {
        written: {
          run: `
const o: Required<Opts> = { size: 3, label: 'a' };
o.size += 2;
return [o.size, o.label.to_upper()];`,
          top: 'type Opts = { size?: int; label?: string };',
        },
        ...objectCases('Required<Hero>', {
          top: 'type Hero = { speed?: float; level?: int; name?: string };',
        }),
      },
    },
    ty_readonly: {
      name: '`Readonly<T>`',
      note: 'Checked by TypeScript only.',
      cases: {
        written: {
          run: `
const o: Readonly<Stats> = { hp: 3, name: 'a', tags: ['t'] };
o.tags.append('u');
return [o.hp, o.name, o.tags.size()];`,
          top: STATS,
        },
        of_an_array: {
          run: `
const l: Readonly<float[]> = [1, 3];
return [l[1]! / 2, this.count(l)];`,
          members: 'count(l: readonly float[]): int { return l.size(); }',
        },
        changed_through_the_original: {
          run: `
const own = { hp: 1 };
const view: Readonly<{ hp: int }> = own;
own.hp = 5;
return view.hp;`,
        },
        ...objectCases('Readonly<Hero>', { top: HERO, readonly: true }),
      },
    },
    ty_record: {
      name: '`Record<K, T>`',
      note: 'A `Record` has no key and value type in Godot, `Dictionary<K, V>` has.',
      cases: {
        string_keys: {
          run: `
const d: Record<string, int> = { a: 1 };
d['b'] = 3;
const k = 'c';
d[k] = 5;
let sum = 0;
for (const name of d.keys()) sum += d[name]!;
return [d['a'], d.b, sum, 'zz' in d, d.size()];`,
        },
        floats: {
          run: `
const d: Record<string, float> = { a: 1 };
d['b'] = 3;
d.c = 5;
return [d['a']! / 2, d.b! / 2, d['c']! / 2, this.half({ x: 7 })];`,
          members: `half(d: Record<string, float>): float { return d['x']! / 2; }`,
        },
        literal_keys: {
          run: `
const d: Record<'a' | 'b', float> = { a: 1, b: 3 };
return [d.a / 2, d['b'] / 2];`,
        },
        number_keys: {
          run: `
const d: Record<int, string> = { 3: 'c', 1: 'a' };
const i: int = 3;
return [d[i], d[1], d[7] == null];`,
        },
        number_keys_in_order: {
          run: `
const d: Record<int, string> = { 3: 'c', 1: 'a' };
return d.values();`,
          status: 'differs',
          gives: ['c', 'a'],
          doc: 'caveats: Number keys',
        },
        computed_number_as_key: {
          run: `
const d: Record<int, string> = { 2: 'b' };
const four: float = 4;
return d[four / 2] == null;`,
        },
        of_records: {
          run: `
const d: Record<string, Record<string, float>> = { a: { x: 1 } };
d['b'] = { y: 3 };
return [d['a']!.x! / 2, d['b']!.y! / 2];`,
        },
        of_objects: {
          run: `
const d: Record<string, { v: float }> = { a: { v: 1 } };
d['b'] = { v: 3 };
d.c = { v: 5 };
return [d['a']!.v / 2, d['b']!.v / 2, d.c!.v / 2];`,
        },
        of_arrays: {
          run: `
const d: Record<string, int[]> = { a: [1] };
d['a']!.append(2);
d['b'] = [];
return [this.count(d['a']!), d];`,
          members: 'count(l: int[]): int { return l.size(); }',
        },
        enum_keys: {
          file: `
export class $C extends RefCounted {
  run(): unknown {
    const d: Record<$C.E, string> = { [$C.E.A]: 'a', [$C.E.B]: 'b' };
    const e: $C.E = $C.E.B;
    return [d[e], d[$C.E.A]];
  }
}
export namespace $C { export enum E { A, B } }`,
        },
        into_typed_dictionary: {
          run: `
const d: Record<string, int> = { a: 1 };
return this.count(d);`,
          members:
            'count(d: Dictionary<string, int>): int { return d.size(); }',
          js: false,
          status: 'refused',
          by: 'converter',
          says: 'Dictionary[String, int]',
        },
        compared: {
          status: 'refused',
          by: 'converter',
          says: 'whether both are the very same array or dictionary',
          run: `
const a: Record<string, int> = { x: 1 };
const b: Record<string, int> = { x: 1 };
return [a === b, a === a];`,
        },
        from_json: {
          run: `
const d = JSON.parse_string('{"a": 1}') as Record<string, int>;
return \`a \${d['a']}\`;`,
          js: false,
          expect: 'a 1',
        },
      },
    },
    ty_pick: {
      name: '`Pick<T, K>`',
      cases: {
        written: {
          run: `
const o: Pick<Stats, 'hp' | 'name'> = { hp: 3, name: 'a' };
o.hp += 1;
return [o.hp, o.name + '!'];`,
          top: STATS,
        },
        written_with_a_fraction: {
          run: `
const n: int = 3;
const o: Pick<Hero, 'speed'> = { speed: 3.0 };
const p: Pick<Hero, 'speed'> = { speed: float(n) };
return [o.speed / 2, p.speed / 2];`,
          top: HERO,
        },
        whole_value_given: {
          run: `
const h: Hero = { speed: 3, level: 1, name: 'a' };
return this.half(h);`,
          top: HERO,
          members: `half(o: Pick<Hero, 'speed'>): float { return o.speed / 2; }`,
        },
        instance_given: {
          run: 'return this.half(this);',
          members: `
hp: float = 3;
half(o: Pick<$C, 'hp'>): float { return o.hp / 2; }`,
        },
        of_an_engine_type: {
          run: 'return this.x_of(Vector2(3, 4));',
          members: `x_of(v: Pick<Vector2, 'x'>): float { return v.x; }`,
          js: false,
          expect: 3,
          status: 'refused',
          by: 'converter',
          says: 'is not a dictionary. TypeScript accepts it because',
        },
        ...objectCases("Pick<Hero, 'speed' | 'level' | 'name'>", {
          top: HERO,
        }),
      },
    },
    ty_omit: {
      name: '`Omit<T, K>`',
      cases: {
        written: {
          run: `
const o: Omit<Stats, 'tags'> = { hp: 3, name: 'a' };
o.hp += 1;
return [o.hp, o.name + '!'];`,
          top: STATS,
        },
        in_an_interface: {
          run: `
const o: Item = { hp: 3, name: 'a', id: 7 };
return [o.hp, o.name, o.id];`,
          top: `${STATS}
interface Item extends Omit<Stats, 'tags'> { id: int }`,
        },
        ...objectCases("Omit<Hero, 'id'>", {
          top: 'type Hero = { id: int; speed: float; level: int; name: string };',
        }),
      },
    },
    ty_exclude: {
      name: '`Exclude<T, U>`',
      cases: {
        literals: {
          run: `
const d: Exclude<Dir, 'up'> = 'down';
return this.name_of(d);`,
          top: `type Dir = 'up' | 'down' | 'left';`,
          members: `name_of(d: Exclude<Dir, 'left'>): string { return d + '!'; }`,
        },
        number_literals: {
          run: `
const n: Exclude<1 | 2 | 3, 1> = 2;
switch (n) {
  case 2: return 'two';
  default: return 'other';
}`,
        },
        ...numberCases(
          'Exclude<float | string, string>',
          'Exclude<int | string, string>',
          {},
        ),
      },
    },
    ty_extract: {
      name: '`Extract<T, U>`',
      cases: {
        literals: {
          run: `
const d: Extract<'a' | 'b' | 'c', 'a' | 'c'> = 'c';
return d + '!';`,
        },
        union_member: {
          run: `
const c: Extract<Shape, { kind: 'circle' }> = { kind: 'circle', r: 3 };
return [c.kind, c.r + 1];`,
          top: `type Shape = { kind: 'circle'; r: int } | { kind: 'box'; w: int };`,
        },
        ...objectCases('Extract<Hero | string, object>', {
          top: HERO,
        }),
      },
    },
    ty_non_nullable: {
      name: '`NonNullable<T>`',
      cases: {
        written: {
          run: `
const s: NonNullable<string | null> = this.sure('a');
return s + this.sure(null);`,
          members: `
sure(s: string | null): NonNullable<string | null> { return s !== null ? s : 'none'; }`,
        },
        array: {
          run: `
const list: NonNullable<int[] | null> = [1, 2];
return this.count(list);`,
          members: 'count(l: int[]): int { return l.size(); }',
        },
        ...numberCases('NonNullable<float | null>', 'NonNullable<int | null>'),
        ...objectCases('NonNullable<Hero | null>', { top: HERO }),
      },
    },
  },
};
