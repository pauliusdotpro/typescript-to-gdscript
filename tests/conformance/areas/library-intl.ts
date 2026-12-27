import type { Area } from '../feature.ts';
import { featuresOf } from '../library-names.ts';

export const libraryIntl: Area = {
  title: 'Intl',
  section: 'library',
  features: featuresOf('Intl', {
    says: "Cannot find name 'Intl'",
    constructors: {
      Collator: {
        use: "new Intl.Collator('en').compare('a', 'b')",
        note: 'Use `naturalnocasecmp_to()`.',
      },
      DateTimeFormat: {
        use: "new Intl.DateTimeFormat('en', { timeZone: 'UTC' }).format(0)",
        test262: [
          'Intl.DateTimeFormat-datetimestyle',
          'Intl.DateTimeFormat-dayPeriod',
          'Intl.DateTimeFormat-extend-timezonename',
          'Intl.DateTimeFormat-formatRange',
          'Intl.DateTimeFormat-fractionalSecondDigits',
          'canonical-tz',
        ],
      },
      DisplayNames: {
        use: "new Intl.DisplayNames('en', { type: 'region' }).of('US')",
        test262: ['Intl.DisplayNames', 'Intl.DisplayNames-v2'],
      },
      DurationFormat: {
        use: "new Intl.DurationFormat('en').format({ hours: 1 })",
        test262: ['Intl.DurationFormat'],
        js: false,
      },
      ListFormat: {
        use: "new Intl.ListFormat('en').format(['a', 'b'])",
        test262: ['Intl.ListFormat'],
      },
      Locale: {
        use: "new Intl.Locale('en-US').language",
        note: 'Use `TranslationServer.get_locale()`.',
        test262: ['Intl.Locale', 'Intl.Locale-info'],
      },
      NumberFormat: {
        use: "new Intl.NumberFormat('en').format(1234.5)",
        test262: [
          'Intl.NumberFormat-unified',
          'Intl.NumberFormat-v3',
          'intl-normative-optional',
        ],
      },
      PluralRules: {
        use: "new Intl.PluralRules('en').select(1)",
        note: 'Use `tr_n()`.',
      },
      RelativeTimeFormat: {
        use: "new Intl.RelativeTimeFormat('en').format(1, 'day')",
        test262: ['Intl.RelativeTimeFormat'],
      },
      Segmenter: {
        use: "new Intl.Segmenter('en').segment('ab') != null",
        test262: ['Intl.Segmenter'],
      },
    },
    statics: {
      getCanonicalLocales: { use: "Intl.getCanonicalLocales('en-us')" },
      supportedValuesOf: {
        use: "Intl.supportedValuesOf('calendar').length > 0",
        test262: ['Intl-enumeration'],
      },
    },
  }),
};
