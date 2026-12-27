import type { Area } from '../feature.ts';

const ITEM = {
  TyItem: `
export class TyItem extends RefCounted {
  static made: int = 5;
  n: int = 4;
  speed: float = 1;
}`,
};
const IMPORT_ITEM = `import { TyItem } from './TyItem';`;

export const typesSignatures: Area = {
  title: 'Call signatures, constructor types and overloads',
  section: 'types',
  features: {
    ty_call_signature: {
      name: 'Call signatures',
      cases: {
        in_an_interface: {
          run: `
const f: Op = (a, b) => a + b;
return [f(1, 2), this.use(f)];`,
          top: 'interface Op { (a: int, b: int): int }',
          members: 'use(op: Op): int { return op(3, 4); }',
        },
        float_parameter: {
          run: `
const f: Op = (a) => a / 2;
return [f(3), this.op(5)];`,
          top: 'type Op = { (a: float): float };',
          members: 'op: Op = (a) => a / 2;',
        },
        float_result: {
          run: `
const f: Op = () => 3;
return f() / 2;`,
          top: 'type Op = { (): float };',
        },
        nullable: {
          run: `return [this.go(null), this.go((n) => n + 1)];`,
          top: 'interface Op { (n: int): int }',
          members: 'go(f: Op | null): int { return f !== null ? f(1) : -1; }',
        },
        with_a_property: {
          run: `
const f = ((n: int) => n + 1) as Counter;
f.count = 5;
return [f(1), f.count];`,
          top: 'interface Counter { (n: int): int; count: int }',
          status: 'fails',
          says: 'count',
          why: 'a function can not hold properties in Godot',
        },
      },
    },
    ty_construct_signature: {
      name: 'Construct signatures and constructor types `new () => T`',
      cases: {
        in_a_parameter: {
          run: 'return this.build(TyItem).n;',
          top: IMPORT_ITEM,
          members: 'build(m: new () => TyItem): TyItem { return new m(); }',
          files: ITEM,
        },
        in_an_interface_with_statics: {
          run: `
const m: Maker = TyItem;
return [new m().n, m.made];`,
          top: `${IMPORT_ITEM}
interface Maker { new (): TyItem; made: int }`,
          files: ITEM,
        },
        with_arguments: {
          run: `return [this.build(TyThing, 3).n, this.build(TyThing, 5).half()];`,
          top: `import { TyThing } from './TyThing';`,
          members: `build(m: new (n: float) => TyThing, n: float): TyThing { return new m(n); }`,
          files: {
            TyThing: `
export class TyThing extends RefCounted {
  n: float = 0;
  constructor(n: float = 0) { this.n = n; }
  half(): float { return this.n / 2; }
}`,
          },
          js: false,
          expect: [3, 2.5],
        },
        generic_factory: {
          run: `
const a = this.make(TyItem);
a.speed = 3;
return [a.n, a.speed / 2];`,
          top: IMPORT_ITEM,
          members: 'make<T>(K: new () => T): T { return new K(); }',
          files: ITEM,
        },
        generic_alias: {
          run: `
const f = (K: Make<TyItem>): int => new K().n;
return f(TyItem);`,
          top: `${IMPORT_ITEM}
type Make<T> = new () => T;`,
          files: ITEM,
        },
        class_and_child: {
          run: `return [this.make(TyItem).n, this.make(TyChild).n];`,
          top: `${IMPORT_ITEM}
import { TyChild } from './TyChild';`,
          members: 'make(K: typeof TyItem): TyItem { return new K(); }',
          files: {
            ...ITEM,
            TyChild: `
import { TyItem } from './TyItem';
export class TyChild extends TyItem { extra: int = 1; }`,
          },
        },
        in_an_array: {
          run: `
const all: (new () => TyItem)[] = [TyItem, TyItem];
let sum = 0;
for (const K of all) sum += new K().n;
return sum;`,
          top: IMPORT_ITEM,
          files: ITEM,
        },
        abstract_one: {
          run: `return this.is_given(TyItem);`,
          top: IMPORT_ITEM,
          members: `is_given(c: (abstract new () => TyItem) | null): boolean { return c !== null; }`,
          files: ITEM,
        },
      },
    },
    ty_overloads: {
      name: 'Function overloads',
      cases: {
        method: {
          run: `return [this.show(3), this.show('a'), this.show('a', 2)];`,
          members: `
show(x: int): string;
show(x: string, times?: int): string;
show(x: int | string, times: int = 1): string {
  let r = '';
  for (let i = 0; i < times; i++) r += str(x);
  return r;
}`,
        },
        different_results: {
          run: `
const n = this.conv(3);
const s = this.conv('a');
return [n + 1, s + '!'];`,
          members: `
conv(x: int): int;
conv(x: string): string;
conv(x: any): any { return x; }`,
        },
        float_result: {
          run: `return this.conv(3) / 2;`,
          members: `
conv(x: float): float;
conv(x: string): string;
conv(x: any): any { return x; }`,
        },
        float_in_a_union: {
          run: `return this.half(3);`,
          members: `
half(x: float): float;
half(x: string): float;
half(x: float | string): float { return gd.is(x, String) ? 0 : (x as float) / 2; }`,
          js: false,
          expect: 1.5,
        },
        null_argument: {
          run: 'return [this.f(2), this.f(null)];',
          members: `
f(x: int): int;
f(x: null): string;
f(x: int | null): int | string { return x === null ? 'nothing' : x * 2; }`,
        },
        static_method: {
          run: `return [$C.of(1), $C.of('x')];`,
          members: `
static of(x: int): string;
static of(x: string): string;
static of(x: int | string): string { return str(x) + '.'; }`,
        },
        constructor_overload: {
          run: 'return [new TyPair().v, new TyPair(3, 4).v];',
          top: `import { TyPair } from './TyPair';`,
          files: {
            TyPair: `
export class TyPair extends RefCounted {
  v: int = 0;
  constructor();
  constructor(a: int, b: int);
  constructor(a: int = 1, b: int = 2) { this.v = a * 10 + b; }
}`,
          },
          js: false,
          expect: [12, 34],
        },
        inherited_and_overridden: {
          run: 'return [new TyShouter().say(1), new TyShouter().say("a")];',
          top: `import { TyShouter } from './TyShouter';`,
          files: {
            TySayer: `
export class TySayer extends RefCounted {
  say(x: int): string;
  say(x: string): string;
  say(x: int | string): string { return str(x); }
}`,
            TyShouter: `
import { TySayer } from './TySayer';
export class TyShouter extends TySayer {
  say(x: int): string;
  say(x: string): string;
  say(x: int | string): string { return super.say(x as int) + '!'; }
}`,
          },
        },
        abstract_method: {
          file: `
export class $C extends RefCounted {
  run(): unknown { return new $C.B().f(1); }
}
export namespace $C {
  export abstract class A extends RefCounted {
    abstract f(a: int): int;
    abstract f(a: int, b: int): int;
  }
  export class B extends A {
    f(a: int, b: int = 5): int { return a + b; }
  }
}`,
          status: 'refused',
          by: 'godot',
          says: 'has the same name as a previously declared function',
        },
      },
    },
    ty_this_parameter: {
      name: '`this` parameters `f(this: T)`',
      note: 'Leave it out: a function can not get another `this` in Godot. Pass the object as an ordinary argument.',
      cases: {
        in_a_method: {
          run: 'return this.next(2);',
          members: `
n: int = 5;
next(this: $C, by: int): int { return this.n + by; }`,
        },
        with_a_default: {
          run: `return this.go('q');`,
          members: `go(this: any, s: string = 'x'): string { return s; }`,
        },
        in_a_module_function: {
          run: `return make('q');`,
          top: `import { make } from './ty_this_param';`,
          files: {
            ty_this_param: `export function make(this: any, s: string = 'x'): string { return s; }`,
          },
        },
        in_a_function_expression: {
          status: 'refused',
          by: 'converter',
          says: '`this` in a `function`',
          run: `
const o = { n: 5, go: function (this: { n: int }, by: int): int { return this.n + by; } };
return o.go(2);`,
        },
        in_a_function_type: {
          run: `
const f: (this: void, n: float) => float = (n) => n / 2;
return f(3);`,
        },
      },
    },
  },
};
