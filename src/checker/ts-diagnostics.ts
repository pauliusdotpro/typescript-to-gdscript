import * as ts from '../typescript/index.ts';
import { normalize, resolve } from 'path';
import type { TransformDiagnostic } from '../converter/common/index.ts';
import { pathKey } from '../utils/path-key.ts';
import { isObjectMemberNoise } from './object-member-noise.ts';

/**
 * TS diagnostic codes that cannot correspond to a real mistake in this
 * dialect. Two kinds, and nothing else qualifies:
 *
 * 1. Codes the generated typings themselves provoke — TS2434 / TS2435
 *    ("namespace must precede the class") and TS2449 ("class used
 *    before its declaration"), from the namespace+class merge pattern.
 *
 * 2. Codes enforcing a JavaScript RUNTIME rule that GDScript does not
 *    have — TS2377 ("derived constructors must contain a super call")
 *    and TS17009 ("super must be called before accessing this"). Both
 *    exist because a JS object does not exist until the base
 *    constructor has run. Nothing here is ever run as JavaScript, and
 *    GDScript's `_init` has no such rule: `self` is live throughout,
 *    and the parent `_init` runs only if the script calls it. So
 *    `super()` is optional in a TS constructor here; one that is
 *    written goes out as written.
 *
 * Diagnostics a user opted into stay visible even when they fire on
 * every file — `noFallthroughCasesInSwitch` (TS7029) is incompatible
 * with this dialect, but silently overriding an explicit compiler
 * setting is worse than letting it say so. The codes above are not a
 * setting: they are unconditional, so leaving them in place would
 * force every constructor to carry a `super()` that means nothing.
 */
export const NOISE_CODES = new Set([2434, 2435, 2449, 2377, 17009]);

export function flattenDiagnosticMessage(
  diagnostic: Pick<ts.Diagnostic, 'text' | 'messageChain'>,
): string {
  return ts.diagnosticMessages(diagnostic).join(' ');
}

function tsSeverity(
  category: ts.DiagnosticCategory,
): TransformDiagnostic['severity'] {
  switch (category) {
    case ts.DiagnosticCategory.Error:
      return 'error';
    case ts.DiagnosticCategory.Warning:
      return 'warning';
    default:
      return 'info';
  }
}

/** Whether an error of TypeScript means nothing in this dialect. */
function isNoise(program: ts.Program, d: ts.Diagnostic): boolean {
  return NOISE_CODES.has(d.code) || isObjectMemberNoise(program, d);
}

/**
 * Collect TypeScript semantic + syntactic diagnostics from `program`,
 * limited to source files under `tsDir`, or to one of them. Filters out:
 * - `.d.ts` declaration files
 * - files outside `tsDir`
 * - noise codes 2434, 2435, 2449 (namespace+class merge pattern)
 */
export function collectTsDiagnostics(
  program: ts.Program,
  tsDir: string,
  only?: string,
): TransformDiagnostic[] {
  const result: TransformDiagnostic[] = [];
  for (const [file, diagnostics] of diagnosticsByFile(program, tsDir, only)) {
    for (const d of diagnostics) {
      if (isNoise(program, d)) continue;
      result.push({
        message: `TS${d.code}: ${flattenDiagnosticMessage(d)}`,
        severity: tsSeverity(d.category),
        file: normalize(resolve(file)),
        line: (d.startPosition?.line ?? -1) + 1,
        column: (d.startPosition?.character ?? -1) + 1,
      });
    }
  }
  return result;
}

/** Where an error is that `collectTsDiagnostics` leaves out, counted from 0. */
export interface TsNoise {
  code: number;
  line: number;
  character: number;
}

/** What `collectTsDiagnostics` leaves out of `file`, for an editor to hide. */
export function collectTsNoise(
  program: ts.Program,
  tsDir: string,
  file: string,
): TsNoise[] {
  return [...diagnosticsByFile(program, tsDir, file).values()]
    .flat()
    .filter((d) => d.startPosition && isNoise(program, d))
    .map(({ code, startPosition }) => ({ code, ...startPosition! }));
}

function diagnosticsByFile(
  program: ts.Program,
  tsDir: string,
  only?: string,
): Map<string, ts.Diagnostic[]> {
  const normalizedTsDir = normalize(resolve(tsDir));
  const files = program.getSourceFileNames().filter((name) => {
    const path = normalize(resolve(name));
    return (
      !path.endsWith('.d.ts') &&
      path.startsWith(normalizedTsDir) &&
      (only === undefined || pathKey(name) === pathKey(only))
    );
  });
  const byFile = new Map<string, ts.Diagnostic[]>(files.map((f) => [f, []]));
  if (files.length === 0) return byFile;
  for (const d of [
    ...program.getSyntacticDiagnostics(files),
    ...program.getSemanticDiagnostics(files),
  ]) {
    if (d.fileName) byFile.get(d.fileName)?.push(d);
  }
  return byFile;
}
