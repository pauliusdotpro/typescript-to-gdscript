/**
 * Up to 0.2.1 an entry in the project's tsconfig.json loaded tstogd into the
 * TypeScript service of the editor. TypeScript 7 has no such plugins and
 * ignores the entry without a word, so tstogd tells what replaces it.
 */

import { basename } from 'path';
import { readTsConfig } from '../parser/typescript/index.ts';

const NAME = 'typescript-to-gdscript/ts-plugin';

const ENTRY = String.raw`\{[^{}]*"${NAME}"[^{}]*\}`;
const ALONE = String.raw`"plugins"\s*:\s*\[\s*${ENTRY}\s*,?\s*\]`;

/** Whether the options of a config, with those it extends, have the entry. */
function lists(options: { plugins?: unknown }): boolean {
  const { plugins } = options;
  return (
    Array.isArray(plugins) &&
    plugins.some((plugin: { name?: unknown } | null) => plugin?.name === NAME)
  );
}

/** What to tell the user when the project still has the entry. */
export function oldPluginHint(
  tsConfigPath: string | undefined,
): string | undefined {
  try {
    if (!tsConfigPath || !lists(readTsConfig(tsConfigPath).options)) return;
  } catch {
    return; // Whoever needs the config reports what is wrong with it.
  }
  return (
    `${basename(tsConfigPath)} still lists the plugin "${NAME}", which is gone. ` +
    'Remove the entry. For errors in the editor there is now a VS Code extension, and "tstogd lsp" for others: ' +
    'https://nnn3d.github.io/typescript-to-gdscript/guide/editor-setup/'
  );
}

/**
 * The text of a tsconfig.json without the entry, everything else as it was.
 * `undefined` when there is none.
 */
export function withoutOldPlugin(text: string): string | undefined {
  // With the comma before it or, for the first one, the comma after it.
  const without = [ALONE, ENTRY]
    .flatMap((part) => [`,\\s*${part}`, `${part}\\s*,\\s*`, part])
    .map((pattern) => text.replace(new RegExp(pattern), ''))
    .find((result) => result !== text);
  return without;
}
