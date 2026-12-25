/**
 * Hides errors of TypeScript that mean nothing in a tstogd script. Which ones
 * those are is for the language server to say: it knows the types and which
 * files are scripts. This only asks when there is something to ask about.
 */

export interface TsDiagnostic {
  code?: number | string;
  range: { start: { line: number; character: number } };
  message: string | { value: string };
}

export interface TsDiagnosticReport {
  kind: string;
  items?: readonly TsDiagnostic[];
}

/** The answer of `tstogd/typescriptNoise`. */
export interface Noise {
  code: number;
  line: number;
  character: number;
}

/** `NOISE_CODES` of the package, which also gives the reasons. */
const NOISE_CODES = new Set<unknown>([2434, 2435, 2449, 2377, 17009]);
/** Noise only when about a member the typings give every object. */
const MEMBER_CODES = new Set<unknown>([2322, 2345]);

function mayBeNoise({ code, message }: TsDiagnostic): boolean {
  return (
    NOISE_CODES.has(code) ||
    (MEMBER_CODES.has(code) &&
      (typeof message === 'string' ? message : message.value).includes(
        '_NotGodotObject',
      ))
  );
}

const keyOf = (code: unknown, line: number, character: number): string =>
  `${String(code)}:${line}:${character}`;

/** `report` without the noise, or as it is when that can't be found out. */
export async function withoutNoise<R extends TsDiagnosticReport>(
  report: R,
  ask: () => Promise<readonly Noise[]>,
): Promise<R> {
  const { items } = report;
  if (!items?.some(mayBeNoise)) return report;
  const noise = new Set(
    (await ask()).map((n) => keyOf(n.code, n.line, n.character)),
  );
  const isNoise = (d: TsDiagnostic): boolean =>
    mayBeNoise(d) &&
    noise.has(keyOf(d.code, d.range.start.line, d.range.start.character));
  return { ...report, items: items.filter((d) => !isNoise(d)) };
}

/** Rejects when `promise` takes longer. */
export function within<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`No answer within ${ms} ms`)),
      ms,
    );
    promise.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}
