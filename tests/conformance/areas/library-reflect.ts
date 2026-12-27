import type { Area } from '../feature.ts';
import { featuresOf } from '../library-names.ts';

const O = 'const o = { a: 1 };';

export const libraryReflect: Area = {
  title: 'Reflect and Proxy',
  section: 'library',
  features: {
    ...featuresOf('Reflect', {
      says: "Cannot find name 'Reflect'",
      statics: {
        apply: {
          use: 'Reflect.apply((x: int) => x, null, [1])',
          note: 'Use `callv()`.',
          test262: ['Reflect'],
        },
        construct: {
          use: 'Reflect.construct($C, []) != null',
          test262: ['Reflect.construct'],
        },
        defineProperty: `${O} return Reflect.defineProperty(o, 'b', { value: 1 });`,
        deleteProperty: {
          use: `${O} return Reflect.deleteProperty(o, 'a');`,
          note: "Use `d.erase('a')`.",
        },
        get: {
          use: `${O} return Reflect.get(o, 'a');`,
          note: "Use `x.get('a')`.",
        },
        getOwnPropertyDescriptor: `${O} return Reflect.getOwnPropertyDescriptor(o, 'a') != null;`,
        getPrototypeOf: `${O} return Reflect.getPrototypeOf(o) != null;`,
        has: {
          use: `${O} return Reflect.has(o, 'a');`,
          note: "Use `'a' in x`.",
        },
        isExtensible: `${O} return Reflect.isExtensible(o);`,
        ownKeys: {
          use: `${O} return Reflect.ownKeys(o);`,
          note: 'Use `d.keys()`, or `get_property_list()` for an object.',
        },
        preventExtensions: `${O} return Reflect.preventExtensions(o);`,
        set: {
          use: `${O} return Reflect.set(o, 'a', 2);`,
          note: "Use `x.set('a', 2)`.",
          test262: ['Reflect.set'],
        },
        setPrototypeOf: {
          use: `${O} return Reflect.setPrototypeOf(o, null);`,
          test262: ['Reflect.setPrototypeOf'],
        },
      },
    }),
    ...featuresOf('Proxy', {
      says: "Cannot find name 'Proxy'",
      constructors: {
        Proxy: {
          use: `${O} return new Proxy(o, {}).a;`,
          note: 'Write `_get()` and `_set()` in a class.',
          test262: ['Proxy', 'proxy-missing-checks'],
        },
      },
      statics: { revocable: `${O} return Proxy.revocable(o, {}).proxy.a;` },
    }),
  },
};
