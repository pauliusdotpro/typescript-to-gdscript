import type { Checks } from './check.ts';
import { COLLECTIONS } from './collections.ts';
import { DICTIONARIES } from './dictionaries.ts';
import { ENGINE } from './engine.ts';
import { NUMBERS } from './numbers.ts';
import { TEXT } from './text.ts';

/** By feature, whose note tells to write it. */
export const REPLACEMENTS: Checks = {
  ...COLLECTIONS,
  ...DICTIONARIES,
  ...TEXT,
  ...NUMBERS,
  ...ENGINE,
};
