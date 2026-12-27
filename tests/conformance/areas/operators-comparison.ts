import type { Area, Feature } from '../feature.ts';
import { equalityTraps, relationTraps } from './operators-traps-compared.ts';

const BY_CONTENT =
  'For arrays and dictionaries say which you mean: `is_same(a, b)` or `gd.ops.eq(a, b)`.';

const inner = (body: string, classes: string) => `
export class $C extends RefCounted {
  run(): unknown {
${body.trim()}
  }
}
export namespace $C {
${classes.trim()}
}
`;

const ANIMALS = `
  export class Animal extends RefCounted {
    legs: int = 4;
  }
  export class Dog extends Animal {
    bark(): string {
      return 'wuff';
    }
  }
  export class Cat extends Animal {}`;

const inArray = (list: string): Feature['cases'][string] => ({
  run: `
let list: ${list} = [5, 6];
return 1 in list;`,
  status: 'refused',
  by: 'converter',
  says: '`in` on an array checks for an index',
});

export const operatorsComparison: Area = {
  title: 'Comparison operators',
  section: 'syntax',
  features: {
    op_loose_equality: {
      name: 'Equality `a == b`',
      note: BY_CONTENT,
      cases: equalityTraps('=='),
    },
    op_loose_inequality: {
      name: 'Inequality `a != b`',
      note: BY_CONTENT,
      cases: equalityTraps('!='),
    },
    op_strict_equality: {
      name: 'Strict equality `a === b`',
      note: BY_CONTENT,
      cases: equalityTraps('==='),
    },
    op_strict_inequality: {
      name: 'Strict inequality `a !== b`',
      note: BY_CONTENT,
      cases: equalityTraps('!=='),
    },
    op_less_than: {
      name: 'Less than `a < b`',
      cases: relationTraps('<', (a, b) => a < b),
    },
    op_greater_than: {
      name: 'Greater than `a > b`',
      cases: relationTraps('>', (a, b) => a > b),
    },
    op_less_or_equal: {
      name: 'Less than or equal `a <= b`',
      cases: relationTraps('<=', (a, b) => a <= b),
    },
    op_greater_or_equal: {
      name: 'Greater than or equal `a >= b`',
      cases: relationTraps('>=', (a, b) => a >= b),
    },
    op_in: {
      name: '`key in object`',
      note: 'For dictionaries. An array has `list.has(x)`, which looks for an element.',
      cases: {
        dictionary: {
          run: `
let d: Record<string, int> = { a: 1, b: 0 }; let key = 'b'; let f = (k: string) => k in d;
return ['a' in d, key in d, 'z' in d, !('z' in d), 'a' in d && 'z' in d, f('a'), 'a' in this.d];`,
          members: '  d: { a?: int } = { a: 1 };',
        },
        null_value: {
          run: `
let d: { a: int | null; b?: int } = { a: null };
return ['a' in d, 'b' in d];`,
        },
        number_key: {
          run: `
let d: Record<number, int> = { 1: 5 }; let names: Record<string, int> = { 1: 5 }; let n: int = 1;
return [1 in d, 2 in d, n in d, 1 in names, '1' in names];`,
        },
        number_key_of_any: {
          run: `
let d: any = { 1: 5 };
return [1 in d, '1' in d];`,
          status: 'differs',
          gives: [true, false],
          doc: 'caveats: Number keys',
        },
        float_key: {
          run: `
let d: Record<number, int> = { 1: 5 }; let half: float = 0.5;
return (half + 0.5) in d;`,
        },
        json: {
          run: `
let d = JSON.parse_string('{"a": 1, "b": null}') as { a: int; b: int | null; c?: int };
return ['a' in d, 'b' in d, 'c' in d];`,
          js: false,
          expect: [true, true, false],
        },
        narrowing: {
          run: `
let area = (s: { r: int } | { w: int; h: int }): int => 'r' in s ? s.r * 3 : s.w * s.h;
return [area({ r: 2 }), area({ w: 2, h: 5 })];`,
        },
        members_of_a_class: {
          file: inner(
            `
    let cat = new $C.Cat(); let dog: any = new $C.Dog();
    return ['legs' in cat, 'wings' in cat, 'bark' in dog, 'legs' in dog];`,
            ANIMALS,
          ),
        },
        inherited: {
          status: 'refused',
          by: 'converter',
          says: 'in JavaScript, so this is always true there',
          run: `
let d = { a: 1 };
return ['toString' in d, 'constructor' in d];`,
        },
        array: inArray('int[]'),
        array_in_an_any_parameter: {
          run: 'return this.f([5, 6]);',
          members: `
  f(list: any): boolean[] {
    return [1 in list, 5 in list];
  }`,
          gives: [false, true],
          status: 'differs',
          doc: 'javascript-names: Objects and JSON',
        },
        array_in_any: {
          status: 'refused',
          by: 'converter',
          says: '`in` on an array checks for an index',
          run: `
let list: any = [5, 6];
return [1 in list, 5 in list];`,
        },
      },
    },
    op_instanceof: {
      name: '`value instanceof Class`',
      note: 'The right side has to be the name of a class.',
      test262: ['Symbol.hasInstance'],
      cases: {
        classes: {
          file: inner(
            `
    let a: RefCounted = new $C.Dog(); let b: RefCounted = new $C.Animal();
    return [a instanceof $C.Dog, a instanceof $C.Animal, a instanceof $C.Cat, b instanceof $C.Dog, b instanceof RefCounted, !(b instanceof $C.Dog)];`,
            ANIMALS,
          ),
        },
        narrowing: {
          file: inner(
            `
    let list: RefCounted[] = [new $C.Dog(), new RefCounted(), new $C.Cat()];
    let r: any[] = [];
    let legs = (x: RefCounted): int => (!(x instanceof $C.Animal) ? 0 : x.legs);
    for (let x of list) r.append(x instanceof $C.Dog ? x.bark() : legs(x));
    return r;`,
            ANIMALS,
          ),
        },
        null_and_primitives: {
          file: inner(
            `
    let list: any[] = [null, 1, 1.5, 'a', true, [1], { a: 1 }, () => 1, new $C.Cat()];
    let r: bool[] = [];
    for (let x of list) r.append(x instanceof $C.Animal);
    return r;`,
            ANIMALS,
          ),
        },
        after_a_type_assertion: {
          file: inner(
            `
    let x = new $C.Cat() as unknown as $C.Dog;
    return [x instanceof $C.Dog, (x as RefCounted) instanceof $C.Cat];`,
            ANIMALS,
          ),
        },
        array: {
          run: `
let x: any = [1]; let typed: any = this.list; let o: any = {};
return [x instanceof Array, typed instanceof Array, o instanceof Array];`,
          members: '  list: int[] = [];',
        },
        plain_object: {
          run: `
let o: any = { a: 1 };
return o instanceof Object;`,
          gives: false,
          status: 'differs',
          doc: 'javascript-names: Objects and JSON',
        },
        class_in_variable: {
          run: `
let K = $C; let a: RefCounted = this;
return a instanceof K;`,
          status: 'refused',
          by: 'godot',
          says: 'cannot be used as a type',
        },
        class_as_a_parameter: {
          run: 'return this.check(this, $C);',
          members: `
  check(x: RefCounted, K: new () => RefCounted): bool {
    return x instanceof K;
  }`,
          status: 'refused',
          by: 'godot',
          says: 'cannot be used as a type',
        },
        has_instance_symbol: {
          file: inner(
            'return (2 as any) instanceof $C.Even;',
            `
  export class Even extends RefCounted {
    static [Symbol.hasInstance](n: int): bool {
      return n % 2 === 0;
    }
  }`,
          ),
          status: 'refused',
          by: 'godot',
          says: 'Expected function name after "func"',
        },
      },
    },
  },
};
