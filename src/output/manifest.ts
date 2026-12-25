/**
 * Which `.gd` files are tstogd's own. `.tstogd-manifest` lies in the output
 * folder and is committed with the `.gd` files, so ownership survives a fresh
 * clone, where the cache is gone. The cache can't answer this: it is local and
 * may be deleted at any time. A marker inside each `.gd` could, but would
 * change every output and copy along with a copied script.
 *
 * One JSON object per line. A line that isn't one is skipped and two lines
 * about the same file add up, which makes the file double as:
 * - a write-ahead log: the hash of a `.gd` is appended before the `.gd` is
 *   written, so a killed run leaves no file tstogd doesn't recognise;
 * - something Git can leave conflict markers in, or merge with `merge=union`.
 *
 * The name has no extension because Godot exports `.json` files with the game.
 */

import { appendFileSync, existsSync, rmSync, statSync } from 'fs';
import { isAbsolute, join, relative, resolve } from 'path';
import { createHash } from 'crypto';
import { FOLDS_CASE } from '../utils/path-key.ts';
import { readTextFile } from '../utils/text-file.ts';
import {
  assertWritable,
  describeFileError,
  withFileRetry,
  writeFileAtomic,
} from './write-file.ts';

export const OUTPUT_MANIFEST = '.tstogd-manifest';
/** The earlier JSON file, which Godot exported with the game. */
export const OLD_OUTPUT_MANIFEST = '.tstogd-manifest.json';

const FORMAT_VERSION = 2;
const HEADER =
  `# tstogd manifest ${FORMAT_VERSION}: the .gd files tstogd generated, so it never overwrites or deletes yours.\n` +
  '# Commit it together with them.\n';

export interface OutputEntry {
  /** Absolute path of the `.ts` the file was generated from. */
  tsPath: string;
  /** The class the `.ts` declared, to recognise it after a rename. */
  className?: string;
  tsHash: string;
  gdHash: string;
}

interface StoredEntry {
  source: string;
  class?: string;
  ts: string;
  /** Every hash that counts as ours, the current one last. */
  gd: string[];
}

interface Item {
  /** Path below the output folder, forward slashes, in its real case. */
  rel: string;
  stored: StoredEntry;
}

/** Hash of a text without its line endings, which Git may have rewritten. */
export function hashText(text: string): string {
  return createHash('sha256')
    .update(toLf(text.replace(/^\uFEFF/, '')))
    .digest('hex')
    .slice(0, 16);
}

export function toLf(text: string): string {
  return text.replace(/\r\n/g, '\n');
}

/** Whether `text` has a merge conflict Git left in it. */
export function hasConflictMarkers(text: string): boolean {
  return /^<{7}(?: |\r?$)[^]*^={7}\r?$[^]*^>{7}(?: |\r?$)/m.test(text);
}

function keyOf(rel: string): string {
  return FOLDS_CASE ? rel.toLowerCase() : rel;
}

/** Only `.gd` files inside the output folder can be ours. */
function isOwnPath(rel: string): boolean {
  return (
    rel.endsWith('.gd') &&
    !isAbsolute(rel) &&
    !/^[A-Za-z]:/.test(rel) &&
    !rel.split(/[\\/]/).includes('..')
  );
}

export class OutputManifest {
  readonly path: string;
  readonly gdDir: string;
  private readonly oldPath: string;
  private items = new Map<string, Item>();
  /** Changes since the last save; `null` is a removal. */
  private changes = new Map<string, Item | null>();
  /** mtime and size of the file `items` came from. */
  private stamp: string | null = null;
  /** The file isn't as `save` writes it: appended to, conflicted or old. */
  private untidy = false;

  constructor(gdDir: string) {
    this.gdDir = resolve(gdDir);
    this.path = join(this.gdDir, OUTPUT_MANIFEST);
    this.oldPath = join(this.gdDir, OLD_OUTPUT_MANIFEST);
    this.refresh();
  }

  /** Whether the project already has a manifest on disk. */
  exists(): boolean {
    return existsSync(this.path) || existsSync(this.oldPath);
  }

  /** Take over what another process or a `git checkout` wrote. */
  refresh(): void {
    const stamp = this.currentStamp();
    if (stamp !== null && stamp === this.stamp) return;
    this.items = this.read();
    this.stamp = stamp;
    this.applyChanges();
  }

  get(gdPath: string): OutputEntry | undefined {
    const item = this.items.get(this.key(gdPath));
    return item && this.toEntry(item);
  }

  /** Whether `content` is something tstogd wrote, or was about to write, to `gdPath`. */
  wrote(gdPath: string, content: string): boolean {
    const item = this.items.get(this.key(gdPath));
    return item !== undefined && item.stored.gd.includes(hashText(content));
  }

  /** Whether `content` is what the last conversion gave for `gdPath`. */
  isCurrent(gdPath: string, content: string): boolean {
    return this.get(gdPath)?.gdHash === hashText(content);
  }

  /** `gdPath` holds the output of `entry`, and nothing else counts any more. */
  set(gdPath: string, entry: OutputEntry): void {
    const item = this.toItem(gdPath, entry);
    if (!item) return;
    const current = this.items.get(keyOf(item.rel));
    if (JSON.stringify(current) === JSON.stringify(item)) return;
    this.change(keyOf(item.rel), item);
  }

  /**
   * Record on disk that `gdPath` is about to be written, so the file is known
   * as tstogd's even if the process ends right after. What it holds until
   * then stays known, too. Throws when it can't be recorded.
   */
  announce(gdPath: string, entry: OutputEntry): void {
    const item = this.toItem(gdPath, entry);
    if (!item) return;
    try {
      if (existsSync(this.path)) {
        assertWritable(this.path);
        this.refresh();
      }
      if (existsSync(this.oldPath) || !existsSync(this.path)) this.write();
      // On a line of its own, even after one that was cut off.
      withFileRetry(() => appendFileSync(this.path, `\n${toLine(item)}\n`));
    } catch (err) {
      throw new Error(
        `${this.path} can't be updated: ${describeFileError(err)}`,
        {
          cause: err,
        },
      );
    }
    this.stamp = this.currentStamp();
    this.untidy = true;
    const known = this.items.get(keyOf(item.rel));
    this.items.set(keyOf(item.rel), known ? merge(known, item) : item);
  }

  delete(gdPath: string): void {
    const key = this.key(gdPath);
    if (this.items.has(key)) this.change(key, null);
  }

  entries(): Array<{ gdPath: string; entry: OutputEntry }> {
    return [...this.items.values()].map((item) => ({
      gdPath: join(this.gdDir, item.rel),
      entry: this.toEntry(item),
    }));
  }

  /** Write the changes on top of what is on disk now. */
  save(): void {
    if (this.changes.size === 0 && !this.untidy) return;
    this.refresh();
    this.write();
  }

  private write(): void {
    // An empty line between two entries, so Git merges changes to scripts
    // that are next to each other here.
    const text = [...this.items.values()]
      .sort((a, b) => (a.rel < b.rel ? -1 : 1))
      .map((item) => `\n${toLine(item)}\n`)
      .join('');
    writeFileAtomic(this.path, HEADER + text);
    rmSync(this.oldPath, { force: true });
    this.changes.clear();
    this.untidy = false;
    this.stamp = this.currentStamp();
  }

  private change(key: string, item: Item | null): void {
    this.changes.set(key, item);
    this.applyChanges();
  }

  private applyChanges(): void {
    for (const [key, item] of this.changes) {
      if (item) this.items.set(key, item);
      else this.items.delete(key);
    }
  }

  private rel(gdPath: string): string {
    return relative(this.gdDir, resolve(gdPath)).replace(/\\/g, '/');
  }

  private key(gdPath: string): string {
    return keyOf(this.rel(gdPath));
  }

  private toItem(gdPath: string, entry: OutputEntry): Item | undefined {
    const rel = this.rel(gdPath);
    if (!isOwnPath(rel)) return undefined;
    return {
      rel,
      stored: {
        source: relative(this.gdDir, entry.tsPath).replace(/\\/g, '/'),
        ...(entry.className ? { class: entry.className } : {}),
        ts: entry.tsHash,
        gd: [entry.gdHash],
      },
    };
  }

  private toEntry({ stored }: Item): OutputEntry {
    return {
      tsPath: resolve(this.gdDir, stored.source),
      className: stored.class,
      tsHash: stored.ts,
      gdHash: stored.gd.at(-1)!,
    };
  }

  private currentStamp(): string | null {
    const stamps = [this.path, this.oldPath].map((path) => {
      try {
        const { mtimeMs, size } = statSync(path);
        return `${mtimeMs}:${size}`;
      } catch {
        return null;
      }
    });
    return stamps.some((stamp) => stamp !== null) ? stamps.join(' ') : null;
  }

  private read(): Map<string, Item> {
    this.untidy = false;
    const items = new Map<string, Item>();
    const add = (rel: unknown, value: unknown): void => {
      const item = parseItem(rel, value);
      if (!item) return;
      const known = items.get(keyOf(item.rel));
      if (known) this.untidy = true;
      items.set(keyOf(item.rel), known ? merge(known, item) : item);
    };

    if (existsSync(this.oldPath)) {
      this.untidy = true;
      const text = readTextFile(this.oldPath);
      this.checkVersion(/^\s*"version": (\d+)/m.exec(text)?.[1], this.oldPath);
      for (const line of text.split('\n')) {
        const match = /^\s*("(?:[^"\\]|\\.)*")\s*:\s*(\{.*\}),?\s*$/.exec(line);
        if (match) add(parseJson(match[1]), parseJson(match[2]));
      }
    }
    if (existsSync(this.path)) {
      const text = readTextFile(this.path);
      this.checkVersion(/^# tstogd manifest (\d+)/m.exec(text)?.[1], this.path);
      for (const line of text.split('\n')) {
        if (line.startsWith('{')) {
          const value = parseJson(line) as { file?: unknown } | undefined;
          if (value === undefined) this.untidy = true;
          else add(value.file, value);
        } else if (line.trim() !== '' && !line.startsWith('#')) {
          this.untidy = true;
        }
      }
    }
    return items;
  }

  private checkVersion(version: string | undefined, path: string): void {
    if (Number(version ?? 0) > FORMAT_VERSION) {
      throw new Error(
        `${path} was written by a newer version of tstogd. Update typescript-to-gdscript.`,
      );
    }
  }
}

function toLine({ rel, stored }: Item): string {
  const { gd, ...rest } = stored;
  return JSON.stringify({
    file: rel,
    ...rest,
    gd: gd.length === 1 ? gd[0] : gd,
  });
}

/** Two lines about one file: the later one, but both sides' hashes count. */
function merge(first: Item, second: Item): Item {
  const own = second.stored.gd;
  const older = first.stored.gd.filter((hash) => !own.includes(hash));
  return {
    rel: second.rel,
    stored: { ...second.stored, gd: [...older, ...own] },
  };
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined; // half a line, or no entry at all
  }
}

function parseItem(rel: unknown, value: unknown): Item | undefined {
  const {
    source,
    class: className,
    ts,
    gd,
  } = (value ?? {}) as Partial<Record<keyof StoredEntry, unknown>>;
  const hashes = (Array.isArray(gd) ? gd : [gd]) as unknown[];
  if (
    typeof rel !== 'string' ||
    !isOwnPath(rel) ||
    typeof source !== 'string' ||
    typeof ts !== 'string' ||
    hashes.length === 0 ||
    !hashes.every((hash) => typeof hash === 'string')
  ) {
    return undefined;
  }
  return {
    rel,
    stored: {
      source,
      ...(typeof className === 'string' ? { class: className } : {}),
      ts,
      gd: hashes,
    },
  };
}
