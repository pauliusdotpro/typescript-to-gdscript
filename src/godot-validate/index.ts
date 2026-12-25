import { existsSync } from 'fs';
import { resolve, relative, normalize, isAbsolute } from 'path';
import type { TransformDiagnostic } from '../converter/common/index.ts';

import {
  parseGodotErrors,
  getAutoloadNames,
  isAutoloadFalsePositive,
  isDuplicateClassFalsePositive,
  isUnindexedOwnClassFalsePositive,
  collectDeclaredClassNames,
  collectDeclaredClassNamesUnder,
  isDependencyError,
  isOutsideProject,
  parseFailedScripts,
  resolveResPath,
  type GodotRawError,
} from './error-parser.ts';
import { remapError } from './source-map-remap.ts';
import { compileGdScripts } from './project-check.ts';
import { blamesIndex, readIndexState, updateIndex } from './class-index.ts';
import { describeFailure, runGodot, type GodotRun } from './run-godot.ts';

// Re-export everything that external consumers need
export {
  parseGodotErrors,
  getAutoloadNames,
  isAutoloadFalsePositive,
  isDuplicateClassFalsePositive,
  isUnindexedOwnClassFalsePositive,
  collectDeclaredClassNames,
  collectDeclaredClassNamesUnder,
  isOutsideProject,
} from './error-parser.ts';
export type { GodotRawError } from './error-parser.ts';
export { remapError, remapErrorSync } from './source-map-remap.ts';

export {
  createLimiter,
  godotLimiter,
  killRunningGodot,
  runGodot,
} from './run-godot.ts';
export type { GodotRun, Limiter } from './run-godot.ts';

// ─── Types ───────────────────────────────────────────────────

export interface GodotValidateOptions {
  /**
   * .gd files to validate. Pass a bare `string` to validate without
   * source-map remapping, or the object form to supply the `.gd.map`
   * JSON + original `.ts` path so diagnostics come back anchored at
   * the TypeScript positions.
   */
  gdFiles: Array<
    string | { path: string; sourceMapJson?: string; tsFilePath?: string }
  >;
  /** Godot project root (must contain project.godot) */
  projectRoot: string;
  /** Path to Godot executable */
  godotPath: string;
  /**
   * Optional abort signal. When aborted, the in-flight Godot process
   * is killed and the function returns immediately with whatever
   * diagnostics had been collected so far (typically none). The
   * remaining files in the batch, output parsing, and source-map
   * remapping are all skipped — useful for callers that supersede
   * their own requests (e.g. the language server, which starts
   * another one after an edit).
   */
  signal?: AbortSignal;
  /** See `IndexOptions.updateProject`. */
  updateProject?: boolean;
  /** See `IndexOptions.notice`. */
  notice?: (message: string) => void;
}

export interface GodotValidateResult {
  /** All diagnostics, remapped to TS positions where source maps exist */
  diagnostics: TransformDiagnostic[];
  /** Whether Godot executable was found and ran */
  godotAvailable: boolean;
}

// ─── Godot availability ─────────────────────────────────────

/**
 * Whether `godotPath` runs and is Godot. The headless args are mandatory: on
 * Windows, a bare `godot --version` pops the "couldn't detect mode" GUI dialog
 * because Godot briefly initializes its display server before reading
 * `--version`.
 */
export async function isGodotAvailable(
  godotPath: string,
  signal?: AbortSignal,
): Promise<boolean> {
  try {
    return (await probeGodot(godotPath, signal)) === undefined;
  } catch {
    return false;
  }
}

/** Why `godotPath` can't check anything, or `undefined` when it can. */
async function probeGodot(
  godotPath: string,
  signal?: AbortSignal,
): Promise<string | undefined> {
  const run = await runGodot(godotPath, ['--version'], {
    timeoutMs: 10000,
    signal,
  });
  const hint =
    'Set --godot-path, godotPath in tstogd.json, or GODOT_PATH env variable, ' +
    'or turn the Godot check off with disableGodotLint in tstogd.json.';
  if (run.notStarted)
    return `Godot executable not found at "${godotPath}" (it ${run.failure}). ${hint}`;
  // "4.8.stable.official.<hash>"
  const isGodot = /^\d+\.\d+(?:\.\d+)*\.[a-z]/m.test(run.stdout);
  if (run.failure || run.code !== 0 || !isGodot)
    return `"${godotPath}" does not work as a Godot executable. ${hint}\n${describeFailure('when asked for its version', run)}`;
  return undefined;
}

function failed(message: string, file = ''): TransformDiagnostic {
  return { message, severity: 'error', file, line: 0, column: 0 };
}

// ─── Class index ─────────────────────────────────────────────

interface IndexOptions {
  projectRoot: string;
  godotPath: string;
  signal?: AbortSignal;
  /**
   * When Godot's class list is behind the scripts, bring it up to date and
   * check again (default): `godot --import` in a project Godot never opened,
   * otherwise an update of the list alone. With `false` the project folder
   * stays as it is, and errors that only come from the list are dropped.
   */
  updateProject?: boolean;
  /** Told what is done to the project folder. Default: `console.error`. */
  notice?: (message: string) => void;
}

/**
 * Run `check`, and once more when its errors may come from an outdated class
 * list (`class-index.ts`). A clean check never looks at the list.
 */
async function withCurrentIndex<T extends { errors: GodotRawError[] }>(
  check: () => Promise<T>,
  options: IndexOptions,
): Promise<{ result: T; unindexed: Set<string>; problem?: string }> {
  const result = await check();
  if (result.errors.length === 0) return { result, unindexed: new Set() };
  const { projectRoot, notice = (m) => console.error(`[godot] ${m}`) } =
    options;
  const state = await readIndexState(projectRoot);
  if (!blamesIndex(result.errors, state, projectRoot))
    return { result, unindexed: new Set() };
  if (options.updateProject === false)
    return { result, unindexed: state.outdated };
  const problem = await updateIndex(state, { ...options, notice });
  return problem === undefined
    ? { result: await check(), unindexed: new Set() }
    : { result, unindexed: new Set(), problem };
}

// ─── Main Validation ─────────────────────────────────────────

/**
 * Validates GDScript files using the Godot CLI and remaps errors
 * back to TypeScript positions via source maps.
 */
export async function validateGdFiles(
  options: GodotValidateOptions,
): Promise<GodotValidateResult> {
  try {
    return await validateFiles(options);
  } catch (err) {
    // The caller superseded this request: no output parsing, no source-map
    // remapping, no further files.
    if (options.signal?.aborted)
      return { diagnostics: [], godotAvailable: true };
    throw err;
  }
}

async function validateFiles(
  options: GodotValidateOptions,
): Promise<GodotValidateResult> {
  const { signal, projectRoot, godotPath } = options;
  signal?.throwIfAborted();

  const unavailable = await probeGodot(godotPath, signal);
  if (unavailable !== undefined)
    return { diagnostics: [failed(unavailable)], godotAvailable: false };

  // Collect autoload names to filter false-positive errors (Godot bug #80319)
  const autoloadNames = getAutoloadNames(projectRoot);
  // `class_name`s declared by the very files being validated: they may live
  // outside the project (the language server's copy), where no index covers them.
  const declaredClassNames = collectDeclaredClassNames(
    options.gdFiles.map((f) => (typeof f === 'string' ? f : f.path)),
  );

  const allDiagnostics: TransformDiagnostic[] = [];

  for (const gdFileEntry of options.gdFiles) {
    signal?.throwIfAborted();
    const {
      path: gdFile,
      sourceMapJson,
      tsFilePath,
    } = typeof gdFileEntry === 'string'
      ? { path: gdFileEntry, sourceMapJson: undefined, tsFilePath: undefined }
      : gdFileEntry;
    const resolvedFile = resolve(gdFile);

    if (!existsSync(resolvedFile)) {
      allDiagnostics.push(
        failed(`GDScript file not found: ${resolvedFile}`, resolvedFile),
      );
      continue;
    }

    // Convert to res:// path for Godot CLI. A file on another Windows drive
    // has no relative path.
    const relToProject = relative(projectRoot, resolvedFile);
    const script = isAbsolute(relToProject)
      ? resolvedFile
      : `res://${relToProject.replace(/\\/g, '/')}`;

    const check = async (): Promise<FileCheck> => {
      const run = await runGodot(
        godotPath,
        ['--check-only', '--path', projectRoot, '--script', script],
        { timeoutMs: 30000, signal },
      );
      // Exit code 0 = no errors
      return {
        run,
        errors:
          run.code === 0
            ? []
            : parseGodotErrors(run.stderr + '\n' + run.stdout, projectRoot),
      };
    };
    const { result, unindexed, problem } = await withCurrentIndex(
      check,
      options,
    );
    const { run, errors } = result;
    const file = tsFilePath ?? resolvedFile;
    if (problem !== undefined) allDiagnostics.push(failed(problem, file));
    if (run.code === 0) continue;

    const known = new Set([...declaredClassNames, ...unindexed]);
    for (const rawError of errors) {
      if (
        isAutoloadFalsePositive(rawError, autoloadNames) ||
        isUnindexedOwnClassFalsePositive(rawError, known) ||
        isDuplicateClassFalsePositive(rawError, projectRoot)
      )
        continue;
      allDiagnostics.push(
        await remapError(rawError, sourceMapJson, tsFilePath),
      );
    }

    // Godot exits with 1 when it reports errors. Any other end, or no error
    // this parser understands, means the file was not checked.
    const isScratch = isOutsideProject(resolvedFile, projectRoot);
    if (
      run.failure !== undefined ||
      run.code !== 1 ||
      (errors.length === 0 &&
        !isKnownFalsePositive(run, [...autoloadNames, ...known], isScratch))
    )
      allDiagnostics.push(
        failed(describeFailure('while checking this script', run), file),
      );
  }

  return { diagnostics: allDiagnostics, godotAvailable: true };
}

interface FileCheck {
  run: GodotRun;
  errors: GodotRawError[];
}

/**
 * The false positives of the parsed errors, looked for in output without a
 * parsed error: an autoload Godot didn't load, a class it hasn't indexed, a
 * copy of a script that is also in the project.
 */
function isKnownFalsePositive(
  run: GodotRun,
  names: string[],
  isScratch: boolean,
): boolean {
  const output = run.stderr + '\n' + run.stdout;
  return (
    names.some(
      (name) =>
        output.includes('Identifier not found: ' + name) ||
        output.includes('Identifier "' + name + '" not declared'),
    ) ||
    (isScratch && /Class ".*" hides a global script class/.test(output))
  );
}

// ─── Whole-Project Validation ─────────────────────────────────

export interface GodotValidateProjectOptions {
  projectRoot: string;
  godotPath: string;
  /** Only report errors for .gd files whose resolved path starts with this dir. */
  gdDir: string;
  /**
   * Source map table for remapping .gd errors back to .ts positions.
   * Key: normalized absolute .gd file path.
   * Value: { sourceMapJson, tsFilePath } — both optional.
   */
  sourceMapTable: Map<string, { sourceMapJson?: string; tsFilePath?: string }>;
  signal?: AbortSignal;
  /** See `IndexOptions.updateProject`. */
  updateProject?: boolean;
  /** See `IndexOptions.notice`. */
  notice?: (message: string) => void;
}

/**
 * Validate every converted script in one Godot run — the `.gd` files in
 * `sourceMapTable` that exist under the project — and remap the errors
 * under `gdDir` to TypeScript positions. Godot compiles the scripts through a
 * checker script (`project-check.ts`) rather than starting the project.
 */
export async function validateGdProject(
  options: GodotValidateProjectOptions,
): Promise<GodotValidateResult> {
  try {
    return await validateProject(options);
  } catch (err) {
    // An abort means the caller moved on; anything else is a real failure.
    if (options.signal?.aborted)
      return { diagnostics: [], godotAvailable: true };
    throw err;
  }
}

async function validateProject(
  options: GodotValidateProjectOptions,
): Promise<GodotValidateResult> {
  const { signal } = options;
  signal?.throwIfAborted();

  // Skip if projectRoot is not a valid Godot project — surface a warning so
  // misconfigured setups don't think their lint is silently passing.
  if (!existsSync(resolve(options.projectRoot, 'project.godot'))) {
    return {
      diagnostics: [
        {
          message:
            `Godot project root has no project.godot ("${options.projectRoot}"). ` +
            'Pass --project-root pointing at the directory that contains project.godot ' +
            'to enable Godot validation.',
          severity: 'warning',
          file: '',
          line: 0,
          column: 0,
        },
      ],
      godotAvailable: true,
    };
  }

  const unavailable = await probeGodot(options.godotPath, signal);
  if (unavailable !== undefined)
    return { diagnostics: [failed(unavailable)], godotAvailable: false };

  const autoloadNames = getAutoloadNames(options.projectRoot);
  const resolvedGdDir = normalize(resolve(options.gdDir));
  // See the note in `validateGdFiles` — a run outside the editor never
  // populates Godot's global class cache, so a script naming its own class
  // reads as an unknown identifier until the editor imports.
  const declaredClassNames = collectDeclaredClassNamesUnder(resolvedGdDir);

  // Only scripts inside the project have a res:// path Godot can load.
  const resPaths: string[] = [];
  for (const gdFile of options.sourceMapTable.keys()) {
    const rel = relative(options.projectRoot, gdFile).replace(/\\/g, '/');
    if (rel.startsWith('../') || isAbsolute(rel) || !existsSync(gdFile)) {
      continue;
    }
    resPaths.push(`res://${rel}`);
  }
  if (resPaths.length === 0) return { diagnostics: [], godotAvailable: true };

  const { result, unindexed, problem } = await withCurrentIndex(async () => {
    const { run, complete } = await compileGdScripts(
      options.godotPath,
      options.projectRoot,
      resPaths,
      signal,
    );
    // The checker quits with code 0 whatever it finds, so the output is
    // always parsed.
    const output = run.stderr + '\n' + run.stdout;
    return {
      run,
      complete,
      errors: parseGodotErrors(output, options.projectRoot),
      failedScripts: parseFailedScripts(output),
    };
  }, options);

  const known = new Set([...declaredClassNames, ...unindexed]);
  const realErrors = result.errors.filter(
    (e) =>
      !isAutoloadFalsePositive(e, autoloadNames) &&
      !isUnindexedOwnClassFalsePositive(e, known) &&
      !isDuplicateClassFalsePositive(e, options.projectRoot),
  );

  // Filter to errors under gdDir only. "Failed to compile depended scripts"
  // follows from an error in another script: it only says something new when
  // that one is outside gdDir. Otherwise the cause is reported itself, or it
  // was a false positive, and so is this.
  const isUnderGdDir = (e: GodotRawError): boolean =>
    normalize(resolve(e.file)).startsWith(resolvedGdDir);
  const causeIsOutside = realErrors.some(
    (e) => !isDependencyError(e) && !isUnderGdDir(e),
  );
  const rawErrors = realErrors.filter(
    (e) => isUnderGdDir(e) && (causeIsOutside || !isDependencyError(e)),
  );

  const allDiagnostics: TransformDiagnostic[] = [];
  const projectFile = resolve(options.projectRoot, 'project.godot');
  if (problem !== undefined) allDiagnostics.push(failed(problem, projectFile));
  if (!result.complete)
    allDiagnostics.push(
      failed(
        describeFailure('before every script was checked', result.run),
        projectFile,
      ),
    );
  // A script that didn't load without an error of its own in the output.
  const explained = new Set(result.errors.map((e) => e.file));
  for (const resPath of new Set(result.failedScripts)) {
    const file = resolveResPath(resPath, options.projectRoot);
    if (!resPaths.includes(resPath) || explained.has(file)) continue;
    const entry = options.sourceMapTable.get(normalize(file));
    allDiagnostics.push(
      failed(
        `Godot could not load ${resPath}, and gave no reason this check understands. ` +
          `Run it yourself: godot --headless --check-only --script ${resPath}`,
        entry?.tsFilePath ?? file,
      ),
    );
  }

  for (const rawError of rawErrors) {
    const resolvedGd = normalize(resolve(rawError.file));
    const entry = options.sourceMapTable.get(resolvedGd);
    const diag = await remapError(
      rawError,
      entry?.sourceMapJson,
      entry?.tsFilePath,
    );
    allDiagnostics.push(diag);
  }

  return { diagnostics: allDiagnostics, godotAvailable: true };
}
