import type { Area } from '../feature.ts';
import { jsonTypes } from './types-json.ts';

export const typesAssertions: Area = {
  title: 'Casts, declarations and comments',
  section: 'types',
  features: {
    ty_as: {
      name: 'Type assertions `x as T`',
      note: 'Erased, so nothing is converted or checked. Use `int(x)`, `float(x)` or `gd.as(x, T)`.',
      cases: {
        narrower_type: {
          run: `
const x: unknown = { hp: 3 };
const s = this.pick() as string;
return [(x as { hp: int }).hp + 1, s + '!'];`,
          members: `pick(): string | int { return 'a'; }`,
        },
        fraction_as_int: {
          run: `
const x: float = 7.9;
return x as int;`,
        },
        fraction_as_int_then_used: {
          run: `
const list = ['a', 'b', 'c', 'd'];
const x: float = 5;
return list[(x / 2) as int];`,
          js: false,
          expect: 'c',
        },
        int_as_float: {
          run: `
const a: int = 7;
const b: int = 2;
return (a as float) / b;`,
        },
        literal_as_float: {
          run: `
const x = 3 as float;
return x / 2;`,
        },
        object_literal: {
          run: `
const o = { v: 3 } as { v: float; w?: int };
const e = {} as { v: float };
e.v = 5;
return [o.v / 2, e.v / 2, o.w == null];`,
        },
        array_literal: {
          run: `
const l = [] as int[];
l.append(1);
const f = [1, 3] as float[];
return [this.count(l), f[1]! / 2];`,
          members: 'count(l: int[]): int { return l.size(); }',
        },
        double_cast: {
          run: `
const n = '5' as unknown as int;
return n === ('5' as unknown as int);`,
        },
        wrong_cast_read: {
          run: `
const o = { a: 1 } as unknown as { b: { c: int } };
return o.b == null;`,
        },
        precedence: {
          run: `
const a: int = 2;
return [(a + 1 as int) * 3, -(a as int), !(a as unknown as boolean)];`,
        },
        assignment_target: {
          run: `
const o: { v: int | string } = { v: 'a' };
(o.v as int) = 5;
(o as { v: int }).v += 1;
return o.v;`,
        },
        wrong_class: {
          run: `
const r: RefCounted = new RefCounted();
const c = r as $C;
return c instanceof $C;`,
          members: 'n: int = 1;',
        },
        any_field_as_object: {
          run: `
this.conf = { v: 3 };
const o = this.conf as { v: float };
return o.v / 2;`,
          members: 'conf: any = null;',
        },
        shape_as_class: {
          run: `
const c = { n: 5 } as $C;
return c.n;`,
          members: 'n: int = 2;',
        },
        instance_as_record: {
          run: `
const c = new $C() as unknown as Record<string, int>;
c['n'] = 6;
return [c['n'], c.n];`,
          members: 'n: int = 2;',
        },
        engine_value_as_object: {
          run: 'const v = Vector2(3, 4) as { x: float }; return v.x;',
          js: false,
          status: 'refused',
          by: 'converter',
          says: 'is not a dictionary. TypeScript accepts it because',
        },
      },
    },
    ty_json_cast: {
      name: 'Casting parsed JSON to an object type',
      note: 'The numbers and arrays get the types that the cast says.',
      cases: {
        read: {
          run: `
const d = JSON.parse_string('{"name": "a", "pos": {"x": 1.5}, "tags": ["t"], "on": true}') as Save;
return [d.name, d.pos.x, d.tags[0], d.on, d.missing == null];`,
          top: `
type Save = { name: string; pos: { x: float }; tags: string[]; on: boolean; missing?: int };`,
          js: false,
          expect: ['a', 1.5, 't', true, true],
        },
        switch_on_int: {
          run: `
const d = JSON.parse_string('{"lvl": 1}') as { lvl: int };
switch (d.lvl) {
  case 1: return 'one';
  default: return 'other';
}`,
          js: false,
          expect: 'one',
        },
        int_in_text: {
          run: `
const d = JSON.parse_string('{"lvl": 1}') as { lvl: int };
return \`level \${d.lvl}\`;`,
          js: false,
          expect: 'level 1',
        },
        int_as_key: {
          run: `
const d = JSON.parse_string('{"id": 2}') as { id: int };
const names: Dictionary<int, string> = { 2: 'two' };
const plain: Record<number, string> = { 2: 'two' };
return [names.get(d.id), plain[d.id]];`,
          js: false,
          expect: ['two', 'two'],
        },
        int_list_has: {
          run: `
const d = JSON.parse_string('{"ids": [1, 2]}') as { ids: int[] };
const id: int = 2;
return d.ids.has(id);`,
          js: false,
          expect: true,
        },
        int_division: {
          run: `
const d = JSON.parse_string('{"n": 7}') as { n: int };
const n: int = d.n;
return [d.n / 2, n / 2];`,
          js: false,
          expect: [3.5, 3.5],
        },
        int_list_into_typed_array: {
          run: `
const d = JSON.parse_string('{"ids": [1, 2]}') as { ids: int[] };
this.ids = d.ids;
return this.ids;`,
          members: 'ids: int[] = [];',
          js: false,
          expect: [1, 2],
        },
        int_list_assigned: {
          run: `
const d = JSON.parse_string('{"ids": [1, 2]}') as { ids: int[] };
this.ids.assign(d.ids);
return [this.ids.has(2), this.ids];`,
          members: 'ids: int[] = [];',
          js: false,
          expect: [true, [1, 2]],
        },
        ...jsonTypes,
        enum_member: {
          file: `
export class $C extends RefCounted {
  run(): unknown {
    const d = JSON.parse_string('{"state": 1}') as { state: $C.S };
    switch (d.state) {
      case $C.S.IDLE: return 'idle';
      case $C.S.RUN: return 'run';
    }
    return 'none';
  }
}
export namespace $C { export enum S { IDLE, RUN } }`,
          js: false,
          expect: 'run',
        },
      },
    },
    ty_angle_cast: {
      name: 'Type assertions `<T>x`',
      note: 'Write `x as T`.',
      cases: {
        written: {
          run: `
const x: unknown = 5;
return <int>x + 1;`,
          status: 'refused',
          by: 'converter',
          says: 'TypeAssertion',
        },
      },
    },
    ty_as_const: {
      name: '`as const`',
      note: 'Checked by TypeScript only. Arrays and objects can still change in Godot.',
      cases: {
        array: {
          run: `
const dirs = ['n', 's'] as const;
const d: (typeof dirs)[number] = 's';
let all = '';
for (const x of dirs) all += x;
return [dirs[0], d, all, dirs.size()];`,
        },
        object: {
          run: `
const conf = { speed: 3.5, mode: 'fast', at: [1, 2] } as const;
return [conf.speed / 2, conf.mode, conf.at[1]];`,
        },
        literal: {
          run: `
const a = 'x' as const;
let b = 5 as const;
return [a + '!', b + 1];`,
        },
        enum_like_object: {
          file: `
export class $C extends RefCounted {
  name_of(d: (typeof $C.Dir)[keyof typeof $C.Dir]): string { return d === $C.Dir.Up ? 'up' : 'down'; }
  run(): unknown { return [this.name_of($C.Dir.Down), this.name_of(0), $C.Dir.Up]; }
}
export namespace $C { export const Dir = { Up: 0, Down: 1 } as const; }`,
        },
        into_typed_array: {
          run: `
const ids = [1, 2] as const;
const list: readonly int[] = ids;
return [list.size(), list[1]];`,
        },
        list_of_whole_numbers: {
          run: `
const l = [10, 25, 50] as const;
return l[1] / 100;`,
        },
        object_of_whole_numbers: {
          run: `
const o = { speed: 5, jump: 2 } as const;
return o.speed / o.jump;`,
        },
        with_a_written_type: {
          run: `
const l: readonly float[] = [10, 25, 50] as const;
return l[1]! / 100;`,
        },
        compared: {
          status: 'refused',
          by: 'converter',
          says: 'whether both are the very same array or dictionary',
          run: `
const a = [1, 2] as const;
const b = [1, 2] as const;
return a === b;`,
        },
        inside_an_object: {
          run: `
const o = { kind: 'a' as const, n: 1 };
const k: 'a' = o.kind;
return k + '!';`,
        },
      },
    },
    ty_satisfies: {
      name: '`satisfies`',
      cases: {
        keeps_the_type: {
          run: `
const conf = { size: [3, 4], color: 'red' } satisfies Record<string, string | int[]>;
return [conf.size[0], conf.color.to_upper()];`,
        },
        whole_number_as_float: {
          run: `
const conf = { speed: 3 } satisfies { speed: float };
return conf.speed / 2;`,
        },
        list: {
          run: `
const l = [1, 3] satisfies float[];
return l[1]! / 2;`,
        },
        with_as_const: {
          run: `
const modes = ['a', 'b'] as const satisfies readonly string[];
return modes[1];`,
        },
        argument_and_result: {
          run: `return this.half({ n: 3 } satisfies Num);`,
          top: 'type Num = { n: float };',
          members: 'half(o: Num): float { return o.n / 2; }',
        },
        record_of_floats: {
          run: `
const o = { a: 1, b: 3 } satisfies Record<string, float>;
return o.b / 2;`,
        },
        computed_type: {
          run: `
const o = { speed: 3 } satisfies Pick<{ speed: float; n: int }, 'speed'>;
return o.speed / 2;`,
        },
        written_later: {
          run: `
const o = { speed: 1.5 } satisfies { speed: float };
o.speed = 3;
return o.speed / 2;`,
        },
        nested: {
          run: `
const o = { a: [{ v: 3 }] } satisfies { a: { v: float }[] };
return o.a[0].v / 2;`,
        },
        variable: {
          run: `
const src = { v: 3 };
const o = src satisfies { v: float };
return o.v / 2;`,
        },
        function: {
          run: `
const f = (() => 3) satisfies () => float;
return f() / 2;`,
        },
      },
    },
    ty_non_null: {
      name: 'The non-null assertion `x!`',
      note: 'Erased. A `null` goes on and fails where it is used.',
      cases: {
        written: {
          run: `
const s: string | null = this.pick();
const list: int[] = [4];
return [s! + '!', list[0]! + 1, this.o!.n!];`,
          members: `
o: { n: int | null } | null = { n: 3 };
pick(): string | null { return 'a'; }`,
        },
        assignment_target: {
          run: `
this.o!.n = 5;
this.o!.n! += 1;
return this.o!.n;`,
          members: 'o: { n: int } | null = { n: 3 };',
        },
        null_goes_on: {
          run: `
const s = this.pick()!;
return s === null;`,
          members: 'pick(): string | null { return null; }',
        },
        null_into_typed_variable: {
          run: `
const n: int = this.pick()!;
return n === null;`,
          members: 'pick(): int | null { return null; }',
          status: 'fails',
          says: "Trying to assign value of type 'Nil'",
          why: 'an `int` variable can not hold the `null` that `!` lets through',
        },
        float_value: {
          run: `
const o: { v?: float; w: float | null } = { v: 3, w: 5 };
return [o.v! / 2, o.w! / 2, this.pick()! / 2];`,
          members: 'pick(): float | null { return 7; }',
        },
        null_in_text: {
          run: 'const s = this.pick()!; return `${s}`;',
          members: 'pick(): string | null { return null; }',
          status: 'differs',
          gives: '<null>',
          doc: 'caveats: Text of a value',
        },
      },
    },
  },
};
