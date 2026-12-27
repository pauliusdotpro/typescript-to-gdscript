import type { Area } from '../feature.ts';
import { ENGINE_VALUE } from './types-shared.ts';

export const typesSpecial: Area = {
  title: '`any`, `unknown`, `never`, `void` and `object`',
  section: 'types',
  features: {
    ty_any: {
      name: '`any`',
      note: 'Nothing is checked and Godot gets no type. Use the real type or `unknown`.',
      cases: {
        holds_anything: {
          run: `
let x: any = 1;
const a = x + 1;
x = 'text';
const b = x + '!';
x = [1, 2];
return [a, b, x.size(), x[1]];`,
        },
        object_members: {
          run: `
const o: any = { name: 'a', pos: { x: 3 } };
o.name = 'b';
o.extra = [1];
return [o.name, o.pos.x, o['extra'], o];`,
        },
        missing_member: {
          run: `
const o: any = { a: 1 };
return o.b == null;`,
          status: 'fails',
          says: 'b',
          why: 'reading a key that is missing through `any` stops the function',
        },
        into_a_number: {
          run: `
const x: any = 7;
const f: float = x;
return [f / 2, this.half(x)];`,
          members: 'half(n: float): float { return n / 2; }',
        },
        into_a_number_member: {
          run: `
const x: any = 7;
const g: { v: float } = { v: x };
return g.v / 2;`,
        },
        unchecked_method: {
          run: `
return this.x.toUpperCase();`,
          members: `x: any = 'text';`,
          status: 'warned',
          says: "is JavaScript's name. Write",
        },
        function_value: {
          run: `
const f: any = (n: int) => n * 2;
return f(4);`,
          status: 'refused',
          by: 'godot',
          says: 'Function "f()" not found',
        },
        function_value_in_field: {
          run: 'return this.f(4);',
          members: 'f: any = (n: int) => n * 2;',
        },
        in_operator_with_array: {
          status: 'refused',
          by: 'converter',
          says: '`in` on an array checks for an index',
          run: `
const list: any = [5, 6];
return [0 in list, 5 in list];`,
        },
        engine_value_as_object: {
          run: `
const v: any = Vector2(3, 4);
return this.x_of(v);`,
          members: 'x_of(p: { x: float }): float { return p.x; }',
          js: false,
          expect: 3,
          status: 'fails',
          says: "Nonexistent function 'get' in base 'Vector2'",
          why: ENGINE_VALUE,
        },
        adds_null: {
          run: `
const x: any = this.nothing;
return x + 1;`,
          members: 'nothing: any = null;',
          status: 'fails',
          says: 'Invalid operands',
          why: 'a calculation with `null` stops the function',
        },
        divides_an_int: {
          run: `
const x: any = 7;
return x / 2;`,
        },
        compared_with_another_type: {
          run: `
const x: any = this.pick();
return x === 'a';`,
          members: 'pick(): any { return 1; }',
        },
      },
    },
    ty_unknown: {
      name: '`unknown`',
      cases: {
        narrowed_by_equality: {
          run: `
const x: unknown = 5;
return [x === 5, x !== null, this.same(5, 5), this.same('a', 'a'), this.same('a', 'b')];`,
          members: 'same(a: unknown, b: unknown): boolean { return a === b; }',
        },
        compared_with_another_type: {
          run: `return this.same(5, '5');`,
          members: 'same(a: unknown, b: unknown): boolean { return a === b; }',
        },
        narrowed_by_helper: {
          run: `return [this.kind(5), this.kind(5.5), this.kind('s'), this.kind(null)];`,
          members: `
kind(x: unknown): string {
  if (gd.is(x, int)) return 'int ' + str(x + 1);
  if (gd.is(x, float)) return 'float ' + str(x + 1);
  if (gd.is(x, String)) return 'string ' + x;
  return 'none';
}`,
          js: false,
          expect: ['int 6', 'float 6.5', 'string s', 'none'],
        },
        cast: {
          run: `
const x: unknown = { hp: 3 };
return (x as { hp: int }).hp + 1;`,
        },
        in_text: {
          run: `return [this.show('a'), this.show(5), this.show(true)];`,
          members: 'show(x: unknown): string { return `${x}`; }',
        },
        null_in_text: {
          run: 'return this.show(null);',
          members: 'show(x: unknown): string { return `${x}`; }',
        },
        into_a_float: {
          run: `
const x: unknown = 3;
const f = x as float;
const g: float = x as float;
return [f / 2, g / 2];`,
        },
        in_a_dictionary: {
          run: `
const d: Record<string, unknown> = { a: 1, b: null };
return [d['a'] !== null, d['b'] === null, d.size()];`,
        },
      },
    },
    ty_never: {
      name: '`never`',
      cases: {
        exhaustive_check: {
          run: `return [this.area({ kind: 'square', w: 3 }), this.area({ kind: 'line' })];`,
          top: `type Shape = { kind: 'square'; w: int } | { kind: 'line' };`,
          members: `
area(s: Shape): int {
  if (s.kind === 'square') return s.w * s.w;
  if (s.kind === 'line') return 0;
  const rest: never = s;
  return rest;
}`,
        },
        never_returns: {
          run: `
if (this.n > 5) this.fail('big');
return this.n;`,
          members: `
n: int = 1;
fail(message: string): never { while (true) print(message); }`,
        },
        empty_array: {
          run: `
const none: never[] = [];
const list: int[] = none;
return list.size();`,
          status: 'refused',
          by: 'converter',
          says: 'Array[int]',
        },
      },
    },
    ty_void: {
      name: '`void`',
      cases: {
        no_result: {
          run: `
this.add(2);
this.add(3);
return this.sum;`,
          members: `
sum: int = 0;
add(n: int): void { this.sum += n; }`,
        },
        early_return: {
          run: `
this.add(-1);
this.add(3);
return this.sum;`,
          members: `
sum: int = 0;
add(n: int): void { if (n < 0) return; this.sum += n; }`,
        },
        callback_with_a_result: {
          run: `
const log: int[] = [];
const each = (f: (n: int) => void): void => { f(1); f(2); };
each((n) => log.append(n));
each((n) => n * 2);
return log;`,
        },
        result_used_as_value: {
          run: `
const f: () => void = () => 5;
const x = f();
return x == null;`,
        },
        async_method: {
          async: true,
          run: `
await this.add(2);
return this.sum;`,
          members: `
sum: int = 0;
async add(n: int): Promise<void> { this.sum += n; }`,
        },
        returns_another_call: {
          run: `
this.outer();
return this.sum;`,
          members: `
sum: int = 0;
inner(): void { this.sum += 1; }
outer(): void { return this.inner(); }`,
        },
      },
    },
    ty_object: {
      name: '`object`',
      cases: {
        any_non_primitive: {
          run: `
const a: object = { x: 1 };
const b: object = [1, 2];
return [a === null, this.is_same_size(a), (b as int[])[1]];`,
          members: 'is_same_size(o: object): boolean { return o !== null; }',
        },
        cast_back: {
          run: `
const a: object = { x: 1 };
return (a as { x: int }).x;`,
        },
        engine_object: {
          run: `
const a: object = new RefCounted();
return a instanceof RefCounted;`,
        },
        compared: {
          run: `
const a: object = { x: 1 };
const b: object = { x: 1 };
return a === b;`,
        },
        member_with_a_float: {
          run: `
const a: object = { v: 3 };
return (a as { v: float }).v / 2;`,
        },
      },
    },
    ty_empty_object: {
      name: 'The empty object type `{}`',
      cases: {
        anything_but_null: {
          run: `
const a: {} = 5;
const b: {} = 'x';
const c: {} = { y: 1 };
return [a, b, c];`,
        },
        in_an_array: {
          run: `
const l: {}[] = [1, 'a', true];
return [l, l.size()];`,
        },
        compared_with_another_type: {
          status: 'refused',
          by: 'converter',
          says: 'whether both are the very same array or dictionary',
          run: 'return this.same(1, "a");',
          members: 'same(a: {}, b: {}): boolean { return a === b; }',
        },
        divided: {
          run: `
const a: {} = 3;
return (a as float) / 2;`,
        },
      },
    },
  },
};
