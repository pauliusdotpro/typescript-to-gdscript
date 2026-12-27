import type { Area } from '../feature.ts';
import { featuresOf, type Entry } from '../library-names.ts';

const missing = (name: string) => `Cannot find name '${name}'`;
const temporal = (use: string, note?: string): Entry => ({
  use,
  js: false,
  test262: ['Temporal'],
  ...(note && { note }),
});
const FREE = '{ [Symbol.dispose]: () => { print(1); } }';
const stack = (use: string): Entry => ({
  use: `const stack = new DisposableStack(); ${use}`,
  js: false,
});
const asyncStack = (use: string): Entry => ({
  use: `const stack = new AsyncDisposableStack(); ${use}`,
  js: false,
  async: true,
});

export const libraryNext: Area = {
  title: 'Temporal and disposable resources',
  section: 'library',
  features: {
    ...featuresOf('Temporal', {
      says: missing('Temporal'),
      constructors: {
        Now: temporal(
          "Temporal.Now.plainDateISO('UTC').year",
          'Use `Time.get_datetime_dict_from_system()` or `Time.get_unix_time_from_system()`.',
        ),
        Instant: temporal(
          "Temporal.Instant.from('2024-02-29T12:00Z').epochMilliseconds",
          'Keep a Unix time in seconds: `Time.get_unix_time_from_system()`.',
        ),
        PlainDate: temporal(
          "Temporal.PlainDate.from('2024-02-29').add({ days: 1 }).day",
          'Use `Time.get_date_dict_from_unix_time(seconds)`, and add 86400 for a day.',
        ),
        PlainTime: temporal(
          "Temporal.PlainTime.from('12:30').minute",
          'Use `Time.get_time_dict_from_unix_time(seconds)`.',
        ),
        PlainDateTime: temporal(
          "Temporal.PlainDateTime.from('2024-02-29T12:30').hour",
          'Use `Time.get_datetime_dict_from_datetime_string(text, true)`.',
        ),
        ZonedDateTime: temporal(
          "Temporal.ZonedDateTime.from('2024-02-29T12:00[Europe/Berlin]').offset",
          'Godot knows only the time zone of the system: `Time.get_time_zone_from_system()`.',
        ),
        Duration: temporal(
          'Temporal.Duration.from({ hours: 1 }).minutes',
          'Count seconds.',
        ),
        PlainYearMonth: temporal(
          "Temporal.PlainYearMonth.from('2024-02').daysInMonth",
        ),
        PlainMonthDay: temporal("Temporal.PlainMonthDay.from('02-29').day"),
      },
    }),
    ...featuresOf('DisposableStack', {
      says: missing('DisposableStack'),
      constructors: {
        DisposableStack: {
          use: 'new DisposableStack().disposed',
          note: 'Free the objects by hand at the end of the function.',
          js: false,
          test262: ['explicit-resource-management'],
        },
      },
      rows: {
        li_disposable_stack_members: {
          name: '`use()`, `defer()`, `move()` and the other members of a `DisposableStack`',
          of: /./,
        },
      },
      members: {
        use: stack(`stack.use(${FREE}); return stack.disposed;`),
        adopt: stack(
          'stack.adopt(5, (x: int) => { print(x); }); return stack.disposed;',
        ),
        defer: stack(
          'stack.defer(() => { print(1); }); return stack.disposed;',
        ),
        move: stack('return stack.move().disposed;'),
        dispose: stack('stack.dispose(); return stack.disposed;'),
        disposed: stack('return stack.disposed;'),
        'Symbol.dispose': stack(
          'stack[Symbol.dispose](); return stack.disposed;',
        ),
      },
    }),
    ...featuresOf('AsyncDisposableStack', {
      says: missing('AsyncDisposableStack'),
      constructors: {
        AsyncDisposableStack: {
          use: 'new AsyncDisposableStack().disposed',
          js: false,
          test262: ['explicit-resource-management'],
        },
      },
      rows: {
        li_async_disposable_stack_members: {
          name: '`use()`, `defer()`, `move()` and the other members of an `AsyncDisposableStack`',
          of: /./,
        },
      },
      members: {
        use: asyncStack(`stack.use(${FREE}); return stack.disposed;`),
        adopt: asyncStack(
          'stack.adopt(5, (x: int) => { print(x); }); return stack.disposed;',
        ),
        defer: asyncStack(
          'stack.defer(() => { print(1); }); return stack.disposed;',
        ),
        move: asyncStack('return stack.move().disposed;'),
        disposeAsync: asyncStack(
          'await stack.disposeAsync(); return stack.disposed;',
        ),
        disposed: asyncStack('return stack.disposed;'),
        'Symbol.asyncDispose': asyncStack(
          'await stack[Symbol.asyncDispose](); return stack.disposed;',
        ),
      },
    }),
    ...featuresOf('SuppressedError', {
      says: missing('SuppressedError'),
      constructors: {
        SuppressedError: {
          use: "new SuppressedError(1, 2, 'no').message",
          js: false,
        },
      },
      rows: {
        li_suppressed_error_members: {
          name: '`error` and `suppressed` of a `SuppressedError`',
          of: /./,
        },
      },
      members: {
        error: { use: 'new SuppressedError(1, 2).error', js: false },
        suppressed: { use: 'new SuppressedError(1, 2).suppressed', js: false },
      },
    }),
  },
};
