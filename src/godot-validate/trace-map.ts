/**
 * Finds the GDScript positions in a stack trace or device log and replaces
 * them with TypeScript ones. Knows nothing about log formats: every one of
 * them (Godot's console and debugger, `adb logcat`, the iOS console) writes a
 * position as `<path>.gd:<line>`, so the rest of the line stays untouched.
 */

/** One `<path>.gd:<line>[:<column>]`, as written in the log. */
export interface TracePosition {
  /** `res://…`, absolute, relative, or only the file name. */
  path: string;
  /** 1-based */
  line: number;
  /** 1-based, when the log has one. */
  column?: number;
}

/**
 * The end of a position. Searched for first and the path read backwards from
 * there: a pattern that starts with the path takes minutes on a long line.
 * `.gdc` is a compiled script of an exported game; it has the lines of its
 * `.gd`.
 */
const POSITION_END = /\.gdc?:(\d+)(?::(\d+))?/g;

/** No path goes on past one of these. */
const NEVER_IN_PATH = /[\n:"'()<>|*?]/;

/** Where the path that ends at `end` begins, not before `from`. */
function pathStart(text: string, from: number, end: number): number {
  let start = end;
  while (start > from && !NEVER_IN_PATH.test(text[start - 1])) start--;
  // `res://…` and `C:\…` may contain spaces, since their start is known.
  const isRooted = /[\\/]/.test(text[start]);
  if (start > from && text[start - 1] === ':' && isRooted) {
    if (
      start - 4 >= from &&
      text.startsWith('res://', start - 4) &&
      start + 2 < end
    ) {
      return start - 4;
    }
    const isDrive =
      start - 2 >= from &&
      /[A-Za-z]/.test(text[start - 2]) &&
      !/\w/.test(text[start - 3] ?? ' ');
    if (isDrive && start + 1 < end) return start - 2;
  }
  // Any other one is only told from the text before it by a space.
  let word = end;
  while (word > start && !/[\s[\]=,]/.test(text[word - 1])) word--;
  return word;
}

/**
 * `text` with each position replaced by what `map` returns for it, or left
 * alone when that is `undefined`.
 */
export function mapTrace(
  text: string,
  map: (position: TracePosition) => string | undefined,
): string {
  const parts: string[] = [];
  let done = 0;
  for (const match of text.matchAll(POSITION_END)) {
    const end = match.index;
    const start = pathStart(text, done, end);
    if (start === end) continue;
    const mapped = map({
      path: `${text.slice(start, end)}.gd`,
      line: Number(match[1]),
      ...(match[2] === undefined ? {} : { column: Number(match[2]) }),
    });
    if (mapped === undefined) continue;
    parts.push(text.slice(done, start), mapped);
    done = end + match[0].length;
  }
  return parts.join('') + text.slice(done);
}
