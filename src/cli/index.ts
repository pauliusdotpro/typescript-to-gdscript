#!/usr/bin/env node

import { Command } from 'commander';
import { TypeScriptStopped } from '../typescript/index.ts';
import { getPackageVersion } from '../utils/package-version.ts';
import { isDebugEnabled, setDebugEnabled } from './helpers.ts';
import { registerConvertCommand } from './convert.ts';
import { registerInitialConvertGdToTsCommand } from './initial-convert-gd-to-ts.ts';
import { registerValidateGdCommand } from './validate-gd.ts';
import { registerWatchCommand } from './watch.ts';
import { registerGenerateGdscriptGlobalTypingsCommand } from './generate-gdscript-global-typings.ts';
import { registerGenerateTypingsCommand } from './generate-typings.ts';
import { registerInitCommand } from './init.ts';
import { registerGenerateAddonTypingsCommand } from './generate-addon-typings.ts';
import { registerOpenEditorCommand } from './open-editor.ts';
import { registerMapTraceCommand } from './map-trace.ts';
import { registerClearCacheCommand } from './clear-cache.ts';
import { registerLspCommand } from './lsp.ts';

const program = new Command();

program
  .name('tstogd')
  .description('Convert TypeScript to GDScript and back')
  .version(getPackageVersion())
  .option('--debug', 'Show debug/info messages', false)
  .hook('preAction', () => {
    setDebugEnabled(program.opts().debug);
  });

// Register all commands
registerConvertCommand(program);
registerInitialConvertGdToTsCommand(program);
registerValidateGdCommand(program);
registerWatchCommand(program);
registerGenerateTypingsCommand(program);
registerGenerateAddonTypingsCommand(program);
registerGenerateGdscriptGlobalTypingsCommand(program);
registerInitCommand(program);
registerOpenEditorCommand(program);
registerMapTraceCommand(program);
registerClearCacheCommand(program);
registerLspCommand(program);

// VS Code runs `lsp` with its own executable, where commander would take the
// name of the script for an argument.
program.parseAsync(process.argv, { from: 'node' }).catch((err: unknown) => {
  // A message is enough for a wrong setting; the stack is for tstogd's bugs.
  const isPlain = err instanceof Error && !isDebugEnabled();
  console.error(isPlain ? `Error: ${err.message}` : err);
  if (err instanceof TypeScriptStopped) console.error('Run it again.');
  process.exit(1);
});
