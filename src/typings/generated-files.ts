import { existsSync, readdirSync, readFileSync, rmSync } from 'fs';
import { join } from 'path';

/** First line of every generated file with declarations. */
export const GENERATED_MARKER = '// AUTO-GENERATED from Godot class documentation.';

/**
 * Remove what an earlier run wrote, so that no class of another Godot version
 * stays behind. The folder may be the user's own: a file without the marker
 * is not from here, and is kept.
 */
export function removeGeneratedFiles(classesDir: string): void {
  if (!existsSync(classesDir)) return;
  for (const entry of readdirSync(classesDir, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.d.ts')) continue;
    const file = join(classesDir, entry.name);
    if (readFileSync(file, 'utf-8').startsWith(GENERATED_MARKER)) rmSync(file);
  }
}
