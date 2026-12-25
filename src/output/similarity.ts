/**
 * How alike a generated `.gd` and a `.ts` are, by the words they share. The
 * manifest keeps no old source, but the output on disk is as good: names,
 * numbers and the words of strings pass through a conversion.
 */

/** Words of the two languages, which say nothing about a script. */
const LANGUAGE_WORDS = new Set(
  (
    'and any as async await bool boolean break case class class_name const constructor continue default do elif else ' +
    'enum export extends false float for from func function if implements import in int interface is let match namespace ' +
    'new not null number of or override pass private protected public readonly return self signal static string String ' +
    'super switch this throw true type undefined var void while gd preload'
  ).split(' '),
);

function words(
  text: string,
  ignored: ReadonlySet<string | undefined>,
): Set<string> {
  const code = text.replace(
    /\b(?:import|from)\b[^\n;]*["'][^"'\n]*["'];?/g,
    '',
  );
  return new Set(
    (code.match(/[\p{L}_][\p{L}\p{N}_]*|\d+/gu) ?? []).filter(
      (word) => !LANGUAGE_WORDS.has(word) && !ignored.has(word),
    ),
  );
}

/**
 * From 0 (nothing in common) to 1. Two scripts next to empty are alike:
 * there is nothing in them that could be mixed up.
 */
export function similarity(
  gdCode: string,
  tsCode: string,
  classNames: Array<string | undefined>,
): number {
  const ignored = new Set(classNames);
  const a = words(gdCode, ignored);
  const b = words(tsCode, ignored);
  if (a.size <= 2 && b.size <= 2) return 1;
  const shared = [...a].filter((word) => b.has(word)).length;
  return (2 * shared) / (a.size + b.size);
}
