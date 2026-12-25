import type * as ts from '../src/typescript/index.ts';

/** All that `tsc` would report about a program. */
export function programDiagnostics(program: ts.Program): ts.Diagnostic[] {
  return [
    ...program.getProgramDiagnostics(),
    ...program.getSyntacticDiagnostics(),
    ...program.getGlobalDiagnostics(),
    ...program.getSemanticDiagnostics(),
  ];
}
