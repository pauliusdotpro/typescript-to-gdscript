import type { Area } from '../feature.ts';
import { numberCases, objectCases } from './types-shared.ts';

const HERO = 'type Hero = { speed: float; level: int; name: string };';
const STATS = 'type Stats = { hp: int; mp: int };';

export const typesOperators: Area = {
  title: 'Types made from other types',
  section: 'types',
  features: {
    ty_keyof: {
      name: '`keyof`',
      cases: {
        of_an_object_type: {
          run: `
const s: Stats = { hp: 3, mp: 5 };
let total = 0;
const names: (keyof Stats)[] = ['hp', 'mp'];
for (const k of names) total += s[k];
return [total, this.read(s, 'mp')];`,
          top: STATS,
          members: 'read(s: Stats, k: keyof Stats): int { return s[k]; }',
        },
        write_a_float: {
          run: `
const o: Speeds = { walk: 1.5, run: 2.5 };
const k: keyof Speeds = 'run';
o[k] = 3;
this.put(o, 'walk', 5);
return [o.run / 2, o.walk / 2];`,
          top: 'type Speeds = { walk: float; run: float };',
          members:
            'put(o: Speeds, k: keyof Speeds, v: float): void { o[k] = v; }',
        },
        of_number_keys: {
          run: `
const k: keyof Names = 2;
const n: Names = { 1: 'a', 2: 'b' };
return n[k];`,
          top: 'type Names = { 1: string; 2: string };',
        },
        computed_number_key: {
          run: `
const four: float = 4;
const k = (four / 2) as keyof Names;
const n: Names = { 1: 'a', 2: 'b' };
return n[k] === 'b';`,
          top: 'type Names = { 1: string; 2: string };',
        },
        of_an_instance: {
          run: `
const k: 'hp' | 'mp' = 'mp';
const c = new $C();
c[k] = 9;
return [c[k], c.mp];`,
          members: `
hp: int = 1;
mp: int = 2;`,
        },
        of_a_const: {
          run: `
const table = { a: 1.5, b: 2.5 };
const k: keyof typeof table = 'b';
return table[k];`,
        },
        nullable: {
          run: `
let k: keyof Stats | null = null;
const was = k === null;
k = 'hp';
return [was, k + '!'];`,
          top: STATS,
        },
      },
    },
    ty_typeof_type: {
      name: '`typeof` in a type',
      cases: {
        of_a_variable: {
          run: `
const base = { hp: 1, name: 'a' };
const other: typeof base = { hp: 3, name: 'b' };
return [other.hp + 1, other.name];`,
        },
        of_a_method: {
          run: `
const f: typeof this.half = (n) => n / 2;
return f(3);`,
          members: 'half(n: float): float { return n; }',
        },
        of_a_class: {
          run: `return this.build(TyKind).n;`,
          top: `import { TyKind } from './TyKind';`,
          members: 'build(c: typeof TyKind): TyKind { return new c(); }',
          files: {
            TyKind: 'export class TyKind extends RefCounted { n: int = 4; }',
          },
        },
        of_a_namespace_constant: {
          file: `
export class $C extends RefCounted {
  pick(m: (typeof $C.MODES)[number]): string { return m + '!'; }
  run(): unknown { return [this.pick('slow'), this.pick($C.MODES[0])]; }
}
export namespace $C { export const MODES = ['fast', 'slow'] as const; }`,
        },
        ...numberCases('typeof speed', 'typeof level', {
          top: 'declare const speed: float;\ndeclare const level: int;',
        }),
        ...objectCases('typeof base', {
          top: 'declare const base: { speed: float; level: int; name: string };',
        }),
      },
    },
    ty_indexed_access: {
      name: 'Indexed access types `T["key"]`',
      cases: {
        by_name: {
          run: `
const n: Wave['count'] = 3;
const ids: Wave['ids'] = [1, 2];
return [n + 1, this.count(ids), this.label('a')];`,
          top: 'type Wave = { count: int; ids: int[]; name: string };',
          members: `
count(l: int[]): int { return l.size(); }
label(s: Wave['name']): string { return s + '!'; }`,
        },
        array_member_with_floats: {
          run: `return this.half([1, 3]);`,
          top: 'type Wave = { sizes: float[] };',
          members: `half(l: Wave['sizes']): float { return l[1]! / 2; }`,
        },
        by_union: {
          run: `
const v: Stats['hp' | 'name'] = 'a';
return v;`,
          top: 'type Stats = { hp: int; name: string };',
        },
        of_a_class: {
          run: `
const hp: $C['hp'] = 3;
return hp / 2;`,
          members: 'hp: float = 1;',
        },
        in_a_tuple_type: {
          run: `
const a: Row[1] = 3;
const b: { v: Row[1] } = { v: 3 };
return [a / 2, b.v / 2];`,
          top: 'type Row = [string, float];',
        },
        in_an_array_type: {
          run: `
const a: Heroes[number] = { speed: 3 };
return [a.speed / 2, this.half({ speed: 5 })];`,
          top: 'type Heroes = { speed: float }[];',
          members: 'half(h: Heroes[number]): float { return h.speed / 2; }',
        },
        ...numberCases("Hero['speed']", "Hero['level']", { top: HERO }),
        ...objectCases("Game['hero']", {
          top: `${HERO}\ntype Game = { hero: Hero };`,
        }),
      },
    },
    ty_conditional: {
      name: 'Conditional types',
      cases: {
        text_or_list: {
          run: `
const a: Id<string> = 'x';
const b: Id<int> = ['y', 'z'];
return [a + '!', b.size()];`,
          top: 'type Id<T> = T extends string ? string : string[];',
        },
        parameter_and_result: {
          run: `return [this.wrap<string>('a'), this.wrap<int>(3)];`,
          top: 'type Out<T> = T extends string ? string[] : { v: T };',
          members: `
wrap<T extends int | string>(x: T): Out<T> { return (gd.is(x, String) ? [x] : { v: x }) as Out<T>; }`,
          js: false,
          expect: [['a'], { v: 3 }],
        },
        distributed_over_a_union: {
          run: `
const a: ToArray<int | string> = [1];
const b: ToArray<int | string> = ['x'];
return [a, b];`,
          top: 'type ToArray<T> = T extends unknown ? T[] : never;',
        },
        not_distributed: {
          run: `
const a: Both<int | string> = [1, 'x'];
return a;`,
          top: 'type Both<T> = [T] extends [unknown] ? T[] : never;',
        },
        array_into_typed_parameter: {
          run: `
const a: List<int> = [1, 2];
return this.count(a);`,
          top: 'type List<T> = T extends string ? string : T[];',
          members: 'count(l: int[]): int { return l.size(); }',
          status: 'refused',
          by: 'converter',
          says: 'Array[int]',
        },
        recursive: {
          run: `
const x: Flat<int[][][]> = 5;
return x + 1;`,
          top: 'type Flat<T> = T extends (infer E)[] ? Flat<E> : T;',
        },
        ...numberCases('Num<true>', 'Num<false>', {
          top: 'type Num<F> = F extends true ? float : int;',
        }),
      },
    },
    ty_infer: {
      name: '`infer`',
      cases: {
        element_type: {
          run: `
const x: Element<string[]> = 'a';
const y: Element<{ id: int }[]> = { id: 3 };
return [x + '!', y.id];`,
          top: 'type Element<T> = T extends (infer E)[] ? E : never;',
        },
        with_constraint: {
          run: `
const x: First<['a', 1]> = 'a';
return x + '!';`,
          top: 'type First<T> = T extends [infer H extends string, ...unknown[]] ? H : never;',
        },
        from_text: {
          run: `
const k: Tail<'on_hit'> = 'hit';
return k;`,
          top: 'type Tail<S> = S extends `on_${infer Rest}` ? Rest : never;',
        },
        ...objectCases('Arg<Use>', {
          top: `${HERO}
type Use = (o: Hero) => void;
type Arg<F> = F extends (x: infer A) => void ? A : never;`,
        }),
      },
    },
    ty_mapped: {
      name: 'Mapped types',
      cases: {
        over_keyof: {
          run: `
const f: Flags<Stats> = { hp: true, mp: false };
f.mp = !f.hp;
return [f.hp, f['mp']];`,
          top: `
${STATS}
type Flags<T> = { [K in keyof T]: boolean };`,
        },
        over_a_union: {
          run: `
const s: Scores = { a: 1, b: 3 };
s.a = 5;
return [s.a / 2, s.b / 2];`,
          top: `type Scores = { [K in 'a' | 'b']: float };`,
        },
        functions: {
          run: `
const g: Getters = { hp: () => 3, mp: () => 4 };
return g.hp() + g.mp();`,
          top: `type Getters = { [K in 'hp' | 'mp']: () => int };`,
        },
        functions_with_floats: {
          run: `
const g: Getters = { hp: () => 3, mp: () => 4 };
return g.hp() / 2;`,
          top: `type Getters = { [K in 'hp' | 'mp']: () => float };`,
        },
        nested: {
          run: `
const t: Deep<Stats> = { pos: { x: 3 } };
return t.pos.x / 2;`,
          top: `
type Stats = { pos: { x: float } };
type Deep<T> = { readonly [K in keyof T]: T[K] extends object ? Deep<T[K]> : T[K] };`,
          status: 'refused',
          by: 'typescript',
          says: 'The left-hand side of an arithmetic operation',
        },
        ...objectCases('Copy<Hero>', {
          top: `${HERO}\ntype Copy<T> = { [K in keyof T]: T[K] };`,
        }),
      },
    },
    ty_mapped_modifiers: {
      name: 'Mapped type modifiers `+?`, `-?`, `+readonly`, `-readonly`',
      cases: {
        optional: {
          run: `
const o: Opt<Stats> = { mp: 1 };
const missing = o.hp == null;
o.hp = 2;
return [missing, o.hp + o.mp!];`,
          top: `
${STATS}
type Opt<T> = { [K in keyof T]+?: T[K] };`,
        },
        required_and_writable: {
          run: `
const o: Full<Stats> = { hp: 3 };
o.hp = 5;
return o.hp;`,
          top: `
type Stats = { readonly hp?: int };
type Full<T> = { -readonly [K in keyof T]-?: T[K] };`,
        },
        ...objectCases('Full<Hero>', {
          top: `
type Hero = { readonly speed?: float; readonly level?: int; readonly name?: string };
type Full<T> = { -readonly [K in keyof T]-?: T[K] };`,
        }),
      },
    },
    ty_mapped_as: {
      name: 'Key remapping with `as`',
      cases: {
        renamed: {
          run: `
const o: Getters<Stats> = { get_hp: () => 3, get_mp: () => 4 };
return o.get_hp() + o['get_mp']();`,
          top: `
${STATS}
type Getters<T> = { [K in keyof T & string as \`get_\${K}\`]: () => T[K] };`,
        },
        filtered: {
          run: `
const o: OnlyNumbers<Stats> = { hp: 3 };
return o.hp + 1;`,
          top: `
type Stats = { hp: int; name: string };
type OnlyNumbers<T> = { [K in keyof T as T[K] extends int ? K : never]: T[K] };`,
        },
        ...objectCases('Own<Hero>', {
          top: `
type Hero = { id: int; speed: float; level: int; name: string };
type Own<T> = { [K in keyof T as Exclude<K, 'id'>]: T[K] };`,
        }),
      },
    },
    ty_template_literal_type: {
      name: 'Template literal types',
      cases: {
        pattern: {
          run: `
const id: \`item_\${int}\` = 'item_5';
return [id, this.path('hud')];`,
          status: 'refused',
          by: 'typescript',
          says: 'is not assignable to type',
          members: `
path<N extends string>(name: N): \`res://\${N}.tscn\` { return \`res://\${name}.tscn\`; }`,
        },
        all_combinations: {
          run: `
const a: Side = 'top_left';
return a === 'top_left' ? this.flip(a) : '';`,
          top: "type Side = `${'top' | 'bottom'}_${'left' | 'right'}`;",
          members: `flip(s: Side): Side { return s === 'top_left' ? 'bottom_right' : 'top_left'; }`,
        },
        as_dictionary_key: {
          run: `
const d: Record<\`p\${1 | 2}\`, float> = { p1: 1, p2: 3 };
return [d.p1 / 2, d['p2'] / 2];`,
        },
        whole_number_in_text: {
          run: `
const n: number = 5;
const id: \`item_\${number}\` = \`item_\${n}\`;
return id;`,
        },
        int_in_text: {
          run: `
const n: int = 5;
const id: \`item_\${int}\` = \`item_\${n}\`;
return id;`,
        },
        nullable: {
          run: `
let id: \`item_\${string}\` | null = null;
const was = id === null;
id = 'item_a';
return [was, id + '!'];`,
        },
        in_a_switch: {
          run: `return [this.f('on_hit'), this.f('on_die')];`,
          members: `
f(e: \`on_\${'hit' | 'die'}\`): int {
  switch (e) {
    case 'on_hit': return 1;
    case 'on_die': return 2;
  }
}`,
        },
      },
    },
  },
};
