import type { Area } from '../feature.ts';
import { featuresOf, type Entry } from '../library-names.ts';

const SHOW =
  '  show(a: any, b: any = null, c: any = null): any { return [a, b, c]; }';
const F = 'const f = (x: int) => x * 2;';
const noSymbol = 'Identifier "Symbol" not declared in the current scope.';

export const libraryFunction: Area = {
  title: 'Function and Symbol',
  section: 'library',
  features: {
    ...featuresOf('Function', {
      rows: {
        li_function_caller: {
          name: '`arguments` and `caller` of a function',
          of: /^(arguments|caller)$/,
        },
      },
      constructors: {
        Function: {
          use: "return new Function('a', 'return a') != null;",
          says: "'Function' only refers to a type",
          note: 'Use an arrow function.',
        },
      },
      members: {
        call: {
          note: 'Write `this.m(x)`; Godot’s `call()` takes the arguments only, without a value for `this`.',
          cases: {
            method: {
              run: 'return this.twice.call(this, 4);',
              members: '  twice(x: int): int { return x * 2; }',
              status: 'refused',
              by: 'typescript',
              says: 'Expected 1 arguments, but got 2.',
            },
            none: { run: 'const f = () => 5; return f.call();' },
            typed: {
              run: `${F} return f.call(null, 4);`,
              status: 'refused',
              by: 'typescript',
              says: 'Expected 1 arguments, but got 2.',
            },
            defaults: {
              run: "return this.show.call(null, 'x');",
              members: SHOW,
              status: 'warned',
              says: 'has no argument for',
              gives: [null, 'x', null],
            },
            untyped: {
              run: 'const f: Function = (x: int) => x * 2; return f.call(null, 4);',
              status: 'warned',
              says: 'has no argument for',
            },
            untyped_defaults: {
              run: "const f: Function = this.show; return f.call(null, 'x');",
              members: SHOW,
              status: 'warned',
              says: 'has no argument for',
              gives: [null, 'x', null],
            },
            borrowed: {
              run: 'const other = new $C(); other.n = 7; return this.get_n.call(other);',
              members: '  n: int = 1;\n  get_n(): int { return this.n; }',
              status: 'refused',
              by: 'typescript',
              says: 'Expected 0 arguments, but got 1.',
            },
            borrowed_untyped: {
              run: 'const other = new $C(); other.n = 7; const f: Function = this.get_n; return f.call(other);',
              members:
                '  n: int = 1;\n  get_n(_x: any = null): int { return this.n; }',
              status: 'warned',
              gives: 1,
              says: '`call` takes no value for `this` in Godot',
            },
            prototype: {
              run: 'return Array.prototype.slice.call([1, 2, 3], 1);',
              status: 'refused',
              by: 'typescript',
              says: "Argument of type 'number[]' is not assignable to parameter of type 'int'.",
            },
          },
        },
        apply: {
          use: `${F} return f.apply(null, [4]);`,
          note: 'Use `f.callv([4])`, without a value for `this`.',
        },
        bind: {
          note: 'Leave it out: a method keeps its `this`. Godot’s `bind(x)` adds arguments at the end, not at the start.',
          cases: {
            this_only: {
              run: 'const f = this.get_n.bind(this); return f();',
              members: '  n: int = 3;\n  get_n(): int { return this.n; }',
              status: 'refused',
              by: 'converter',
              says: 'This function takes at most 0 arguments but is called with 1.',
            },
            nothing: {
              run: 'const f = this.get_n.bind(); return f();',
              members: '  n: int = 3;\n  get_n(): int { return this.n; }',
              js: false,
              expect: 3,
            },
            this_typed: {
              run: 'const f = this.twice.bind(this); return f(4);',
              members: '  twice(x: int): int { return x * 2; }',
              status: 'refused',
              by: 'typescript',
              says: "Argument of type 'this' is not assignable to parameter of type 'int'.",
            },
            this_any: {
              run: 'return ([1, 2] as int[]).map(this.same.bind(this));',
              members: '  same(x: any): any { return x; }',
              status: 'refused',
              by: 'converter',
              says: 'This function takes at most 0 arguments but is called with 1.',
            },
            this_event: {
              run: 'this.hit.connect(this.on_hit.bind(this)); this.hit.emit(5); return this.seen;',
              members:
                '  hit = gd.signal<[by: any]>();\n  seen: any = null;\n  on_hit(by: any): void { this.seen = by; }',
              js: false,
              expect: 5,
              status: 'refused',
              by: 'converter',
              says: 'This function takes at most 0 arguments but is called with 1.',
            },
            this_optional: {
              run: "const f = this.show.bind('me'); return f('x');",
              members: SHOW,
              gives: ['x', 'me', null],
              status: 'differs',
              doc: 'javascript-names: Functions',
            },
            null_first: {
              run: 'const f = this.show.bind(null, 1); return f(2);',
              members: SHOW,
              status: 'warned',
              says: 'has no argument for',
              gives: [2, null, 1],
            },
            borrowed: {
              run: 'const other = new $C(); other.n = 7; const f = this.get_n.bind(other); return f();',
              members:
                '  n: int = 1;\n  get_n(_x: any = null): int { return this.n; }',
              status: 'warned',
              gives: 1,
              says: '`bind` takes no value for `this` in Godot',
            },
            new_function: {
              run: 'const f = () => 1; return is_same(f, f.bind());',
              js: false,
              expect: false,
            },
          },
        },
        length: {
          use: 'const f = (x: int) => x; return f.length;',
          note: 'Use `get_argument_count()`.',
        },
        name: { use: 'this.run.name', note: 'Use `get_method()`.' },
        toString: {
          use: "const f = (x: int) => x; return f.toString() != '';",
        } satisfies Entry,
        arguments: { use: '(() => 1).arguments == null', js: false },
        caller: {
          use: '(() => 1).caller == null',
          js: false,
          test262: ['caller'],
        },
        'Symbol.metadata':
          'const f = () => 1; return f[Symbol.metadata] == null;',
        'Symbol.hasInstance': {
          use: '$C[Symbol.hasInstance](this)',
          status: 'refused',
          by: 'typescript',
          says: "Element implicitly has an 'any' type because expression of type 'unique symbol' can't be",
          test262: ['Symbol.hasInstance'],
        },
      },
    }),
    ...featuresOf('Symbol', {
      constructors: {
        Symbol: {
          use: "Symbol('a') != null",
          name: '`Symbol()`',
          status: 'refused',
          by: 'typescript',
          says: 'This expression is not callable.',
          note: 'Use a constant with a string or number.',
          test262: ['Symbol'],
        },
      },
      rows: {
        li_symbol_text_protocol: {
          name: '`Symbol.match`, `matchAll`, `replace`, `search` and `split`',
          of: /^(match|matchAll|replace|search|split)$/,
        },
        li_symbol_dispose: {
          name: '`Symbol.dispose` and `Symbol.asyncDispose`',
          note: 'Nothing is freed at the end of a block; call `free()` or `queue_free()` yourself.',
          of: /ispose$/,
        },
      },
      statics: {
        dispose: {
          use: 'Symbol.dispose != null',
          test262: ['explicit-resource-management'],
        },
        asyncDispose: {
          use: 'Symbol.asyncDispose != null',
          test262: ['explicit-resource-management'],
        },
        metadata: { use: 'Symbol.metadata == null', js: false },
        for: "Symbol.for('a') != null",
        keyFor: 'Symbol.keyFor(Symbol.iterator) == null',
        iterator: {
          use: 'Symbol.iterator != null',
          by: 'godot',
          says: noSymbol,
          test262: ['Symbol.iterator'],
        },
        hasInstance: {
          use: 'Symbol.hasInstance != null',
          by: 'godot',
          says: noSymbol,
          test262: ['Symbol.hasInstance'],
        },
        toPrimitive: {
          use: 'Symbol.toPrimitive != null',
          by: 'godot',
          says: noSymbol,
          test262: ['Symbol.toPrimitive'],
        },
        asyncIterator: {
          use: 'Symbol.asyncIterator != null',
          test262: ['Symbol.asyncIterator'],
        },
        isConcatSpreadable: {
          use: 'Symbol.isConcatSpreadable != null',
          test262: ['Symbol.isConcatSpreadable'],
        },
        match: { use: 'Symbol.match != null', test262: ['Symbol.match'] },
        matchAll: {
          use: 'Symbol.matchAll != null',
          test262: ['Symbol.matchAll'],
        },
        replace: { use: 'Symbol.replace != null', test262: ['Symbol.replace'] },
        search: { use: 'Symbol.search != null', test262: ['Symbol.search'] },
        split: { use: 'Symbol.split != null', test262: ['Symbol.split'] },
        species: {
          use: 'Symbol.species != null',
          name: '`Symbol.species`, in `Array`, `Map`, `Promise` and others',
          test262: ['Symbol.species'],
        },
        toStringTag: {
          use: 'Symbol.toStringTag != null',
          name: '`Symbol.toStringTag`, in `Map`, `Promise`, `Math` and others',
          test262: ['Symbol.toStringTag'],
        },
        unscopables: {
          use: 'Symbol.unscopables != null',
          test262: ['Symbol.unscopables'],
        },
      },
      members: {
        toString: {
          use: 'Symbol.iterator.toString()',
          by: 'godot',
          says: noSymbol,
        } satisfies Entry,
        valueOf: {
          use: 'Symbol.iterator.valueOf() != null',
          by: 'godot',
          says: noSymbol,
        } satisfies Entry,
        description: {
          use: 'Symbol.iterator.description',
          by: 'godot',
          says: noSymbol,
          test262: ['Symbol.prototype.description'],
        },
        'Symbol.toPrimitive': {
          use: "Symbol.iterator[Symbol.toPrimitive]('string') != null",
          status: 'refused',
          by: 'typescript',
          says: "Element implicitly has an 'any' type because expression of type 'unique symbol' can't be",
        },
      },
    }),
  },
};
