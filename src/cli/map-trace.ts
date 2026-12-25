import type { Command } from 'commander';
import { existsSync, readFileSync } from 'fs';
import { basename, isAbsolute, relative, resolve } from 'path';
import { ProjectCache } from '../cache/index.ts';
import { resolveConfig, type ResolvedConfig } from '../config/index.ts';
import { gdToTsPath, tsToGdPath } from '../config/gd-paths.ts';
import { originalPosition } from '../godot-validate/source-map-remap.ts';
import { mapTrace, type TracePosition } from '../godot-validate/trace-map.ts';
import { DiskCase } from '../output/path-case.ts';
import { pathKey } from '../utils/path-key.ts';
import { findAddonGdFiles, findGdFiles, findTsFiles } from './helpers.ts';

export function registerMapTraceCommand(program: Command): void {
  program
    .command('map-trace')
    .description(
      'Replace the .gd positions in a Godot stack trace or device log with TypeScript ones. ' +
        'Reads a file, --text, or standard input.',
    )
    .argument('[file]', 'Log file ("-" or nothing: standard input)')
    .option('--text <trace>', 'The trace itself')
    .option('--root-dir <dir>', 'Root directory', '.')
    .action((file: string | undefined, opts) => {
      const cfg = resolveConfig({
        configDir: resolve(opts.rootDir),
        overrides: { rootDir: resolve(opts.rootDir) },
      });
      const { output, notes, mapped, failed } = mapLog(
        (opts.text as string | undefined) ??
          readFileSync(file && file !== '-' ? file : 0, 'utf-8'),
        cfg,
      );
      process.stdout.write(output.endsWith('\n') ? output : output + '\n');
      for (const note of notes) console.error(note);
      if (failed || mapped === 0) process.exitCode = 1;
    });
}

interface MappedLog {
  output: string;
  /** What the user must know about positions that are wrong or missing. */
  notes: string[];
  mapped: number;
  /** A position that belongs to a `.ts` could not be mapped. */
  failed: boolean;
}

export function mapLog(text: string, cfg: ResolvedConfig): MappedLog {
  const cache = new ProjectCache(cfg.cacheDir);
  const notes = new Set<string>();
  let found = 0;
  let mapped = 0;
  let failed = false;

  const diskCase = new DiskCase();
  const sourceOf = (gdPath: string): string | undefined => {
    const tsPath = gdToTsPath(gdPath, cfg);
    // The cache knows the file as it is spelled on disk.
    return tsPath && existsSync(tsPath)
      ? diskCase.spell(tsPath, cfg.tsDir)
      : undefined;
  };

  let scripts: Map<string, string[]> | undefined;
  /** The scripts with this file name: the debugger prints no more. */
  const byName = (name: string): string[] => {
    if (!scripts) {
      scripts = new Map();
      // The hand-written ones as well: they could be what the log means.
      const outputs = findTsFiles(cfg.tsDir, cfg.rootDir, cfg.ignore).map(
        (ts) => tsToGdPath(ts, cfg),
      );
      const paths = [
        ...outputs,
        ...findGdFiles(cfg.rootDir, cfg.rootDir, []),
        ...findAddonGdFiles(cfg.rootDir, []),
      ];
      for (const path of new Map(paths.map((p) => [pathKey(p), p])).values()) {
        const key = basename(path);
        scripts.set(key, [...(scripts.get(key) ?? []), path]);
      }
    }
    return scripts.get(name) ?? [];
  };

  const tsFor = (path: string): string | undefined => {
    if (!/[\\/]/.test(path)) {
      const candidates = byName(path);
      if (candidates.length !== 1) {
        const generated = candidates.filter((gd) => sourceOf(gd));
        if (generated.length > 0) {
          failed = true;
          notes.add(
            `${path}: the log has no folder, and it could be any of ${candidates
              .map((gd) => display(sourceOf(gd) ?? gd))
              .join(', ')}`,
          );
        }
        return undefined;
      }
      return sourceOf(candidates[0]);
    }
    const gdPath = path.startsWith('res://')
      ? resolve(cfg.rootDir, path.slice('res://'.length))
      : isAbsolute(path)
        ? path
        : resolve(cfg.rootDir, path);
    return sourceOf(gdPath);
  };

  const output = mapTrace(text, (position: TracePosition) => {
    found++;
    const tsPath = tsFor(position.path);
    if (!tsPath) return undefined; // A script written in GDScript.
    const gdPath = tsToGdPath(tsPath, cfg);
    const sourceMap = cache.getSourceMap(tsPath);
    const problem = !sourceMap
      ? `there is no source map for it. Run \`tstogd convert\``
      : !cache.matchesGdOutput(tsPath, gdPath)
        ? existsSync(gdPath)
          ? `it is not the file the source map was made for, so its lines can't be mapped. Run \`tstogd convert\``
          : `the file is missing. Run \`tstogd convert\``
        : undefined;
    if (problem) {
      failed = true;
      notes.add(`${display(gdPath)}: ${problem}`);
      return undefined;
    }
    // The `.gd` matches, so it can only be the `.ts` that changed.
    if (!cache.isTsToGdFresh(tsPath, gdPath)) {
      notes.add(
        `${display(tsPath)}: changed since it was converted, so the lines are those of the converted version`,
      );
    }
    const original = originalPosition(
      sourceMap!,
      position.line,
      (position.column ?? 1) - 1,
    );
    if (!original) {
      failed = true;
      notes.add(
        `${display(gdPath)}:${position.line}: this line has no counterpart in the TypeScript. ` +
          'Is the log from another version of the game?',
      );
      return undefined;
    }
    mapped++;
    const column =
      position.column === undefined ? '' : `:${original.column + 1}`;
    return `${display(tsPath)}:${original.line}${column}`;
  });

  if (found === 0) notes.add('No position of a .gd script found in the input.');
  else if (mapped === 0 && !failed)
    notes.add('None of the scripts in the input is generated from TypeScript.');
  return { output, notes: [...notes], mapped, failed };
}

function display(path: string): string {
  const rel = relative(process.cwd(), path);
  return (rel.startsWith('..') || isAbsolute(rel) ? path : rel).replace(
    /\\/g,
    '/',
  );
}
