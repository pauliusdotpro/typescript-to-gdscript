import type { TransformDiagnostic } from '../converter/common/index.ts';

/** For a source TypeScript doesn't load, so nothing is known about its types. */
export function notInProgram(
  tsPath: string,
  tsConfigPath: string | undefined,
): TransformDiagnostic {
  return {
    message:
      `The file is not part of the TypeScript project${tsConfigPath ? ` (${tsConfigPath})` : ''}, so it was not converted. ` +
      'Add it to "include" there, or to "exclude" in tstogd.json if it is no script.',
    severity: 'error',
    file: tsPath,
    line: 1,
    column: 1,
  };
}
