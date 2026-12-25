import type { Command } from 'commander';
import { existsSync } from 'fs';
import { resolve } from 'path';
import { createTsProgram } from '../parser/typescript/index.ts';
import { ProgramSession } from '../parser/typescript/program-session.ts';
import { withRestart, type Program } from '../typescript/index.ts';
import {
  resolveConfig,
  resolveLintGodotPath,
  type ResolvedConfig,
} from '../config/index.ts';
import { tsConfigHints } from '../config/tsconfig-hints.ts';
import { trustProject } from '../config/trusted-projects.ts';
import { ProjectCache } from '../cache/index.ts';
import { isConversionErrorSeverity } from '../converter/common/index.ts';
import type { TransformDiagnostic } from '../converter/common/index.ts';
import { checkOutputs } from '../output/check-outputs.ts';
import { OutputEmitter } from '../output/emit-file.ts';
import { OutputManifest } from '../output/manifest.ts';
import { adoptKnownOutputs } from '../output/adopt.ts';
import { reconcileOutputs } from '../output/reconcile.ts';
import {
  hasSyntaxErrors,
  typeEnvironment,
  type ConversionSettings,
} from '../output/type-environment.ts';
import { describeFileError } from '../output/write-file.ts';
import { pathKey } from '../utils/path-key.ts';
import {
  debugLog,
  findTsFiles,
  resolveFiles,
  generateAllTypings,
} from './helpers.ts';
import {
  printDiagnostics,
  summarizeDiagnostics,
  hasReportableErrors,
} from '../checker/index.ts';
import {
  linkExternalPackages,
  resolveExternalPackages,
} from '../external-packages/index.ts';

/** `files` and every other source, to see where a renamed script went. */
function withProjectSources(files: string[], cfg: ResolvedConfig): string[] {
  const known = new Set(files.map(pathKey));
  const others = findTsFiles(cfg.tsDir, cfg.rootDir, cfg.ignore);
  return [...files, ...others.filter((file) => !known.has(pathKey(file)))];
}

export function registerConvertCommand(program: Command): void {
  program
    .command('convert')
    .description(
      'Convert TypeScript file(s) to GDScript. If no files given, converts all .ts files in tsDir. ' +
        'Converts every file fresh by default — correct even when types in other files changed; ' +
        'pass --use-cache to skip files whose output cannot have changed. ' +
        'A .gd that tstogd did not generate is never overwritten without --take-ownership. ' +
        'After writing, runs full diagnostic check (TS + converter + Godot) unless --no-check is set.',
    )
    .argument('[files...]', 'TypeScript files or glob patterns to convert')
    .option('--ts-dir <dir>', 'TypeScript source directory')
    .option('--gd-dir <dir>', 'GDScript output directory')
    .option(
      '--gd-subdir <name>',
      'Write each .gd into this subfolder of its .ts folder (instead of --gd-dir)',
    )
    .option('--root-dir <dir>', 'Root directory', '.')
    .option('--tsconfig <path>', 'Path to tsconfig.json')
    .option(
      '--godot-path <path>',
      'Path to Godot executable (default: godotPath, GODOT_PATH, then godot on PATH)',
    )
    .option('--project-root <dir>', 'Godot project root for validation')
    .option(
      '--use-cache',
      'Skip conversion for files that did not change since they were converted, ' +
        'as long as no type in the rest of the project changed either',
      false,
    )
    .option(
      '--take-ownership',
      'Overwrite .gd files that tstogd did not generate, or that were edited since. ' +
        'They count as generated from then on',
      false,
    )
    .option(
      '--allow-outside-project',
      'Allow gdDir, typingsDir and cacheDir outside the project',
    )
    .option('--no-cache', 'Disable cache entirely (no reads, no writes)')
    .option(
      '--emit-on-error',
      'Emit output files even when conversion errors occur',
      false,
    )
    .option(
      '--no-emit',
      'Dry-run: convert in memory, check for stale outputs, do not write files',
    )
    .option('--no-check', 'Skip the post-convert diagnostic check (TS + Godot)')
    .action(async (files: string[], opts) => {
      const cfg = resolveConfig({
        writesGd: true,
        overrides: {
          rootDir: opts.rootDir,
          tsDir: opts.tsDir,
          gdDir: opts.gdDir,
          gdSubdir: opts.gdSubdir,
          tsconfig: opts.tsconfig,
          godotPath: opts.godotPath,
          projectRoot: opts.projectRoot,
          allowOutsideProject: opts.allowOutsideProject,
        },
      });
      const projectRoot = opts.projectRoot
        ? resolve(opts.projectRoot)
        : cfg.rootDir;
      // commander: --no-emit sets opts.emit = false, --no-check sets opts.check = false
      const noEmit: boolean = opts.emit === false;
      const noCheck: boolean = opts.check === false;
      const packageOptions = {
        rootDir: cfg.rootDir,
        projectRoot,
        externalPackages: cfg.externalPackages,
      };
      const externalPackages = noEmit
        ? resolveExternalPackages(packageOptions)
        : linkExternalPackages(packageOptions);

      const resolvedFiles = resolveFiles(
        files.length > 0 ? files : undefined,
        '.ts',
        cfg.tsDir,
        cfg.rootDir,
        cfg.ignore,
      );

      // Without sources there may still be outputs to clean up.
      if (
        resolvedFiles.length === 0 &&
        (noEmit || !new OutputManifest(cfg.gdDir).exists())
      ) {
        console.log('No TypeScript files found to convert.');
        return;
      }

      // Cache is write-only by default: every run converts fresh (correct even
      // when types in OTHER files changed — content hashes can't see that),
      // but results are still recorded so the watcher and the check
      // phase can reuse them. `--use-cache` opts into the read-side skip;
      // `--no-cache` disables the cache entirely.
      const cache =
        opts.cache !== false ? new ProjectCache(cfg.cacheDir) : null;
      const useCacheReads: boolean = opts.useCache === true && cache !== null;

      debugLog(
        `${noEmit ? 'Checking' : 'Converting'} ${resolvedFiles.length} file(s)...`,
      );

      for (const hint of tsConfigHints(cfg.tsconfig)) console.warn(hint);

      let hasErrors = false;
      let skipped = 0;
      const settings: ConversionSettings = {
        rootDir: cfg.tsDir,
        tsDir: cfg.tsDir,
        gdDir: cfg.gdDir,
        gdSubdir: cfg.gdSubdir,
        projectRoot,
        lib: cfg.lib,
        externalPackages,
      };
      const isPartial = files.length > 0;
      const manifest = new OutputManifest(cfg.gdDir);
      // Files whose `.gd` wasn't written, with the reasons.
      const blocked = new Map<string, TransformDiagnostic[]>();
      const typingsFiles = [...resolvedFiles];

      // Before the typings, which name each script's path and UID.
      if (!noEmit) {
        if (cache) adoptKnownOutputs(manifest, cache, cfg);
        const { messages, held, moved } = reconcileOutputs({
          manifest,
          cache,
          layout: cfg,
          rootDir: cfg.rootDir,
          projectRoot,
          typingsDir: cfg.typingsDir,
          sources: isPartial
            ? withProjectSources(resolvedFiles, cfg)
            : resolvedFiles,
          partial: isPartial,
          isConfiguredLayout: ![opts.tsDir, opts.gdDir, opts.gdSubdir].some(
            (option) => option !== undefined,
          ),
        });
        for (const { severity, file, message } of messages) {
          if (severity === 'info') console.log(message);
          else console.error(`[${severity}] ${file}: ${message}`);
          if (severity === 'error') hasErrors = true;
        }
        for (const [file, reason] of held) {
          if (reason === null) continue;
          blocked.set(file, [
            { message: reason, severity: 'error', file, line: 1, column: 1 },
          ]);
        }
        const known = new Set(resolvedFiles);
        typingsFiles.push(...moved.filter((file) => !known.has(file)));
      }
      if (resolvedFiles.length === 0) {
        manifest.save();
        cache?.cleanStale(new Set());
        cache?.save();
        console.log('No TypeScript files found to convert.');
        if (hasErrors) process.exit(1);
        return;
      }
      let addonDiagnostics: TransformDiagnostic[] = [];

      // Typings come first: conversion reads types from them (an autoload, a
      // scene's nodes, a script's statics on its instances), so a program
      // built before them converts a fresh checkout — or anything whose
      // typings just changed — against missing or stale declarations, and
      // writes a different `.gd` than the next run. They are made from the
      // `.ts` sources, scenes and project.godot, never from the `.gd` output.
      // `--no-cache` means no reads and no writes for typings too — the
      // addon cache in particular, since cached addon declarations don't
      // see changes outside `addons/` and `--no-cache` is the way around it.
      if (!noEmit) {
        addonDiagnostics = generateAllTypings({
          ...cfg,
          tsFiles: typingsFiles,
          cache: cache ?? undefined,
        });
      }

      // Build the ts.Program once and share it across the write loop and the
      // post-convert checker — avoids re-parsing every .ts file twice.
      debugLog(`Building shared ts.Program (${resolvedFiles.length} file(s))`);
      const session = new ProgramSession();
      const getProgram = (): Program =>
        session.isUsable
          ? session.latest!
          : createTsProgram({
              rootDir: cfg.tsDir,
              files: resolvedFiles.filter((f) => !f.endsWith('.d.ts')),
              tsConfigPath: cfg.tsconfig ? resolve(cfg.tsconfig) : undefined,
              session,
            });

      const emitter = new OutputEmitter({
        settings,
        layout: cfg,
        rootDir: cfg.rootDir,
        cache,
        manifest,
        tsConfigPath: cfg.tsconfig,
        emitOnError: opts.emitOnError,
        takeOwnership: opts.takeOwnership,
      });
      if (!noEmit) {
        // ── Write mode ────────────────────────────────────────
        const [environment, isBroken] = withRestart(() => {
          const program = getProgram();
          return [typeEnvironment(program, settings), hasSyntaxErrors(program)];
        });
        const printDiagnosticsNow = (
          diagnostics: TransformDiagnostic[],
        ): void => {
          // The post-convert check prints the converter's diagnostics (from
          // the cache or a conversion of its own). Without it they would go
          // unseen.
          if (!noCheck) return;
          for (const diag of diagnostics) {
            if (diag.severity === 'info') continue;
            console.error(
              `[CONV:${diag.severity}] ${diag.file}:${diag.line}:${diag.column} - ${diag.message}`,
            );
          }
        };
        for (const filePath of resolvedFiles) {
          if (!existsSync(filePath)) {
            blocked.set(filePath, []); // deleted since this run began
            continue;
          }
          const heldFor = blocked.get(filePath);
          if (heldFor) {
            hasErrors = true;
            printDiagnosticsNow(heldFor);
            continue;
          }
          const isFresh =
            useCacheReads && emitter.isFresh(filePath, environment);
          // A file that doesn't parse leaves the types it exports to
          // guesswork, so what didn't change itself keeps its output.
          if (isFresh || (isBroken && emitter.isUntouched(filePath))) {
            debugLog(`Skipped (cache): ${emitter.gdPath(filePath)}`);
            skipped++;
            continue;
          }

          const result = emitter.emitWithRestart(filePath, () => ({
            program: getProgram(),
            environment,
          }));

          printDiagnosticsNow(result.diagnostics);
          if (result.note) console.log(result.note);
          if (
            result.diagnostics.some((d) =>
              isConversionErrorSeverity(d.severity),
            )
          ) {
            hasErrors = true;
          }

          if (result.status === 'written' || result.status === 'unchanged') {
            const note = result.status === 'unchanged' ? ' (unchanged)' : '';
            debugLog(`Written: ${result.gdPath}${note}`);
          } else {
            blocked.set(filePath, result.diagnostics);
          }
        }

        if (skipped > 0) debugLog(`Skipped ${skipped} unchanged file(s)`);

        try {
          manifest.save();
        } catch (err) {
          // Without it the next run may take these files for the user's.
          hasErrors = true;
          console.error(
            `Couldn't write ${manifest.path}: ${describeFileError(err)}`,
          );
        }
        if (cache) {
          // A run over some files knows nothing about the others.
          if (!isPartial) {
            const currentFiles = new Set(
              resolvedFiles.map((f) => f.replace(/\\/g, '/')),
            );
            cache.cleanStale(currentFiles);
          }
          cache.save();
        }
      }

      // ── Diagnostic check ────────────────────────────────────
      if (!noCheck) {
        debugLog('Starting diagnostic check phase');
        const godotPath = resolveLintGodotPath(cfg);
        debugLog(
          `Diagnostic check: godotPath=${godotPath ?? '(skipped)'}, tsConfig=${cfg.tsconfig ?? '(none)'}, projectRoot=${projectRoot}`,
        );

        if (godotPath) trustProject(cfg, godotPath);
        const checkOptions = {
          tsDir: cfg.tsDir,
          gdDir: cfg.gdDir,
          gdSubdir: cfg.gdSubdir,
          projectRoot,
          lib: cfg.lib,
          externalPackages,
          tsFiles: resolvedFiles.filter((f) => !f.endsWith('.d.ts')),
          tsConfigPath: cfg.tsconfig ? resolve(cfg.tsconfig) : undefined,
          cache,
          godotPath,
          noEmit,
          explainStale: (file: string) => emitter.explainRefusal(file),
          program: getProgram(),
          onDebug: debugLog,
        };
        const checkResult = await checkOutputs(checkOptions, blocked);

        printDiagnostics(checkResult.tsDiagnostics, 'TS');
        printDiagnostics(checkResult.converterDiagnostics, 'CONV');
        printDiagnostics(checkResult.godotDiagnostics, 'GD');
        printDiagnostics(addonDiagnostics, 'ADDON');

        // Addon diagnostics deliberately don't feed `hasReportableErrors`:
        // they're always warnings, because the user can't fix third-party
        // addon code and a broken one shouldn't block their build.
        if (hasReportableErrors(checkResult)) hasErrors = true;

        const summary = summarizeDiagnostics(checkResult, addonDiagnostics);
        if (summary) {
          console.log('\nCheck complete:');
          console.log(summary);
        } else {
          console.log(
            hasErrors
              ? '\nCheck complete: nothing beyond the errors above.'
              : '\nCheck complete: no issues found.',
          );
        }
      } else {
        // Addon diagnostics come from typings generation, not the check
        // phase, so `--no-check` must not swallow them along with it.
        printDiagnostics(addonDiagnostics, 'ADDON');
      }

      if (hasErrors) process.exit(1);
    });
}
