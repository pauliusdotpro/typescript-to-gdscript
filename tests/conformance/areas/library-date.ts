import type { Area } from '../feature.ts';
import { featuresOf, type Entry } from '../library-names.ts';

const get = (name: string): Entry => `new Date(0).${name}()`;
const set = (name: string, ...values: number[]): Entry =>
  `new Date(0).${name}(${values.join(', ')})`;
const LOCAL = '(FullYear|Month|Date|Day|Hours|Minutes|Seconds|Milliseconds)$';
const UNIX = '`Time.get_unix_time_from_system()`';

export const libraryDate: Area = {
  title: 'Date',
  section: 'library',
  features: featuresOf('Date', {
    says: "Cannot find name 'Date'",
    rows: {
      li_date_getters: {
        name: '`getFullYear()`, `getMonth()` and the other parts of a `Date`',
        note: "Use `Time.get_datetime_dict_from_system()['year']`, `'month'` and so on; January is 1, not 0.",
        of: new RegExp(`^get${LOCAL}`),
      },
      li_date_getters_utc: {
        name: '`getUTCFullYear()` and the other parts in UTC',
        note: "Use `Time.get_datetime_dict_from_unix_time(seconds)['year']` and so on; January is 1, not 0.",
        of: new RegExp(`^getUTC${LOCAL}`),
      },
      li_date_setters: {
        name: '`setFullYear()` and the other local setters',
        note: 'Add seconds to a Unix time: 86400 for a day.',
        of: new RegExp(`^set${LOCAL}`),
      },
      li_date_setters_utc: {
        name: '`setUTCFullYear()` and the other setters in UTC',
        note: 'Add seconds to a Unix time: 86400 for a day.',
        of: new RegExp(`^setUTC${LOCAL}`),
      },
      li_date_text: {
        name: '`toString()`, `toDateString()`, `toTimeString()` and `toUTCString()` of a `Date`',
        note: 'Use `Time.get_datetime_string_from_system()`, which writes `2024-02-29T12:00:00`.',
        of: /^to(|Date|Time|UTC)String$/,
      },
      li_date_locale_text: {
        name: '`toLocaleString()`, `toLocaleDateString()` and `toLocaleTimeString()` of a `Date`',
        of: /^toLocale/,
      },
      li_date_number: {
        name: '`getTime()`, `setTime()` and `valueOf()` of a `Date`',
        note: `Use ${UNIX}, which counts seconds, not milliseconds.`,
        of: /^(getTime|setTime|valueOf|Symbol.toPrimitive)$/,
      },
    },
    constructors: {
      Date: {
        use: 'new Date(2024, 0, 31).getTime() > 0',
        note: 'Use Godot’s `Time`, for example `Time.get_datetime_dict_from_system()`.',
      },
    },
    statics: {
      now: {
        use: 'Date.now() > 0',
        note: `Use ${UNIX}, in seconds, or \`Time.get_ticks_msec()\` to measure.`,
      },
      parse: {
        use: "Date.parse('2024-02-29T12:00:00Z')",
        note: 'Use `Time.get_unix_time_from_datetime_string(text)`, which gives seconds and ignores a time zone in the text.',
      },
      UTC: {
        use: 'Date.UTC(2024, 0, 31)',
        note: 'Use `Time.get_unix_time_from_datetime_dict({ year: 2024, month: 1, day: 31 })`, in seconds; January is 1, not 0.',
      },
    },
    members: {
      getTime: get('getTime'),
      setTime: set('setTime', 1),
      valueOf: get('valueOf'),
      'Symbol.toPrimitive': "new Date(0)[Symbol.toPrimitive]('number')",
      getFullYear: get('getFullYear'),
      getMonth: get('getMonth'),
      getDate: get('getDate'),
      getDay: get('getDay'),
      getHours: get('getHours'),
      getMinutes: get('getMinutes'),
      getSeconds: get('getSeconds'),
      getMilliseconds: get('getMilliseconds'),
      getUTCFullYear: get('getUTCFullYear'),
      getUTCMonth: get('getUTCMonth'),
      getUTCDate: get('getUTCDate'),
      getUTCDay: get('getUTCDay'),
      getUTCHours: get('getUTCHours'),
      getUTCMinutes: get('getUTCMinutes'),
      getUTCSeconds: get('getUTCSeconds'),
      getUTCMilliseconds: get('getUTCMilliseconds'),
      setFullYear: set('setFullYear', 2024, 0, 31),
      setMonth: set('setMonth', 1, 2),
      setDate: set('setDate', 2),
      setHours: set('setHours', 1, 2, 3, 4),
      setMinutes: set('setMinutes', 1, 2, 3),
      setSeconds: set('setSeconds', 1, 2),
      setMilliseconds: set('setMilliseconds', 1),
      setUTCFullYear: set('setUTCFullYear', 2024, 0, 31),
      setUTCMonth: set('setUTCMonth', 1, 2),
      setUTCDate: set('setUTCDate', 2),
      setUTCHours: set('setUTCHours', 1, 2, 3, 4),
      setUTCMinutes: set('setUTCMinutes', 1, 2, 3),
      setUTCSeconds: set('setUTCSeconds', 1, 2),
      setUTCMilliseconds: set('setUTCMilliseconds', 1),
      getTimezoneOffset: {
        use: 'new Date(0).getTimezoneOffset()',
        note: "Use `-(Time.get_time_zone_from_system()['bias'] as int)`, which is about today only: summer time of another date is not in it.",
      },
      toISOString: {
        use: 'new Date(0).toISOString()',
        note: 'Use `Time.get_datetime_string_from_unix_time(seconds)`, without milliseconds and `Z`.',
      },
      toJSON: {
        use: 'new Date(0).toJSON()',
        note: 'Use `Time.get_datetime_string_from_unix_time(seconds)`, without milliseconds and `Z`.',
      },
      toString: get('toString'),
      toDateString: get('toDateString'),
      toTimeString: get('toTimeString'),
      toUTCString: get('toUTCString'),
      toLocaleString: get('toLocaleString'),
      toLocaleDateString: get('toLocaleDateString'),
      toLocaleTimeString: get('toLocaleTimeString'),
      toTemporalInstant: {
        use: 'new Date(0).toTemporalInstant() != null',
        js: false,
      },
    },
  }),
};
