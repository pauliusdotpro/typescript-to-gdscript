import type { Area } from '../feature.ts';
import { numberCases, objectCases, tupleCases } from './types-shared.ts';

export const typesAliases: Area = {
  title: 'Type aliases and structural typing',
  section: 'types',
  features: {
    ty_structural: {
      name: 'Structural typing: a value fits every type with its members',
      note: 'Give a variable its type where it is made. Whole numbers of an object made without one stay ints.',
      cases: {
        object_with_more_members: {
          run: `
const src = { id: 1, name: 'a', extra: true };
return [this.label(src), src];`,
          members:
            'label(o: { id: int; name: string }): string { return o.name + str(o.id); }',
        },
        whole_numbers_for_floats: {
          run: `
const src = { x: 1, y: 2 };
return this.half(src);`,
          members: 'half(p: { x: float; y: float }): float { return p.x / 2; }',
        },
        whole_numbers_with_a_written_type: {
          run: `
const src: { x: float; y: float } = { x: 1, y: 2 };
return this.half(src);`,
          members: 'half(p: { x: float; y: float }): float { return p.x / 2; }',
        },
        ints_for_floats: {
          run: `
const src: { x: int } = { x: 1 };
return this.half(src);`,
          members: 'half(p: { x: float }): float { return p.x / 2; }',
        },
        array_of_whole_numbers_for_floats: {
          run: `
const src = { list: [1, 3] };
return this.half(src);`,
          members:
            'half(o: { list: float[] }): float { return o.list[1]! / 2; }',
        },
        class_instance: {
          run: `
const c = new $C();
const seen = this.read(c);
this.hurt(c);
return [seen, c.hp];`,
          members: `
hp: int = 10;
read(o: { hp: int }): int { return o.hp; }
hurt(o: { hp: int }): void { o.hp -= 3; }`,
        },
        instance_with_a_float_field: {
          run: `
this.speed = 3;
return this.half(this);`,
          members: `
speed: float = 1;
half(o: { speed: float }): float { return o.speed / 2; }`,
        },
        instance_with_an_int_field: {
          run: 'return this.half(this);',
          members: `
level: int = 3;
half(o: { level: float }): float { return o.level / 2; }`,
        },
        method_of_an_instance: {
          run: 'return this.go(new $C());',
          members: `
n: int = 4;
add(x: int): int { return this.n + x; }
go(o: { n: int; add(x: int): int }): int { return o.add(o.n); }`,
        },
        missing_optional_member_of_an_instance: {
          run: `return this.read(new $C());`,
          members: `
hp: int = 1;
read(o: { hp: int; extra?: int }): boolean { return o.extra == null; }`,
        },
        node_for_an_object: {
          run: `
const n = new Node();
n.name = 'abc';
const r = this.name_of(n);
n.free();
return r;`,
          members: 'name_of(o: { name: string }): string { return o.name; }',
          js: false,
          expect: 'abc',
        },
        engine_value: {
          run: 'return this.sum(Vector2(3, 4));',
          members:
            'sum(p: { x: float; y: float }): float { return p.x + p.y; }',
          js: false,
          status: 'refused',
          by: 'converter',
          says: 'is not a dictionary. TypeScript accepts it because',
        },
        engine_values_in_an_array: {
          run: `
const list: Vector2[] = [Vector2(3, 4)];
return this.first(list);`,
          members:
            'first(l: { x: float; y: float }[]): float { return l[0]!.x; }',
          js: false,
          expect: 3,
          status: 'refused',
          by: 'converter',
          says: 'of this value has the type',
        },
        engine_value_in_a_member: {
          run: `
const o = { pos: Vector2(3, 4) };
return this.x_of(o);`,
          members: 'x_of(o: { pos: { x: float } }): float { return o.pos.x; }',
          js: false,
          expect: 3,
          status: 'refused',
          by: 'converter',
          says: 'of this value has the type',
        },
      },
    },
    ty_excess_property: {
      name: 'Excess property checks',
      note: 'Only a literal is checked, as in TypeScript.',
      cases: {
        allowed_through_a_variable: {
          run: `
const wide = { a: 1, b: 2 };
const o: { a: int } = wide;
return [o.a, o];`,
        },
        allowed_through_a_cast: {
          run: `
const o = { a: 1, b: 2 } as { a: int };
return [o.a, o];`,
        },
        allowed_by_an_index_signature: {
          run: `
const o: { a: int; [k: string]: int } = { a: 1, b: 2 };
return [o.a, o['b']];`,
        },
        whole_numbers_for_floats: {
          run: `
const wide = { x: 3, extra: 1 };
const o: { x: float } = wide;
return o.x / 2;`,
        },
      },
    },
    ty_type_alias: {
      name: 'Type aliases',
      cases: {
        of_primitives: {
          run: `
const a: Id = 7;
const n: Name = 'x';
return [a + 1, n + '!', this.next(a)];`,
          top: `
type Id = int;
type Name = string;`,
          members: 'next(n: Id): Id { return n + 1; }',
        },
        chain_of_aliases: {
          run: `
const list: C = [1, 3];
return [list[0]! / 2, this.last(list) / 2];`,
          top: `
type A = float;
type B = A;
type C = B[];`,
          members: 'last(l: A[]): B { return l[l.size() - 1]!; }',
        },
        named_like_a_godot_type: {
          run: `
const c: Color = 'red';
return c + '!';`,
          top: `type Color = 'red' | 'blue';`,
        },
        imported: {
          run: `
const s: Speed = 3;
const w: Wave = { interval: 1 };
return [s / 2, w.interval / 2];`,
          top: `import type { Speed, Wave } from './ty_alias_types';`,
          files: {
            ty_alias_types: `
export type Speed = float;
export type Wave = { interval: Speed };`,
          },
        },
        in_a_namespace: {
          file: `
export class $C extends RefCounted {
  run(): unknown {
    const o: $C.Opts = { gap: 3 };
    return o.gap / 2;
  }
}
export namespace $C {
  export type Opts = { gap: float };
}`,
        },
        in_a_function_body: {
          run: `
type Pair = { a: float; b: int };
const p: Pair = { a: 3, b: 4 };
return [p.a / 2, p.b];`,
        },
        ...numberCases('Meters', 'Count', {
          top: 'type Meters = float;\ntype Count = int;',
        }),
        ...objectCases('Hero', {
          top: 'type Hero = { speed: float; level: int; name: string };',
        }),
        ...tupleCases('Row', { top: 'type Row = [float, int, string];' }),
      },
    },
    ty_recursive_type: {
      name: 'Recursive types',
      cases: {
        tree: {
          run: `
const t: Tree = { v: 1, kids: [{ v: 3, kids: [] }, { v: 5, kids: [{ v: 7, kids: [] }] }] };
return this.sum(t);`,
          top: 'type Tree = { v: float; kids: Tree[] };',
          members: `
sum(t: Tree): float {
  let s = t.v / 2;
  for (const k of t.kids) s += this.sum(k);
  return s;
}`,
        },
        linked_list: {
          run: `
const l: Link = { v: 1, next: { v: 2, next: null } };
let n: Link | null = l;
let s = 0;
while (n !== null) { s += n.v; n = n.next; }
return s;`,
          top: 'interface Link { v: int; next: Link | null }',
        },
        nested_arrays: {
          run: `return this.depth([[1], 2, [[3]]]);`,
          top: 'type Nested = (int | Nested)[];',
          members: `
depth(list: Nested): int {
  let most: int = 0;
  for (const e of list) if (!gd.is(e, int)) most = maxi(most, this.depth(e as Nested));
  return most + 1;
}`,
          js: false,
          expect: 3,
        },
        array_as_plain_int_array: {
          run: `
const n: Nested = [[1], [2]];
return this.count(n[0] as int[]);`,
          top: 'type Nested = (int | Nested)[];',
          members: 'count(l: int[]): int { return l.size(); }',
          status: 'fails',
          says: 'does not have the same element type',
          why: 'an array inside another array has no element type in Godot, so a typed place refuses it',
        },
        generic: {
          run: `
const t: Tree<float> = { v: 3, kids: [{ v: 5, kids: [] }] };
return [t.v / 2, t.kids[0]!.v / 2];`,
          top: 'type Tree<T> = { v: T; kids: Tree<T>[] };',
        },
      },
    },
  },
};
