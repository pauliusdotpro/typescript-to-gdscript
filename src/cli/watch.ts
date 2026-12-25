import type { Command } from 'commander';
import { resolve } from 'path';
import { Watcher } from '../watcher/index.ts';
import { isGodotAvailable, killRunningGodot } from '../godot-validate/index.ts';
import { resolveConfig, resolveLintGodotPath } from '../config/index.ts';
import { trustProject } from '../config/trusted-projects.ts';
import { isDebugEnabled } from './helpers.ts';
import { linkExternalPackages } from '../external-packages/index.ts';
import { closeTypeScript } from '../typescript/index.ts';

export function registerWatchCommand(program: Command): void {
  program
    .command('watch')
    .description('Watch TypeScript files and convert on change')
    .option('--root-dir <dir>', 'Root directory', '.')
    .option('--ts-dir <dir>', 'TypeScript source directory to watch')
    .option('--gd-dir <dir>', 'GDScript output directory')
    .option(
      '--gd-subdir <name>',
      'Write each .gd into this subfolder of its .ts folder (instead of --gd-dir)',
    )
    .option('--tsconfig <path>', 'Path to tsconfig.json')
    .option(
      '--typings-dir <path>',
      'Directory for all generated typings (relative to rootDir)',
    )
    .option(
      '--godot-path <path>',
      'Path to Godot executable (default: godotPath, GODOT_PATH, then godot on PATH)',
    )
    .option('--project-root <dir>', 'Godot project root for validation')
    .option(
      '--emit-on-error',
      'Emit output files even when conversion errors occur',
      false,
    )
    .option(
      '--allow-outside-project',
      'Allow gdDir, typingsDir and cacheDir outside the project',
    )
    .option('--no-check', 'Disable the debounced full-project diagnostic check')
    .action(async (opts) => {
      const cfg = resolveConfig({
        writesGd: true,
        overrides: {
          rootDir: opts.rootDir,
          tsDir: opts.tsDir,
          gdDir: opts.gdDir,
          gdSubdir: opts.gdSubdir,
          typingsDir: opts.typingsDir,
          tsconfig: opts.tsconfig,
          godotPath: opts.godotPath,
          projectRoot: opts.projectRoot,
          allowOutsideProject: opts.allowOutsideProject,
        },
      });
      let godotPath = resolveLintGodotPath(cfg);
      // Probed once here: the watcher checks after every save, and a missing
      // Godot would otherwise warn on each one.
      if (godotPath && !(await isGodotAvailable(godotPath))) {
        console.warn(
          `  Godot not found at "${godotPath}"; the Godot check is off. ` +
            'Set godotPath in tstogd.json or the GODOT_PATH env variable.\n',
        );
        godotPath = undefined;
      }
      if (godotPath) trustProject(cfg, godotPath);
      const projectRoot = opts.projectRoot
        ? resolve(opts.projectRoot)
        : cfg.rootDir;
      const externalPackages = linkExternalPackages({
        rootDir: cfg.rootDir,
        projectRoot,
        externalPackages: cfg.externalPackages,
      });

      const watcher = new Watcher({
        rootDir: cfg.rootDir,
        tsDir: cfg.tsDir,
        gdDir: cfg.gdDir,
        gdSubdir: cfg.gdSubdir,
        outputDir: cfg.gdDir,
        isConfiguredLayout: ![opts.tsDir, opts.gdDir, opts.gdSubdir].some(
          (option) => option !== undefined,
        ),
        tsConfigPath: cfg.tsconfig ? resolve(cfg.tsconfig) : undefined,
        configFile: cfg.configFile,
        sourceMap: true,
        typingsDir: cfg.typingsDir,
        scenesDir: cfg.scenesDir,
        cacheDir: cfg.cacheDir,
        ignore: cfg.ignore,
        projectFile: cfg.projectFile,
        godotPath,
        projectRoot,
        lib: cfg.lib,
        externalPackages,
        emitOnError: opts.emitOnError,
        noCheck: opts.check === false,
        debug: isDebugEnabled(),
        godotTypingsDir: cfg.godotTypingsDir,
        generateGlobalClassTypes: cfg.converterOptions.generateGlobalClassTypes,
      });

      watcher.start();

      let isStopping = false;
      const stop = (): void => {
        if (isStopping) {
          killRunningGodot();
          process.exit(130);
        }
        isStopping = true;
        const stopping = watcher.stop();
        // Nothing asks it any more, and it might not answer.
        closeTypeScript();
        void stopping.finally(() => process.exit(0));
      };
      process.on('SIGINT', stop);
      process.on('SIGTERM', stop);
    });
}
