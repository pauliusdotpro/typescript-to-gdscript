import type { Area } from '../feature.ts';
import { featuresOf, refused, type Entry } from '../library-names.ts';

const D = 'const d: Record<string, int> = { b: 1, a: 2 };';
const missing = (name: string) => `Property '${name}' does not exist on type`;

export const libraryObject: Area = {
  title: 'Object',
  section: 'library',
  features: {
    ...featuresOf('Object', {
      constructors: {
        Object: {
          note: 'Makes a Godot `Object`, which is no dictionary: write `{}`.',
          cases: {
            new: {
              run: 'const o: any = new Object(); o.a = 1; return o.a;',
              status: 'warned',
              says: 'which takes no new properties and has to be freed. Write',
            },
            call: {
              run: 'const o: any = Object(); return o != null;',
              status: 'refused',
              by: 'typescript',
              says: "Value of type 'typeof GodotObject' is not callable.",
            },
            wrap: {
              run: 'return Object(1) != null;',
              status: 'refused',
              by: 'typescript',
              says: "Value of type 'typeof GodotObject' is not callable.",
            },
          },
        },
      },
      statics: {
        keys: {
          note: 'Use `d.keys()`, which keeps number keys in the order they were added in.',
          cases: {
            refused: {
              run: `${D} return Object.keys(d);`,
              status: 'refused',
              by: 'typescript',
              says: 'Expected 0 arguments, but got 1.',
            },
          },
        },
        values: {
          note: 'Use `d.values()`.',
          cases: {
            refused: {
              run: `${D} return Object.values(d);`,
              status: 'refused',
              by: 'typescript',
              says: 'Expected 0 arguments, but got 1.',
            },
          },
        },
        entries: {
          use: `${D} return Object.entries(d);`,
          note: 'Loop over `d.keys()`.',
        },
        assign: {
          note: 'Use `d.merge(other, true)`, or `d.merged(other, true)` for a copy of a typed dictionary.',
          cases: {
            refused: {
              run: `${D} return Object.assign(d, { a: 3 });`,
              status: 'refused',
              by: 'typescript',
              says: 'Expected 1 arguments, but got 2.',
            },
            copy: {
              run: `${D} return Object.assign({}, d);`,
              status: 'refused',
              by: 'typescript',
              says: 'Expected 1 arguments, but got 2.',
            },
            one_argument: {
              run: `${D} return Object.assign(d);`,
              status: 'refused',
              by: 'godot',
              says: 'Static function "assign()" not found in base "GDScriptNativeClass".',
            },
          },
        },
        fromEntries: {
          use: "Object.fromEntries([['a', 1]])",
          test262: ['Object.fromEntries'],
        },
        groupBy: {
          use: "Object.groupBy([1, 2], (x: int) => (x > 1 ? 'a' : 'b'))",
          test262: ['array-grouping'],
        },
        hasOwn: {
          use: `${D} return Object.hasOwn(d, 'a');`,
          note: "Use `d.has('a')`.",
          test262: ['Object.hasOwn'],
        },
        is: {
          use: 'Object.is(1, 1)',
          note: 'Use `is_same(a, b)`.',
          test262: ['Object.is'],
        },
        freeze: {
          use: `${D} return Object.freeze(d);`,
          note: 'Use `d.make_read_only()`.',
        },
        isFrozen: {
          use: `${D} return Object.isFrozen(d);`,
          note: 'Use `d.is_read_only()`.',
        },
        seal: `${D} return Object.seal(d);`,
        isSealed: `${D} return Object.isSealed(d);`,
        preventExtensions: `${D} return Object.preventExtensions(d);`,
        isExtensible: `${D} return Object.isExtensible(d);`,
        create: 'Object.create(null) != null',
        getPrototypeOf: 'Object.getPrototypeOf(this) != null',
        setPrototypeOf: 'Object.setPrototypeOf({}, null) != null',
        defineProperty: "Object.defineProperty({}, 'a', { value: 1 }) != null",
        defineProperties:
          'Object.defineProperties({}, { a: { value: 1 } }) != null',
        getOwnPropertyNames: {
          use: `${D} return Object.getOwnPropertyNames(d);`,
          note: 'Use `d.keys()`, or `get_property_list()` for an object.',
        },
        getOwnPropertyDescriptor: `${D} return Object.getOwnPropertyDescriptor(d, 'a') != null;`,
        getOwnPropertyDescriptors: `${D} return Object.getOwnPropertyDescriptors(d) != null;`,
        getOwnPropertySymbols: `${D} return Object.getOwnPropertySymbols(d);`,
      },
      members: {
        constructor: {
          use: 'this.constructor != null',
          note: 'Use `get_script()`.',
        },
        toString: {
          note: 'Use `str(x)`; Godot calls a method `_to_string()` for it.',
          cases: {
            refused: {
              run: 'return ({ a: 1 }).toString();',
              status: 'refused',
              by: 'typescript',
              says: "Property 'toString' does not exist on type '{ a: number; }'.",
            },
            any: {
              run: 'const n: any = this.n; return n.toString();',
              members: '  n: any = 5;',
              status: 'warned',
              says: "`toString` is JavaScript's name.",
            },
            own: {
              status: 'refused',
              by: 'converter',
              says: 'Godot never calls `toString()`',
              run: "return `${this}` == 'mine';",
              members: "  toString(): string { return 'mine'; }",
            },
          },
        } satisfies Entry,
        toLocaleString: '({ a: 1 }).toLocaleString()',
        valueOf: '({ a: 1 }).valueOf()',
        hasOwnProperty: {
          note: "Use `d.has('a')`.",
          cases: {
            refused: {
              run: "const d = { a: 1 }; return d.hasOwnProperty('a');",
              status: 'refused',
              by: 'typescript',
              says: "Property 'hasOwnProperty' does not exist on type '{ a: number; }'.",
            },
            any: {
              run: "const d: any = { a: 1 }; return d.hasOwnProperty('a');",
              status: 'warned',
              says: "is JavaScript's name. Write",
            },
          },
        } satisfies Entry,
        isPrototypeOf: 'this.isPrototypeOf(this)',
        propertyIsEnumerable:
          "const d = { a: 1 }; return d.propertyIsEnumerable('a');",
      },
    }),
    // Out of date, so TypeScript declares none of them.
    li_object_proto: {
      name: '`Object.prototype.__proto__`',
      test262: ['__proto__'],
      cases: {
        read: {
          run: 'return (this as any).__proto__ != null;',
          status: 'refused',
          by: 'converter',
          says: 'means nothing in Godot: an object inherits only from its class.',
        },
        write: {
          run: 'const o: any = { a: 1 }; o.__proto__ = { b: 2 }; return o.b;',
          status: 'refused',
          by: 'converter',
          says: 'means nothing in Godot: an object inherits only from its class.',
        },
        literal: {
          run: 'const o = { a: 1, __proto__: { b: 2 } }; return len(o.keys());',
          status: 'refused',
          by: 'converter',
          says: 'means nothing in Godot: an object inherits only from its class.',
        },
      },
    },
    li_object_define_getter: {
      name: '`__defineGetter__()`, `__lookupGetter__()` and the same for setters',
      note: 'They are out of date in JavaScript as well.',
      test262: ['__getter__', '__setter__'],
      cases: Object.fromEntries(
        [
          "o.__defineGetter__('b', () => 2); return 1;",
          "o.__defineSetter__('b', (x: int) => { print(x); }); return 1;",
          "return o.__lookupGetter__('a') == null;",
          "return o.__lookupSetter__('a') == null;",
        ].map((use) => {
          const name = /__(\w+?)__/.exec(use)![1]!;
          return [
            name.replace(/[A-Z]/, '_$&').toLowerCase(),
            refused(`const o = { a: 1 }; ${use}`, missing(`__${name}__`)).cases[
              'refused'
            ]!,
          ];
        }),
      ),
    },
  },
};
