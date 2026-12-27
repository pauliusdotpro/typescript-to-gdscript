import type { Area } from '../feature.ts';
import { numberCases, objectCases, tupleCases } from './types-shared.ts';

const HERO = 'type Hero = { speed: float; level: int; name: string };';
const HIT = 'type Hit = (speed: float, level: int, name: string) => void;';

export const typesUtilityMore: Area = {
  title: 'Utility types for functions, classes and text',
  section: 'types',
  features: {
    ty_parameters: {
      name: '`Parameters<F>`',
      cases: {
        as_tuple: {
          run: `
const a: Parameters<Log> = ['orc', 3];
return [a[0] + '!', a[1] + 1, a.size()];`,
          top: 'type Log = (who: string, n: int) => void;',
        },
        one_of_them: {
          run: `
const n: Parameters<Hit>[0] = 3;
return n / 2;`,
          top: HIT,
        },
        ...tupleCases('Parameters<Hit>', { top: HIT }),
      },
    },
    ty_constructor_parameters: {
      name: '`ConstructorParameters<C>`',
      cases: {
        of_a_class: {
          run: `
const a: ConstructorParameters<typeof TyShip> = ['s', 3];
return [a[0], a[1]! + 1];`,
          top: `import { TyShip } from './TyShip';`,
          files: {
            TyShip: `
export class TyShip extends RefCounted {
  constructor(name: string = '', level: int = 1) { super(); }
}`,
          },
        },
        ...tupleCases('ConstructorParameters<Make>', {
          top: 'type Make = new (speed: float, level: int, name: string) => object;',
        }),
      },
    },
    ty_return_type: {
      name: '`ReturnType<F>`',
      cases: {
        of_a_method: {
          run: `
const o: ReturnType<typeof this.make> = this.make();
o.v = 5;
return [o.v, o.name];`,
          members: `make() { return { v: 1, name: 'a' }; }`,
        },
        ...numberCases('ReturnType<() => float>', 'ReturnType<() => int>', {}),
        ...objectCases('ReturnType<Make>', {
          top: `${HERO}\ntype Make = () => Hero;`,
        }),
      },
    },
    ty_instance_type: {
      name: '`InstanceType<C>`',
      cases: {
        of_a_class: {
          run: `
const c: InstanceType<typeof $C> = new $C();
c.n = 5;
return [c.n, this.read(c)];`,
          members: `
n: int = 1;
read(c: InstanceType<typeof $C>): int { return c.n; }`,
        },
        float_field: {
          run: `
const c: InstanceType<typeof $C> = new $C();
c.speed = 3;
const list: InstanceType<typeof $C>[] = [c];
return [c.speed / 2, list[0]!.speed / 2];`,
          members: 'speed: float = 1;',
        },
        computed_int_field: {
          run: `
const c: InstanceType<typeof $C> = new $C();
const six: float = 6;
c.n = six / 2;
return \`\${c.n}\`;`,
          members: 'n: int = 1;',
        },
        nullable: {
          run: `return [this.read(null), this.read(new $C())];`,
          members: `
n: int = 4;
read(c: InstanceType<typeof $C> | null): int { return c === null ? -1 : c.n; }`,
        },
        instanceof_it: {
          run: `
const c: InstanceType<typeof $C> = new $C();
return c instanceof $C;`,
        },
      },
    },
    ty_this_parameter_type: {
      name: '`ThisParameterType<F>` and `OmitThisParameter<F>`',
      cases: {
        this_type: {
          run: `
const o: ThisParameterType<Fn> = { n: 4 };
return o.n;`,
          top: 'type Fn = (this: { n: int }, x: int) => int;',
        },
        this_type_with_a_float: {
          run: `
const o: ThisParameterType<Fn> = { n: 3 };
return o.n / 2;`,
          top: 'type Fn = (this: { n: float }, x: int) => int;',
        },
        omitted: {
          run: `
const f: OmitThisParameter<Fn> = (x) => x * 2;
return f(4);`,
          top: 'type Fn = (this: { n: int }, x: int) => int;',
        },
        omitted_with_a_float: {
          run: `
const f: OmitThisParameter<Fn> = (x) => x / 2;
return f(3);`,
          top: 'type Fn = (this: { n: int }, x: float) => float;',
        },
      },
    },
    ty_this_type_utility: {
      name: '`ThisType<T>`',
      note: 'It gives `this` a type in methods of an object literal, which Godot does not have.',
      cases: {
        this_in_a_method: {
          run: `
const o: { n: int; go(): int } & ThisType<{ n: int }> = { n: 3, go() { return this.n; } };
return o.go();`,
          status: 'refused',
          by: 'converter',
          says: 'can go in a Dictionary',
        },
        marker_only: {
          run: `
const o: { n: int } & ThisType<{ n: int }> = { n: 3 };
return o.n;`,
        },
      },
    },
    ty_no_infer: {
      name: '`NoInfer<T>`',
      cases: {
        written: {
          run: `return [this.pick(['a', 'b'], 'b'), this.pick(['a'], 'a')];`,
          members: `
pick<T extends string>(list: T[], first: NoInfer<T>): string { return first + str(list.size()); }`,
        },
        float_argument: {
          run: 'return this.second<float>(1.5, 3) / 2;',
          members: 'second<T>(a: T, b: NoInfer<T>): T { return b; }',
        },
        ...numberCases('NoInfer<float>', 'NoInfer<int>'),
        ...objectCases('NoInfer<Hero>', { top: HERO }),
      },
    },
    ty_awaited: {
      name: '`Awaited<T>`',
      cases: {
        of_a_method: {
          async: true,
          run: `
const o: Awaited<ReturnType<$C['load']>> = await this.load();
o.n += 1;
return [o.n, o.name];`,
          members: `
async load(): Promise<{ n: int; name: string }> { return { n: 3, name: 'a' }; }`,
        },
        ...numberCases('Awaited<Promise<float>>', 'Awaited<Promise<int>>'),
        ...objectCases('Awaited<Promise<Hero>>', { top: HERO }),
      },
    },
    ty_string_case_types: {
      name: '`Uppercase`, `Lowercase`, `Capitalize`, `Uncapitalize`',
      cases: {
        written: {
          run: `
const a: Uppercase<'ab'> = 'AB';
const b: Lowercase<'AB'> = 'ab';
const c: Capitalize<'ab'> = 'Ab';
const d: Uncapitalize<'AB'> = 'aB';
return a + b + c + d;`,
        },
        in_keys: {
          run: `
const h: Handlers = { onHit: () => 1, onDie: () => 2 };
return h.onHit() + h['onDie']();`,
          top: "type Handlers = { [K in 'hit' | 'die' as `on${Capitalize<K>}`]: () => int };",
        },
        as_parameter_and_result: {
          run: `return this.shout('ab');`,
          members: `shout<S extends string>(s: S): Uppercase<S> { return s.to_upper() as Uppercase<S>; }`,
        },
        in_a_switch: {
          run: `
const k: Uppercase<'on' | 'off'> = 'OFF';
switch (k as 'ON' | 'OFF') {
  case 'ON': return 1;
  case 'OFF': return 2;
}`,
        },
        nullable: {
          run: `
let k: Uppercase<'on'> | null = null;
const was = k === null;
k = 'ON';
return [was, k];`,
        },
      },
    },
    ty_property_key: {
      name: '`PropertyKey`',
      cases: {
        text: {
          run: `
const k: PropertyKey = 'a';
return k === 'a';`,
        },
        read_with_it: {
          run: `return [this.read({ a: 5 }, 'a'), this.read({ a: 5 }, 'b') == null];`,
          members: `read(o: Record<string, int>, k: PropertyKey): int | undefined { return o[k as string]; }`,
        },
        computed_number: {
          run: `
const four: float = 4;
const k: PropertyKey = four / 2;
const d: Record<number, string> = { 2: 'b' };
return d[k] === 'b';`,
        },
      },
    },
    ty_array_like: {
      name: '`ArrayLike<T>`',
      note: 'Write `T[]`.',
      cases: {
        written: {
          run: `
const l: ArrayLike<int> = [1, 2];
return l[0];`,
          status: 'refused',
          by: 'typescript',
          says: "Cannot find name 'ArrayLike'",
        },
      },
    },
    ty_promise_like: {
      name: '`PromiseLike<T>`',
      note: 'Write `Promise<T>` as the result of an `async` method.',
      cases: {
        as_parameter: {
          async: true,
          run: 'return await this.wait(this.load());',
          members: `
async load(): Promise<int> { return 3; }
async wait(p: PromiseLike<int>): Promise<int> { return await p; }`,
          status: 'refused',
          by: 'converter',
          says: 'await',
        },
      },
    },
  },
};
