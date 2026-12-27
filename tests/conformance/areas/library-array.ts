import type { Area, FeatureCase } from '../feature.ts';
import { featuresOf, type Entry } from '../library-names.ts';
import { SHARED_ARRAY_METHODS } from './library-array-shared.ts';

const LIST = 'const a: int[] = [1, 2, 3];';
const NO_LENGTH = 'Arrays and texts have no number `length` in Godot';

/** Refused on an array, but an `any` value lets it through to the game. */
function onlyOnAny(
  name: string,
  use: string,
  note: string,
  more: Record<string, FeatureCase> = {},
): Entry {
  return {
    note,
    cases: {
      refused: {
        run: `${LIST} ${use}`,
        status: 'refused',
        by: 'typescript',
        says: `Property '${name}' does not exist on type`,
      },
      any: {
        run: `const a: any = [1, 2, 3]; ${use}`,
        status: 'warned',
        says:
          name === 'length' ? NO_LENGTH : `\`${name}\` is JavaScript's name.`,
      },
      ...more,
    },
  };
}

export const libraryArray: Area = {
  title: 'Array',
  section: 'library',
  features: featuresOf('Array', {
    constructors: {
      Array: {
        note: 'Write `[]` or `[1, 2]`, and use `resize(n)` for a length; `Array<int>()` works without `new`.',
        cases: {
          new_length: {
            run: 'return len(new Array<int>(3));',
            status: 'refused',
            by: 'typescript',
            says: "'new' expression, whose target lacks a construct signature, implicitly has an 'any' type.",
          },
          new_empty: {
            run: 'const a = new Array<int>(); a.append(1); return a;',
            status: 'refused',
            by: 'typescript',
            says: "'new' expression, whose target lacks a construct signature, implicitly has an 'any' type.",
          },
          length: {
            run: 'return len(Array(3));',
            status: 'refused',
            by: 'typescript',
            says: 'No overload matches this call.',
          },
          empty: { run: 'const a = Array<int>(); a.append(1); return a;' },
          copy: {
            run: 'const a: int[] = [1]; const b = Array(a); b.append(2); return b;',
            js: false,
            expect: [1, 2],
          },
          elements: {
            run: 'return Array(1, 2);',
            status: 'refused',
            by: 'typescript',
            says: 'No overload expects 2 arguments, but overloads do exist that expect either 1 or 4 arguments.',
          },
        },
      },
    },
    statics: {
      isArray: {
        use: 'const a: unknown = [1]; return Array.isArray(a);',
        note: 'Use `x instanceof Array`.',
      },
      from: {
        use: "Array.from('abc')",
        note: 'Use `duplicate()` to copy an array, and `range(n)` for numbers.',
      },
      of: 'Array.of(1, 2)',
      fromAsync: {
        use: 'await Array.fromAsync([1, 2])',
        async: true,
        test262: ['Array.fromAsync'],
        js: false,
      },
    },
    members: {
      ...SHARED_ARRAY_METHODS,
      length: onlyOnAny('length', 'return a.length;', 'Use `size()`.', {
        assign: {
          run: `${LIST} a.length = 0; return a;`,
          status: 'refused',
          by: 'typescript',
          says: "Property 'length' does not exist on type 'int[]'.",
        },
        condition: {
          run: `${LIST} return a.length ? 1 : 2;`,
          status: 'refused',
          by: 'typescript',
          says: "Property 'length' does not exist on type 'int[]'.",
        },
        any_assign: {
          run: 'const a: any = [1, 2]; a.length = 0; return a;',
          status: 'warned',
          says: NO_LENGTH,
        },
        any_loop: {
          run: 'const a: any = [1, 2]; let n: int = 0; for (let i: int = 0; i < a.length; i++) n += i; return n;',
          status: 'warned',
          says: NO_LENGTH,
        },
      }),
      push: onlyOnAny('push', 'a.push(4); return a;', 'Use `append()`.'),
      pop: onlyOnAny('pop', 'return a.pop();', 'Use `pop_back()`.'),
      shift: onlyOnAny('shift', 'return a.shift();', 'Use `pop_front()`.'),
      unshift: {
        use: `${LIST} a.unshift(0); return a;`,
        note: 'Use `push_front()`.',
      },
      splice: {
        use: `${LIST} a.splice(1, 1); return a;`,
        note: 'Use `remove_at()` and `insert()`.',
      },
      concat: {
        use: `${LIST} return a.concat([4]);`,
        note: 'Use `gd.ops.add(a, b)`, or `append_array()` to change `a`.',
      },
      join: onlyOnAny(
        'join',
        "return a.join('-');",
        "Use `'-'.join(parts)`, for an array of strings.",
      ),
      includes: {
        note: 'Use `has()`, which compares arrays and dictionaries by content, and which finds no `2` among floats without a type.',
        test262: ['Array.prototype.includes'],
        cases: {
          refused: {
            run: `${LIST} return a.includes(2);`,
            status: 'refused',
            by: 'typescript',
            says: "Property 'includes' does not exist on type 'int[]'.",
          },
          any: {
            run: 'const a: any = [1, 2, 3]; return a.includes(2);',
            status: 'warned',
            says: "is JavaScript's name. Write",
          },
        },
      },
      indexOf: onlyOnAny('indexOf', 'return a.indexOf(2);', 'Use `find()`.'),
      lastIndexOf: {
        use: `${LIST} return a.lastIndexOf(2);`,
        note: 'Use `rfind()`.',
      },
      every: {
        use: `${LIST} return a.every((x: int) => x > 0);`,
        note: 'Use `all()`.',
      },
      some: {
        use: `${LIST} return a.some((x: int) => x > 2);`,
        note: 'Use `any()`.',
      },
      forEach: onlyOnAny(
        'forEach',
        'let n: int = 0; a.forEach((x: int) => { print(x); }); return n;',
        'Use `for (const x of a)`.',
      ),
      reduceRight: `${LIST} return a.reduceRight((sum: int, x: int) => sum - x);`,
      findIndex: {
        use: `${LIST} return a.findIndex((x: int) => x > 1);`,
        note: 'Use `find_custom()`.',
      },
      findLast: {
        use: `${LIST} return a.findLast((x: int) => x < 3);`,
        test262: ['array-find-from-last'],
      },
      findLastIndex: {
        use: `${LIST} return a.findLastIndex((x: int) => x < 3);`,
        note: 'Use `rfind_custom()`.',
        test262: ['array-find-from-last'],
      },
      at: {
        use: `${LIST} return a.at(-1);`,
        note: 'Use `a[-1]` or `back()` for the last element.',
        test262: ['Array.prototype.at'],
      },
      with: {
        use: `${LIST} return a.with(0, 9);`,
        note: 'Change a `duplicate()` of the array.',
        test262: ['change-array-by-copy'],
      },
      toReversed: {
        use: `${LIST} return a.toReversed();`,
        note: 'Use `duplicate()`, then `reverse()`.',
        test262: ['change-array-by-copy'],
      },
      toSorted: {
        use: `${LIST} return a.toSorted();`,
        note: 'Use `duplicate()`, then `sort()`.',
        test262: ['change-array-by-copy'],
      },
      toSpliced: {
        use: `${LIST} return a.toSpliced(0, 1);`,
        test262: ['change-array-by-copy'],
      },
      flat: {
        use: 'const a: int[][] = [[1], [2]]; return a.flat();',
        note: 'Use `append_array()` in a loop.',
        test262: ['Array.prototype.flat'],
      },
      flatMap: {
        use: `${LIST} return a.flatMap((x: int) => [x, x]);`,
        test262: ['Array.prototype.flatMap'],
      },
      copyWithin: `${LIST} a.copyWithin(0, 1); return a;`,
      entries: {
        use: `${LIST} a.entries(); return a;`,
        note: 'Loop over `range(a.size())`.',
      },
      keys: {
        note: 'Use `range(a.size())`.',
        cases: {
          typed: {
            run: `${LIST} a.keys(); return a;`,
            status: 'refused',
            by: 'converter',
            says: 'TypeScript accepts it because every object has the methods of a',
          },
          untyped: {
            run: 'const a: unknown = [1]; const keys = (a as unknown[]).keys(); return a;',
            status: 'refused',
            by: 'converter',
            says: 'TypeScript accepts it because every object has the methods of a',
          },
        },
      },
      values: {
        note: 'Loop over the array itself.',
        test262: ['Array.prototype.values'],
        cases: {
          typed: {
            run: `${LIST} a.values(); return a;`,
            status: 'refused',
            by: 'converter',
            says: 'TypeScript accepts it because every object has the methods of a',
          },
          untyped: {
            run: 'const a: unknown = [1]; const values = (a as unknown[]).values(); return a;',
            status: 'refused',
            by: 'converter',
            says: 'TypeScript accepts it because every object has the methods of a',
          },
        },
      },
      'Symbol.iterator': {
        use: `${LIST} const it = a[Symbol.iterator](); return it.next().value;`,
        status: 'refused',
        by: 'godot',
        says: 'Identifier "Symbol" not declared in the current scope.',
      },
      'Symbol.unscopables': `${LIST} a[Symbol.unscopables]; return a;`,
      toString: {
        use: `${LIST} return a.toString();`,
        note: 'Use `str(a)`, which writes `[1, 2, 3]`.',
      },
      toLocaleString: `${LIST} return a.toLocaleString();`,
    },
  }),
};
