import type { Area } from '../feature.ts';
import { featuresOf, type Entry } from '../library-names.ts';

const LOAD = '  async load(): Promise<int> { return 5; }';
const missing = (name: string) =>
  `Property '${name}' does not exist on type 'PromiseConstructor'`;
const make = (
  use: string,
  name: string,
  note?: string,
  test262?: string[],
): Entry => ({
  use,
  members: LOAD,
  async: true,
  says: missing(name),
  ...(note && { note }),
  ...(test262 && { test262 }),
});
const promiseOf = (name: string, use: string) => ({
  use,
  async: true as const,
  says: missing(name),
  test262: ['await-dictionary'],
});
const chain = (
  use: string,
  name: string,
  note: string,
  test262?: string[],
): Entry => ({
  use,
  members: LOAD,
  async: true,
  by: 'converter',
  says: `Promise.${name} is not supported in GDScript.`,
  note,
  ...(test262 && { test262 }),
});

export const libraryPromise: Area = {
  title: 'Promise',
  section: 'library',
  features: featuresOf('Promise', {
    constructors: {
      Promise: {
        use: 'return await new Promise((resolve: (x: int) => void) => { resolve(5); });',
        async: true,
        status: 'refused',
        by: 'typescript',
        says: 'This expression is not constructable.',
        note: 'Use a signal: emit it where you would call `resolve`, and `await` it.',
        test262: ['Promise'],
      },
    },
    statics: {
      all: {
        note: '`await` one after the other, or count finished calls with a signal.',
        cases: {
          refused: {
            run: 'return await Promise.all([1, 2]);',
            async: true,
            status: 'refused',
            by: 'typescript',
            says: "Property 'all' does not exist on type 'PromiseConstructor'.",
          },
          coroutines: {
            run: 'return await Promise.all([this.load(), this.load()]);',
            members: LOAD,
            async: true,
            status: 'refused',
            by: 'converter',
            says: 'Promise value used without `await`.',
          },
        },
      },
      allSettled: make(
        'return await Promise.allSettled([1]);',
        'allSettled',
        undefined,
        ['Promise.allSettled'],
      ),
      any: make('return await Promise.any([1]);', 'any', undefined, [
        'Promise.any',
      ]),
      race: make(
        'return await Promise.race([1]);',
        'race',
        'Let both emit the same signal, and `await` that.',
      ),
      resolve: make(
        'return await Promise.resolve(5);',
        'resolve',
        'Return the value from an `async` method.',
      ),
      reject: make(
        'return Promise.reject != null;',
        'reject',
        'Return an error value.',
      ),
      withResolvers: make(
        'return Promise.withResolvers<int>() != null;',
        'withResolvers',
        'Use a signal.',
        ['promise-with-resolvers'],
      ),
      allKeyed: {
        ...promiseOf('allKeyed', 'return await Promise.allKeyed({ a: 1 });'),
        js: false,
      },
      allSettledKeyed: {
        ...promiseOf(
          'allSettledKeyed',
          'return await Promise.allSettledKeyed({ a: 1 });',
        ),
        js: false,
      },
      try: make('return await Promise.try(() => 5);', 'try', undefined, [
        'promise-try',
      ]),
    },
    members: {
      then: chain(
        'return await this.load().then((x: int) => x + 1);',
        'then',
        'Use `await`.',
      ),
      catch: chain(
        'return await this.load().catch((_e: any) => 0);',
        'catch',
        'Return an error value and check it after `await`.',
      ),
      finally: chain(
        'return await this.load().finally(() => { print(1); });',
        'finally',
        'Write the clean-up after the `await`.',
        ['Promise.prototype.finally'],
      ),
    },
  }),
};
