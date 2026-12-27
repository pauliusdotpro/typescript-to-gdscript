import type { CaseSource, Reporter } from '../runtime/case.ts';

/**
 * What tstogd does with a piece of TypeScript:
 *
 * - `works`: Godot gives the result of JavaScript.
 * - `refused`: an error before the game runs.
 * - `fails`: an error only while the game runs.
 * - `warned`: another result than JavaScript's, and a warning says so.
 * - `differs`: another result than JavaScript's, which only the docs tell about.
 * - `wrong`: another result, and nothing tells the user. Always a bug.
 */
export type Status =
  'works' | 'refused' | 'warned' | 'fails' | 'differs' | 'wrong';

/** One small program. Without a `status` it has to work. */
export interface FeatureCase extends Omit<CaseSource, 'reported' | 'doc'> {
  status?: Status;
  /** `refused`: who reports it. */
  by?: Exclude<Reporter, 'godot at runtime'>;
  /**
   * `refused`, `warned` and `fails`: a part of the message. Else a case with a typing
   * error would pass as a feature that is not supported.
   */
  says?: string;
  /** A part of a warning that is about something else than the difference. */
  unrelated?: string;
  /** `warned`, `differs` and `wrong`: what Godot gives today. */
  gives?: unknown;
  /** `differs`: the page and heading of the docs that tell about it. */
  doc?: string;
  /** `wrong` and `fails`: what goes wrong, in a few words for the report. */
  why?: string;
}

export interface Feature {
  /** As a developer would look for it. Markdown. */
  name: string;
  /** What to write instead, or what to know. Markdown, one short sentence. */
  note?: string;
  /** The entries of test262's `features.txt` that this covers. */
  test262?: readonly string[];
  /**
   * The ordinary use and the hard ones: side effects, nesting, every place the
   * syntax may stand in.
   */
  cases: Record<string, FeatureCase>;
}

export interface Area {
  title: string;
  section: Section;
  features: Record<string, Feature>;
}

/** The report counts each of these apart. */
export const SECTIONS = {
  syntax: 'JavaScript syntax',
  types: 'TypeScript syntax and types',
  checks: 'Mistakes that have to be reported',
  library: 'JavaScript standard library',
  godot: 'Godot',
} as const;
export type Section = keyof typeof SECTIONS;

/** How well a feature is supported, over all its cases. */
export type Support = 'yes' | 'partly' | 'no';

export function supportOf(
  statuses: readonly Status[],
  section: Section,
): Support {
  if (section === 'checks') {
    const reported = statuses.filter(
      (s) => s === 'refused' || s === 'warned',
    ).length;
    return reported === statuses.length ? 'yes' : reported ? 'partly' : 'no';
  }
  if (statuses.every((s) => s === 'works')) return 'yes';
  // The first case is the ordinary use. A result that differs is no error, so
  // the feature can be used with care.
  return ['works', 'warned', 'differs'].includes(statuses[0]!)
    ? 'partly'
    : 'no';
}
