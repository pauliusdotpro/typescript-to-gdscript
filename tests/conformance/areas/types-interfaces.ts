import type { Area } from '../feature.ts';
import { objectCases } from './types-shared.ts';

export const typesInterfaces: Area = {
  title: 'Interfaces, unions and intersections',
  section: 'types',
  features: {
    ty_interface: {
      name: 'Interfaces',
      note: 'For dictionaries prefer `type`, as an interface value does not fit a plain `Dictionary`.',
      cases: {
        of_a_literal: {
          run: `
const e: Enemy = { name: 'orc', hp: 3 };
e.hp += 2;
const list: Enemy[] = [e, { name: 'elf', hp: 1 }];
return [e.hp, list[1]!.hp, this.label(list[0]!)];`,
          top: 'interface Enemy { name: string; hp: int }',
          members: `label(e: Enemy): string { return e.name + '!'; }`,
        },
        nullable_field: {
          run: `
const before = this.current === null;
this.current = { name: 'orc' };
return [before, this.current.name];`,
          top: 'interface Enemy { name: string }',
          members: 'current: Enemy | null = null;',
        },
        exported_from_another_file: {
          run: `
const p: Point = { x: 1, y: 3 };
return this.sum(p);`,
          top: `import type { Point } from './ty_iface_types';`,
          files: {
            ty_iface_types: 'export interface Point { x: float; y: float }',
          },
          members: 'sum(p: Point): float { return p.x / 2 + p.y / 2; }',
        },
        into_plain_dictionary: {
          run: `
const e: Enemy = { name: 'orc' };
return this.count(e);`,
          top: 'interface Enemy { name: string }',
          members: 'count(d: Dictionary): int { return d.size(); }',
          js: false,
          status: 'refused',
          by: 'typescript',
          says: 'Index signature',
        },
        ...objectCases('Hero', {
          top: 'interface Hero { speed: float; level: int; name: string }',
        }),
      },
    },
    ty_interface_extends: {
      name: 'Interfaces that extend others',
      cases: {
        one_and_several: {
          run: `
const c: C = { a: 1, b: 3, c: 'x' };
c.b = 5;
return [c.a / 2, c.b / 2, c.c, this.read_a(c) / 2];`,
          top: `
interface A { a: float }
interface B { b: float }
interface C extends A, B { c: string }`,
          members: 'read_a(o: A): float { return o.a; }',
        },
        narrower_property: {
          run: `
const c: Red = { color: 'red', n: 1 };
return c.color === 'red' ? c.n : 0;`,
          top: `
interface Colored { color: string }
interface Red extends Colored { color: 'red'; n: int }`,
        },
        generic_interface: {
          run: `
const o: Tagged = { v: 3, tag: 'x' };
return [o.v / 2, o.tag];`,
          top: `
interface Box<T> { v: T }
interface Tagged extends Box<float> { tag: string }`,
        },
        of_an_engine_class: {
          run: `
const n = new Node() as Tagged;
n.name = 'abc';
const r = str(n.name);
n.free();
return r;`,
          top: 'interface Tagged extends Node { tag?: string }',
          js: false,
          expect: 'abc',
        },
        of_a_generic_alias: {
          run: `
const o: Tagged = { v: 3, tag: 'x' };
return [o.v / 2, o.tag];`,
          top: `
type Box<T> = { v: T };
interface Tagged extends Box<float> { tag: string }`,
        },
        ...objectCases('Hero', {
          top: `
type Moving = { speed: float; level: int };
interface Hero extends Moving { name: string }`,
        }),
      },
    },
    ty_interface_merging: {
      name: 'Two interfaces with one name',
      cases: {
        two_parts: {
          run: `
const o: Box = { w: 3, label: 'a' };
o.w += 1;
return [o.w, o.label];`,
          top: `
interface Box { w: int }
interface Box { label: string }`,
        },
        with_overloads: {
          run: `return [this.go(1), this.go('a')];`,
          members: `
f: Conv = (x: int | string): string => str(x) + '!';
go(x: int | string): string { return this.f(x as int); }`,
          top: `
interface Conv { (x: int): string }
interface Conv { (x: string): string }`,
        },
        ...objectCases('Hero', {
          top: `
interface Hero { speed: float }
interface Hero { level: int; name: string }`,
        }),
      },
    },
    ty_union: {
      name: 'Union types',
      note: 'Godot gets no type for a union, so a value stays what it was made as.',
      cases: {
        of_primitives: {
          run: `
let x: int | string = 1;
const a = x + 1;
x = 'b';
return [a, x + '!', this.show(3), this.show('z')];`,
          members: `show(v: int | string): string { return str(v); }`,
        },
        float_or_null: {
          run: `
let f: float | null = null;
f = 3;
const o: { f: float | null } = { f: 1 };
return [f / 2, o.f! / 2, this.half(5), this.half(null)];`,
          members:
            'half(n: float | null): float { return n === null ? -1 : n / 2; }',
        },
        float_or_text: {
          run: `
const x: float | string = 3;
const list: (float | string)[] = [5, 'a'];
return [x / 2, (list[0] as float) / 2, this.half(7)];`,
          members: `half(x: float | string): float { return gd.is(x, String) ? 0 : (x as float) / 2; }`,
          js: false,
          expect: [1.5, 2.5, 3.5],
        },
        float_field_from_an_int: {
          run: `
const i: int = 3;
this.size = i;
return this.size / 2;`,
          members: 'size: float | null = null;',
        },
        int_or_float: {
          run: `
const x: int | float = 3;
return x / 2;`,
        },
        computed_number_in_a_nullable_int: {
          run: `
this.n = this.f / 2;
switch (this.n) {
  case 3: return 'three';
  default: return 'other';
}`,
          members: `
f: float = 6;
n: int | null = null;`,
        },
        null_in_text: {
          run: 'const x: int | null = this.pick(); return `${x}`;',
          members: 'pick(): int | null { return null; }',
        },
        of_arrays: {
          run: `
const a: int[] | string[] = ['x', 'y'];
const b: float[] | string[] = [1, 3];
return [a.size(), a[0], (b[1] as float) / 2];`,
        },
        nullable_array: {
          run: `return [this.f([1]), this.f([]), this.f(null)];`,
          members: `f(a: int[] | null): string { return a ? 'given' : 'none'; }`,
        },
        of_classes: {
          run: `
const x: Node | Resource = new Resource();
return [x instanceof Node, x instanceof Resource];`,
        },
        class_or_object: {
          run: `
const c = new $C();
const o = { n: 5 };
this.grow(c);
this.grow(o);
return [c.n, o.n];`,
          members: `
n: int = 2;
grow(v: $C | { n: int }): void { v.n += 1; }`,
        },
        engine_value_or_object: {
          run: 'return [this.f(Vector2(3, 4)), this.f({ x: 5 })];',
          members: 'f(v: Vector2 | { x: float }): float { return v.x; }',
          js: false,
          expect: [3, 5],
        },
        function_or_value: {
          run: 'return [this.f(5), this.f(() => 6)];',
          members: `
f(v: int | (() => int)): int { return gd.is(v, int) ? v : (v as () => int)(); }`,
          js: false,
          expect: [5, 6],
        },
      },
    },
    ty_literal_type: {
      name: 'Literal types',
      cases: {
        strings: {
          run: `
const m: Mode = 'fast';
return [m === 'fast', this.pick('slow'), this.pick(m)];`,
          top: `type Mode = 'fast' | 'slow';`,
          members: `pick(m: Mode): int { switch (m) { case 'fast': return 1; case 'slow': return 2; } }`,
        },
        numbers: {
          run: `
const side: 1 | -1 = -1;
return [side * 3, this.pick(2), this.pick(6)];`,
          members: `pick(n: 2 | 4 | 6): string { switch (n) { case 2: return 'two'; default: return 'more'; } }`,
        },
        number_divided: {
          run: `
const n: 1 | 3 = 3;
return n / 2;`,
        },
        fractions: {
          run: `
const f: 0.5 | 1 = 1;
return f / 2;`,
        },
        from_a_computed_number: {
          run: `
const x: float = 6;
return this.pick((x / 3) as 2);`,
          members: `pick(n: 2 | 4): string { switch (n) { case 2: return 'two'; default: return 'more'; } }`,
        },
        booleans: {
          run: `
const on: true = true;
const r: { ok: true; v: int } | { ok: false } = { ok: on, v: 3 };
return r.ok ? r.v : 0;`,
        },
        nullable: {
          run: `
let m: 'a' | 'b' | null = null;
const was = m === null;
m = 'b';
return [was, m + '!'];`,
        },
        text_or_number: {
          run: `return [this.f('auto'), this.f(4)];`,
          members: `f(size: 'auto' | int): string { return str(size); }`,
        },
      },
    },
    ty_discriminated_union: {
      name: 'Discriminated unions',
      cases: {
        by_string: {
          run: `
const l: Shape[] = [{ kind: 'circle', r: 1 }, { kind: 'box', w: 3, h: 1 }];
return l.map((s) => this.area(s));`,
          top: `
type Shape = { kind: 'circle'; r: float } | { kind: 'box'; w: float; h: float };`,
          members: `
area(s: Shape): float {
  switch (s.kind) {
    case 'circle': return s.r / 2;
    case 'box': return (s.w / 2) * s.h;
  }
}`,
        },
        by_number: {
          run: `return [this.f({ v: 1, a: 'x' }), this.f({ v: 2, b: 5 })];`,
          top: `type Save = { v: 1; a: string } | { v: 2; b: int };`,
          members: `
f(s: Save): string {
  switch (s.v) {
    case 1: return s.a;
    case 2: return str(s.b);
  }
}`,
        },
        by_number_from_json: {
          run: `
const s = JSON.parse_string('{"v": 1, "a": "x"}') as Save;
switch (s.v) {
  case 1: return s.a;
  default: return 'unknown version';
}`,
          top: `type Save = { v: 1; a: string } | { v: 2; b: int };`,
          js: false,
          expect: 'x',
        },
        by_string_from_json: {
          run: `
const s = JSON.parse_string('{"kind": "b", "n": 2}') as { kind: 'a' } | { kind: 'b'; n: int };
return s.kind === 'b' ? s.n : 0;`,
          js: false,
          expect: 2,
        },
        by_boolean: {
          run: `return [this.f({ ok: true, v: 3 }), this.f({ ok: false, error: 'e' })];`,
          top: `type Result = { ok: true; v: float } | { ok: false; error: string };`,
          members: `f(r: Result): unknown { if (r.ok) return r.v / 2; return r.error; }`,
        },
        by_enum: {
          file: `
type Act = { t: $C.T.MOVE; d: float } | { t: $C.T.WAIT };
export class $C extends RefCounted {
  f(a: Act): float { return a.t === $C.T.MOVE ? a.d / 2 : -1; }
  run(): unknown { return [this.f({ t: $C.T.MOVE, d: 3 }), this.f({ t: $C.T.WAIT })]; }
}
export namespace $C { export enum T { MOVE, WAIT } }`,
        },
        by_null: {
          run: `return [this.f({ error: null, v: 3 }), this.f({ error: 'bad' })];`,
          top: `type R = { error: null; v: float } | { error: string };`,
          members: `f(r: R): unknown { if (r.error === null) return r.v / 2; return r.error; }`,
        },
        by_number_or_text: {
          run: `return [this.f({ code: 404 }), this.f({ code: 'none' })];`,
          top: `type R = { code: 404 } | { code: 'none' };`,
          members: `f(r: R): string { return r.code === 'none' ? 'n' : 'e'; }`,
        },
      },
    },
    ty_intersection: {
      name: 'Intersection types',
      cases: {
        of_objects: {
          run: `
const o: Named & { hp: int } = { name: 'a', hp: 3 };
o.hp += 2;
return [o.name, o.hp];`,
          top: 'type Named = { name: string };',
        },
        of_a_class: {
          run: `
const c = new $C() as $C & { hp: int };
return c.hp;`,
          members: 'hp: int = 3;',
        },
        with_a_union: {
          run: `
const o: Common & (Text | Num) = { id: 1, n: 3 };
return 'n' in o ? o.n / 2 : 0;`,
          top: `
type Common = { id: int };
type Text = { text: string };
type Num = { n: float };`,
        },
        any_string_with_hints: {
          run: `
const c: 'red' | (string & {}) = 'pink';
return c + '!';`,
        },
        with_a_computed_type: {
          run: `
const o: { a: int } & Pick<{ speed: float }, 'speed'> = { a: 1, speed: 3 };
return o.speed / 2;`,
        },
        ...objectCases('Moving & Named', {
          top: `
interface Moving { speed: float; level: int }
type Named = { name: string };`,
        }),
      },
    },
  },
};
