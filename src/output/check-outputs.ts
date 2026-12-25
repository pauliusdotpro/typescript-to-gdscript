import {
  collectProjectDiagnostics,
  type CheckOptions,
  type CheckResult,
} from '../checker/index.ts';
import type { TransformDiagnostic } from '../converter/common/index.ts';
import { convertTsToGd } from '../converter/ts-to-gd/index.ts';
import { TypeScriptStopped } from '../typescript/index.ts';
import { internalError } from './emit-file.ts';

/**
 * The project check over the files whose `.gd` is current. `blocked` holds
 * the diagnostics of the others: their `.gd` is missing, old or not ours, so
 * checking it, or mapping its errors to the `.ts`, would report nonsense.
 *
 * The check converts what isn't cached (everything, with `noEmit`), so a file
 * that crashes the converter is found and left out here as well.
 */
export async function checkOutputs(
  options: CheckOptions,
  blocked: ReadonlyMap<string, TransformDiagnostic[]> = new Map(),
): Promise<CheckResult> {
  const known = [...blocked.values()].flat();
  const files = options.tsFiles.filter((file) => !blocked.has(file));

  let result: CheckResult;
  try {
    result = await collectProjectDiagnostics({ ...options, tsFiles: files });
  } catch (err) {
    if (err instanceof TypeScriptStopped) throw err;
    const crashed = new Map<string, TransformDiagnostic>();
    for (const filePath of files) {
      try {
        convertTsToGd({
          filePath,
          rootDir: options.tsDir,
          tsDir: options.tsDir,
          gdDir: options.gdDir,
          gdSubdir: options.gdSubdir,
          projectRoot: options.projectRoot,
          lib: options.lib,
          externalPackages: options.externalPackages,
          tsConfigPath: options.tsConfigPath,
          program: options.program,
        });
      } catch (cause) {
        if (cause instanceof TypeScriptStopped) throw cause;
        crashed.set(filePath, internalError(filePath, cause));
      }
    }
    if (crashed.size === 0) throw err;
    known.push(...crashed.values());
    result = await collectProjectDiagnostics({
      ...options,
      tsFiles: files.filter((file) => !crashed.has(file)),
    });
  }
  return {
    ...result,
    converterDiagnostics: [...known, ...result.converterDiagnostics],
  };
}
