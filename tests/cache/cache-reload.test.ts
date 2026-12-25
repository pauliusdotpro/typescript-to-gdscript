import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { cacheVersion, ProjectCache } from '../../src/cache/index.ts';

const MAP = '{"version":3,"mappings":""}';

let dir: string;
let cacheDir: string;
let holder: ProjectCache;

function file(name: string): string {
  const path = join(dir, name);
  if (!existsSync(path)) writeFileSync(path, name);
  return path;
}

function update(cache: ProjectCache, name: string, message: string): void {
  const diagnostic = {
    message,
    severity: 'warning' as const,
    file: name,
    line: 1,
    column: 1,
  };
  cache.updateTsToGd(file(`${name}.ts`), file(`${name}.gd`), MAP, [diagnostic]);
}

const message = (name: string): string | undefined =>
  holder.getDiagnostics(file(`${name}.ts`))?.[0]?.message;

async function waitFor(condition: () => boolean): Promise<void> {
  const deadline = Date.now() + 5000;
  while (!condition() && Date.now() < deadline) await Bun.sleep(20);
  expect(condition()).toBe(true);
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'tstogd-reload-'));
  cacheDir = join(dir, 'cache');
  new ProjectCache(cacheDir).save();
  holder = new ProjectCache(cacheDir, { watch: true });
});
afterEach(async () => {
  await holder.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('ProjectCache: a reload while entries are unsaved', () => {
  // The event for a save can arrive before `saveAsync` read the file's mtime
  // back, so the mtime can't be what tells an own write from another's.
  it('does not take its own save for another process’s', async () => {
    update(holder, 'a', 'saved');
    await holder.saveAsync();
    update(holder, 'a', 'newer');
    const later = new Date(Date.now() + 5000);
    utimesSync(join(cacheDir, 'cache.json'), later, later);
    await Bun.sleep(500);
    expect(message('a')).toBe('newer');
  });

  it('merges another process’s save with what is not on disk yet', async () => {
    update(holder, 'mine', 'unsaved');
    const other = new ProjectCache(cacheDir);
    update(other, 'theirs', 'saved');
    other.save();
    await waitFor(() => message('theirs') === 'saved');
    expect(message('mine')).toBe('unsaved');

    holder.save();
    const { tsToGd } = JSON.parse(
      readFileSync(join(cacheDir, 'cache.json'), 'utf-8'),
    );
    expect(Object.keys(tsToGd)).toHaveLength(2);
  });

  it('lets a deletion survive a reload, too', async () => {
    update(holder, 'gone', 'x');
    holder.save();
    holder.removeTsToGd(file('gone.ts'));
    const other = new ProjectCache(cacheDir);
    update(other, 'theirs', 'saved');
    other.save();
    await waitFor(() => message('theirs') === 'saved');
    expect(message('gone')).toBeUndefined();
  });

  it('keeps every newer entry over many overlapping saves', async () => {
    for (let round = 0; round < 40; round++) {
      update(holder, 'a', `saved ${round}`);
      const saving = holder.saveAsync();
      update(holder, 'a', `newer ${round}`);
      await saving;
      await Bun.sleep(15);
      expect(message('a')).toBe(`newer ${round}`);
    }
  });
});

describe('ProjectCache: a long session', () => {
  // chokidar 6 adds a listener for each save, so the watcher is replaced.
  it('still sees other processes after many saves', async () => {
    const other = new ProjectCache(cacheDir);
    for (let round = 0; round < 130; round++) {
      update(other, 'a', `save ${round}`);
      other.save();
      await Bun.sleep(20);
    }
    await waitFor(() => message('a') === 'save 129');
    // Also when the folder went, as with `npm ci`.
    await holder.saveAsync();
    rmSync(cacheDir, { recursive: true });
    await Bun.sleep(300);
    update(other, 'a', 'after');
    other.save();
    await waitFor(() => message('a') === 'after');
  });
});

describe('ProjectCache: another build of the same version', () => {
  it('starts over, but remembers what is an output', () => {
    const cacheFile = join(cacheDir, 'cache.json');
    const cache = new ProjectCache(cacheDir);
    update(cache, 'a', 'old');
    cache.save();
    const manifest = JSON.parse(readFileSync(cacheFile, 'utf-8'));
    expect(manifest.version).toBe(cacheVersion());
    const [version, build] = cacheVersion().split('+');
    expect(version).toMatch(/^\d+\.\d+/);
    expect(build).toMatch(/^[0-9a-f]{12}$/);
    writeFileSync(
      cacheFile,
      JSON.stringify({ ...manifest, version: `${version}+0123456789ab` }),
    );
    const next = new ProjectCache(cacheDir);
    expect(next.getDiagnostics(file('a.ts'))).toBeUndefined();
    expect(next.isKnownOutput(file('a.ts'), 'a.gd')).toBe(true);
  });
});

describe('ProjectCache: a cache.json that is not JSON', () => {
  it('is set aside, not overwritten, by the first save', () => {
    const cacheFile = join(cacheDir, 'cache.json');
    writeFileSync(cacheFile, 'somebody’s notes');
    new ProjectCache(cacheDir).save();
    expect(readFileSync(`${cacheFile}.unreadable`, 'utf-8')).toBe(
      'somebody’s notes',
    );
    expect(() => JSON.parse(readFileSync(cacheFile, 'utf-8'))).not.toThrow();
  });
});
