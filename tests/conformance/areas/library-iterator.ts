import type { Area } from '../feature.ts';
import { featuresOf, type Entry, type Refused } from '../library-names.ts';

const onlyAType =
  "'Iterator' only refers to a type, but is being used as a value here.";
/** An iterator only comes from the library, so each case fails at its first call. */
const helper = (call: string, note?: string): Entry => ({
  use: `Iterator.from([1, 2, 3]).${call}`,
  test262: ['iterator-helpers'],
  ...(note && { note }),
});
const generator = (run: string, rest: Partial<Refused> = {}): Entry => ({
  use: `const it = this.count(); ${run}`,
  members: '  *count() { yield 1; yield 2; }',
  by: 'converter',
  says: 'yield',
  ...rest,
});
const asyncGenerator = (run: string): Entry => ({
  use: `const it = this.count(); ${run}`,
  members: '  async *count() { yield 1; yield 2; }',
  async: true,
  by: 'converter',
  says: 'yield',
});

export const libraryIterator: Area = {
  title: 'Iterators and generators',
  section: 'library',
  features: {
    ...featuresOf('Iterator', {
      says: onlyAType,
      constructors: {
        Iterator: {
          use: 'Iterator != null',
          name: '`Iterator()`',
          note: 'Loops take arrays, `range()` and dictionaries’ `keys()`.',
        },
      },
      statics: {
        from: {
          use: 'Iterator.from([1, 2]).next().value',
          test262: ['iterator-helpers'],
        },
        concat: {
          use: 'Iterator.concat([1], [2]).toArray()',
          test262: ['iterator-sequencing'],
          js: false,
        },
        zip: {
          use: 'Iterator.zip([[1, 2], [3, 4]]).toArray()',
          test262: ['joint-iteration'],
          js: false,
          note: 'Loop over `range(a.size())` and read both arrays.',
        },
        zipKeyed: {
          use: 'Iterator.zipKeyed({ a: [1], b: [2] }).toArray()',
          test262: ['joint-iteration'],
          js: false,
        },
      },
      members: {
        map: helper(
          'map((x: int) => x * 2).toArray()',
          'Use `map()` of an array.',
        ),
        filter: helper(
          'filter((x: int) => x > 1).toArray()',
          'Use `filter()` of an array.',
        ),
        take: helper('take(2).toArray()', 'Use `a.slice(0, n)` of an array.'),
        drop: helper('drop(1).toArray()', 'Use `a.slice(n)` of an array.'),
        flatMap: helper('flatMap((x: int) => [x, x]).toArray()'),
        reduce: helper(
          'reduce((sum: int, x: int) => sum + x)',
          'Use `reduce()` of an array.',
        ),
        toArray: helper('toArray()'),
        forEach: helper(
          'forEach((x: int) => { print(x); }) == null',
          'Use `for (const x of a)`.',
        ),
        some: helper('some((x: int) => x > 1)', 'Use `any()` of an array.'),
        every: helper('every((x: int) => x > 1)', 'Use `all()` of an array.'),
        find: helper(
          'find((x: int) => x > 1)',
          'Use `find_custom()` of an array, which gives the index.',
        ),
        chunks: {
          use: 'Iterator.from([1, 2, 3]).chunks(2).toArray()',
          test262: ['iterator-chunking'],
          js: false,
          note: 'Use `a.slice(i, i + n)` of an array.',
        },
        includes: {
          use: 'Iterator.from([1, 2]).includes(2)',
          test262: ['iterator-includes'],
          js: false,
          note: 'Use `has()` of an array.',
        },
        join: {
          use: "Iterator.from([1, 2]).join('-')",
          test262: ['Iterator.prototype.join'],
          js: false,
        },
        'Symbol.iterator': {
          use: 'Iterator.from([1])[Symbol.iterator]().next().value',
        },
      },
    }),
    ...featuresOf('Generator', {
      members: {
        next: generator('return it.next().value;', {
          note: 'Return an array, or keep the position in a field.',
        }),
        return: generator('return it.return().done;'),
        throw: generator('it.next(); return it.throw != null;'),
        'Symbol.iterator': generator('return it[Symbol.iterator]() === it;'),
      },
    }),
    ...featuresOf('AsyncGenerator', {
      members: {
        next: asyncGenerator('return (await it.next()).value;'),
        return: asyncGenerator('return (await it.return()).done;'),
        throw: asyncGenerator('await it.next(); return it.throw != null;'),
        'Symbol.asyncIterator': asyncGenerator(
          'return it[Symbol.asyncIterator]() === it;',
        ),
      },
    }),
  },
};
