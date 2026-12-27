import type { Area, Feature } from '../feature.ts';

const regExp = (name: string, use: string, test262?: string): Feature => ({
  name,
  ...(test262 && { test262: [test262] }),
  cases: {
    use: {
      status: 'refused',
      by: 'converter',
      says: 'Unsupported expression: RegularExpressionLiteral',
      run: `return ${use};`,
    },
  },
});

/** `RegEx` of Godot is PCRE2, which has most of these in a pattern of its own. */
export const libraryRegExpSyntax: Area = {
  title: 'Regular expression syntax',
  section: 'library',
  features: {
    li_re_classes: regExp(
      'Character classes `[a-z]`, `\\d`',
      "/^[a-f]\\d$/.test('b7')",
    ),
    li_re_quantifiers: regExp(
      'Quantifiers `*`, `+?`, `{2,3}`',
      "/^a{2,3}b+?$/.test('aab')",
    ),
    li_re_assertions: regExp(
      'Assertions `^`, `$`, `\\b`, `(?=a)`',
      "/\\bcat(?=s)/.test('two cats')",
    ),
    li_re_alternation: regExp(
      'Alternation `a|b`',
      "/^(?:cat|dog)$/.test('dog')",
    ),
    li_re_groups: regExp(
      'Groups `(a)` and back references `\\1`',
      "/(a)\\1/.test('baa')",
    ),
    li_re_named_groups: regExp(
      'Named groups `(?<name>a)`',
      "/(?<x>a)\\k<x>/.test('aa')",
      'regexp-named-groups',
    ),
    li_re_duplicate_named_groups: regExp(
      'The same group name in two alternatives',
      "/(?<x>a)|(?<x>b)/.test('b')",
      'regexp-duplicate-named-groups',
    ),
    li_re_lookbehind: regExp(
      'Lookbehind `(?<=a)`',
      "/(?<=a)b/.test('ab')",
      'regexp-lookbehind',
    ),
    li_re_modifiers: regExp(
      'Modifiers `(?i:a)`',
      "/(?i:a)b/.test('Ab')",
      'regexp-modifiers',
    ),
    li_re_property_escapes: regExp(
      'Unicode properties `\\p{L}`',
      "/^\\p{L}$/u.test('é')",
      'regexp-unicode-property-escapes',
    ),
  },
};
