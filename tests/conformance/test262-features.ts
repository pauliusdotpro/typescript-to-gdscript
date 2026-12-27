const NEWER = 'a proposal that TypeScript does not have';

/**
 * Entries of test262's list that no feature stands for, and why. The list
 * (`test262-features.txt`) is a copy of `features.txt` in tc39/test262, commit
 * 3bdf15a6e251c469fea90cc613486b84272785a7.
 */
export const NOT_IN_TEST262_SCOPE: Record<string, string> = {
  'cross-realm': 'about browsers with several windows',
  IsHTMLDDA: 'only for `document.all` in browsers',
  'host-gc-required': 'about the test runner',
  'Intl.Era-monthcode': NEWER,
  ShadowRealm: NEWER,
  'immutable-arraybuffer': NEWER,
  'regexp-buffer-boundaries': NEWER,
};
