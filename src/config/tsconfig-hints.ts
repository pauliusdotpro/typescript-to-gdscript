import { basename, dirname, relative } from 'path';
import {
  baseUrlReplacement,
  withoutBaseUrl,
} from '../parser/typescript/base-url.ts';
import { readTsConfig } from '../parser/typescript/index.ts';
import * as ts from '../typescript/index.ts';
import { oldPluginHint } from './old-plugin.ts';

/**
 * What the user should know about a tsconfig.json that works, but not as
 * written: TypeScript 7 dropped options that older versions have, and takes
 * the default for a value it doesn't know. Only `tsc` would tell otherwise.
 */
export function tsConfigHints(tsConfigPath: string | undefined): string[] {
  if (!tsConfigPath) return [];
  let config: ts.ParsedCommandLine;
  try {
    config = readTsConfig(tsConfigPath);
  } catch {
    return []; // Whoever needs the config reports what is wrong with it.
  }
  const name = basename(tsConfigPath);
  const hints: string[] = [];
  const plugin = oldPluginHint(tsConfigPath);
  if (plugin) hints.push(plugin);
  const replacement = baseUrlReplacement(config.options, (path) =>
    relative(dirname(tsConfigPath), path).replace(/\\/g, '/'),
  );
  if (replacement) {
    hints.push(
      `${name} uses "baseUrl", which TypeScript 7 no longer has. tstogd still follows it, but tsc and editors don't. ` +
        `The same without it: ${replacement}`,
    );
  }
  for (const problem of optionProblems(config)) {
    const at = problem.startPosition;
    const file = problem.fileName ? basename(problem.fileName) : name;
    hints.push(
      `${file}${at ? `:${at.line + 1}:${at.character + 1}` : ''}: TS${problem.code}: ` +
        ts.flattenDiagnosticMessage(problem, '\n') +
        // What "init" wrote once. Without the option the default may be another.
        (/'moduleResolution=/.test(problem.text)
          ? ' Use "bundler" instead.'
          : ''),
    );
  }
  return hints;
}

/** Without any file, a program only has diagnostics about its options. */
function optionProblems(config: ts.ParsedCommandLine): ts.Diagnostic[] {
  return ts.withRestart(() => {
    const options = { ...withoutBaseUrl(config.options), types: [] };
    const program = ts.createProgram([], options);
    try {
      return [...config.errors, ...program.getProgramDiagnostics()];
    } finally {
      program.dispose();
    }
  });
}
