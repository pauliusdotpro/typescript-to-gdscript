import type { Area } from '../feature.ts';
import { featuresOf } from '../library-names.ts';

const M = "const m = new Map<string, int>([['a', 1]]);";
const S = 'const s = new Set<int>([1, 2]); const t = new Set<int>([2, 3]);';
const W = 'const key = {}; const w = new WeakMap<object, int>([[key, 1]]);';
const V = 'const key = {}; const w = new WeakSet<object>([key]);';
const missing = (name: string) => `Cannot find name '${name}'`;

export const libraryCollections: Area = {
  title: 'Map, Set and weak references',
  section: 'library',
  features: {
    ...featuresOf('Map', {
      says: missing('Map'),
      constructors: {
        Map: {
          use: 'new Map<string, int>().size',
          note: 'Use a `Dictionary<K, V>`, which also keeps the order of its keys.',
          test262: ['Map'],
        },
      },
      statics: {
        groupBy: {
          use: "Map.groupBy([1, 2, 3], (x: int) => (x > 1 ? 'big' : 'small')).size",
          test262: ['array-grouping'],
        },
      },
      members: {
        get: {
          use: `${M} return m.get('a');`,
          note: 'Use `d.get(key)`, which gives `null` for a missing key.',
        },
        set: {
          use: `${M} m.set('b', 2); return m.size;`,
          note: 'Use `d.set(key, value)`.',
        },
        has: { use: `${M} return m.has('a');`, note: 'Use `d.has(key)`.' },
        delete: {
          use: `${M} return m.delete('a');`,
          note: 'Use `d.erase(key)`.',
        },
        clear: {
          use: `${M} m.clear(); return m.size;`,
          note: 'Use `d.clear()`.',
        },
        size: { use: `${M} return m.size;`, note: 'Use `d.size()`.' },
        keys: {
          use: `${M} return m.keys().next().value;`,
          note: 'Use `d.keys()`, which gives an array.',
        },
        values: {
          use: `${M} return m.values().next().value;`,
          note: 'Use `d.values()`, which gives an array.',
        },
        entries: {
          use: `${M} return m.entries().next().value;`,
          note: 'Loop over `d.keys()`.',
        },
        forEach: {
          use: `${M} m.forEach((value: int, key: string) => { print(key, value); }); return 1;`,
          note: 'Loop over `d.keys()`.',
        },
        getOrInsert: {
          use: `${M} return m.getOrInsert('b', 2);`,
          note: 'Use `d.get_or_add(key, value)`.',
          test262: ['upsert'],
          js: false,
        },
        getOrInsertComputed: {
          use: `${M} return m.getOrInsertComputed('b', (key: string) => 2);`,
          test262: ['upsert'],
          js: false,
        },
        'Symbol.iterator': `${M} return m[Symbol.iterator]().next().value;`,
      },
    }),
    ...featuresOf('Set', {
      says: missing('Set'),
      constructors: {
        Set: {
          use: 'new Set<int>().size',
          note: 'Use a `Dictionary<T, bool>`, or `has()` of an array when it is short.',
          test262: ['Set'],
        },
      },
      members: {
        add: {
          use: `${S} s.add(3); return s.size;`,
          note: 'Use `d.set(x, true)` of a dictionary.',
        },
        has: {
          use: `${S} return s.has(1);`,
          note: 'Use `d.has(x)` of a dictionary.',
        },
        delete: {
          use: `${S} return s.delete(1);`,
          note: 'Use `d.erase(x)` of a dictionary.',
        },
        clear: `${S} s.clear(); return s.size;`,
        size: `${S} return s.size;`,
        keys: {
          use: `${S} return s.keys().next().value;`,
          note: 'Use `d.keys()` of a dictionary.',
        },
        values: {
          use: `${S} return s.values().next().value;`,
          note: 'Use `d.keys()` of a dictionary.',
        },
        entries: `${S} return s.entries().next().value;`,
        forEach: `${S} s.forEach((value: int) => { print(value); }); return 1;`,
        union: {
          use: `${S} return s.union(t).size;`,
          note: 'Use `merged()` of a dictionary.',
          test262: ['set-methods'],
        },
        intersection: {
          use: `${S} return s.intersection(t).size;`,
          test262: ['set-methods'],
        },
        difference: {
          use: `${S} return s.difference(t).size;`,
          test262: ['set-methods'],
        },
        symmetricDifference: {
          use: `${S} return s.symmetricDifference(t).size;`,
          test262: ['set-methods'],
        },
        isSubsetOf: {
          use: `${S} return s.isSubsetOf(t);`,
          test262: ['set-methods'],
        },
        isSupersetOf: {
          use: `${S} return s.isSupersetOf(t);`,
          note: 'Use `has_all(keys)` of a dictionary.',
          test262: ['set-methods'],
        },
        isDisjointFrom: {
          use: `${S} return s.isDisjointFrom(t);`,
          test262: ['set-methods'],
        },
        'Symbol.iterator': `${S} return s[Symbol.iterator]().next().value;`,
      },
    }),
    ...featuresOf('WeakMap', {
      says: missing('WeakMap'),
      constructors: {
        WeakMap: {
          use: 'new WeakMap<object, int>() != null',
          note: 'Use `set_meta()` to keep data with an object.',
          test262: ['WeakMap', 'symbols-as-weakmap-keys'],
        },
      },
      members: {
        get: `${W} return w.get(key);`,
        set: `${W} w.set(key, 2); return w.get(key);`,
        has: `${W} return w.has(key);`,
        delete: `${W} return w.delete(key);`,
        getOrInsert: {
          use: `${W} return w.getOrInsert(key, 2);`,
          test262: ['upsert'],
          js: false,
        },
        getOrInsertComputed: {
          use: `${W} return w.getOrInsertComputed(key, (k: object) => 2);`,
          test262: ['upsert'],
          js: false,
        },
      },
    }),
    ...featuresOf('WeakSet', {
      says: missing('WeakSet'),
      constructors: {
        WeakSet: { use: 'new WeakSet<object>() != null', test262: ['WeakSet'] },
      },
      members: {
        add: `${V} w.add(key); return w.has(key);`,
        has: `${V} return w.has(key);`,
        delete: `${V} return w.delete(key);`,
      },
    }),
    ...featuresOf('WeakRef', {
      constructors: {
        WeakRef: {
          note: 'Use `weakref(x)`; Godot counts references, so an object is gone right after its last use.',
          test262: ['WeakRef'],
          cases: {
            refused: {
              run: 'return new WeakRef(this) != null;',
              status: 'refused',
              by: 'typescript',
              says: 'Expected 0 arguments, but got 1.',
            },
          },
        },
      },
      members: {
        deref: {
          note: 'Use `get_ref()`, which gives `null` when the object is gone.',
          cases: {
            refused: {
              run: 'const ref = weakref(this); return ref.deref() == this;',
              js: false,
              status: 'refused',
              by: 'typescript',
              says: "Property 'deref' does not exist on type 'WeakRef<this>'.",
            },
          },
        },
      },
    }),
    ...featuresOf('FinalizationRegistry', {
      says: missing('FinalizationRegistry'),
      constructors: {
        FinalizationRegistry: {
          use: 'new FinalizationRegistry((value: int) => { print(value); }) != null',
          note: 'React to `NOTIFICATION_PREDELETE` in `_notification()`.',
          test262: ['FinalizationRegistry'],
        },
      },
      members: {
        register:
          'const r = new FinalizationRegistry((value: int) => { print(value); }); r.register(this, 1); return 1;',
        unregister:
          'const r = new FinalizationRegistry((value: int) => { print(value); }); r.register(this, 1, this); return r.unregister(this);',
      },
    }),
  },
};
