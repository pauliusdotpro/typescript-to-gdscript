import { createHash } from 'crypto';
import { readFileSync, readdirSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

let cached: string | undefined;

/**
 * Hash of tstogd's own code: tells two builds of one version apart, such as a
 * checkout before and after `git pull`. Takes about 15 ms, once per process.
 */
export function getBuildId(): string {
  if (cached !== undefined) return cached;
  const hash = createHash('sha256');
  const addFolder = (dir: string): void => {
    const entries = readdirSync(dir, { withFileTypes: true });
    for (const entry of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) addFolder(path);
      else if (/(?<!\.d)\.[jt]s$/.test(entry.name)) {
        hash.update(entry.name).update('\0').update(readFileSync(path));
      }
    }
  };
  // `dist/`, or `src/` when run from there.
  addFolder(dirname(dirname(fileURLToPath(import.meta.url))));
  return (cached = hash.digest('hex').slice(0, 12));
}
