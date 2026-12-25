import type { Command } from 'commander';
import { resolve } from 'path';
import { resolveConfig, resolveGodotPath } from '../config/index.ts';
import { gdToTsPath, tsToGdPath } from '../config/gd-paths.ts';
import { ProjectCache } from '../cache/index.ts';
import { validateGdFiles } from '../godot-validate/index.ts';

export function registerValidateGdCommand(program: Command): void {
  program
    .command('validate-gd')
    .description(
      'Validate GDScript files using Godot CLI and remap errors to TypeScript via source maps',
    )
    .argument(
      '<files...>',
      'GDScript or TypeScript files to validate (.ts auto-resolves to .gd)',
    )
    .option('--godot-path <path>', 'Path to Godot executable')
    .option(
      '--project-root <dir>',
      'Godot project root (must contain project.godot)',
      '.',
    )
    .action(async (files: string[], opts) => {
      const godotPath = resolveGodotPath({ godotPath: opts.godotPath });
      const projectRoot = resolve(opts.projectRoot);

      const cfg = resolveConfig();
      const cache = new ProjectCache(cfg.cacheDir);

      const gdFiles = files.map((f) => {
        const file = resolve(f);
        const path = file.endsWith('.ts') ? tsToGdPath(file, cfg) : file;
        const tsFilePath = file.endsWith('.ts') ? file : gdToTsPath(file, cfg);
        // A map of other output would point at the wrong lines.
        return tsFilePath && cache.matchesGdOutput(tsFilePath, path)
          ? { path, tsFilePath, sourceMapJson: cache.getSourceMap(tsFilePath) }
          : path;
      });

      const result = await validateGdFiles({
        gdFiles,
        projectRoot,
        godotPath,
      });

      for (const diag of result.diagnostics) {
        const prefix =
          diag.severity === 'error'
            ? 'ERROR'
            : diag.severity === 'warning'
              ? 'WARN'
              : 'INFO';
        console.error(
          `[${prefix}] ${diag.file}:${diag.line}:${diag.column} - ${diag.message}`,
        );
      }

      if (result.diagnostics.some((d) => d.severity === 'error'))
        process.exit(1);
    });
}
