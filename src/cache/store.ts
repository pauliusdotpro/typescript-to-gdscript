/**
 * Holds the cache manifest in memory and keeps it in step with `cache.json`:
 * atomic saves, reloads when another process saved, and `clear`.
 */

import {
  existsSync,
  mkdirSync,
  openSync,
  readSync,
  closeSync,
  rmSync,
  rmdirSync,
  readdirSync,
  renameSync,
  statSync,
  writeFileSync,
} from 'fs';
import * as fsp from 'fs/promises';
import { randomUUID } from 'crypto';
import { join, basename } from 'path';
import type { FSWatcher } from 'chokidar';
import { readTextFile } from '../utils/text-file.ts';
import {
  OLD_COPY_NAME,
  cacheVersion,
  emptyManifest,
  isCacheManifest,
  removeFiles,
  type CacheManifest,
  type Section,
} from './manifest.ts';
import { watchManifest, type ProjectCacheOptions } from './watch.ts';

export class ManifestStore {
  protected cacheDir: string;
  private cacheFile: string;
  protected data: CacheManifest;

  /**
   * mtime in ms of the last `save()` we issued. The chokidar handler
   * compares incoming mtimes against this to decide whether a change
   * notification corresponds to our own write (ignored) or an external
   * one (reload).
   */
  private lastSelfWriteMtime: number | null = null;
  /** The chokidar watcher, kept so `close()` can tear it down. */
  private fileWatcher: Pick<FSWatcher, 'close'> | null = null;
  /**
   * Serialization chain for async saves. Each `saveAsync()` call
   * captures a snapshot of `this.data` synchronously, then queues its
   * I/O behind whatever async save is currently in flight. Ensures:
   *   - no two saves race on the rename step;
   *   - newest in-memory state always ends up on disk (FIFO ordering).
   */
  private saveChain: Promise<void> = Promise.resolve();
  /**
   * Monotonic counter that disambiguates tmp file names when saves
   * land within the same millisecond (Date.now() granularity).
   */
  private saveCounter = 0;
  /** Set by `load()` when it rejected the on-disk manifest; see `discardStaleFiles`. */
  private needsPersist = false;
  /** `load()` found a `cache.json` that isn't JSON. */
  private unreadable = false;
  /** Names this instance in the manifests it saves. */
  private readonly writerId = randomUUID();
  /**
   * Entries changed here and not on disk yet, with the change's number. A
   * reload keeps them: what another process saved doesn't have them.
   */
  private unsaved = new Map<
    string,
    { section: Section; key: string; at: number }
  >();
  private changeCounter = 0;

  constructor(cacheDir: string, options?: ProjectCacheOptions) {
    this.cacheDir = cacheDir;
    this.cacheFile = join(cacheDir, 'cache.json');
    this.data = this.load();
    this.discardStaleFiles(options?.watch === true);
    // NB: do NOT seed `lastSelfWriteMtime` from the existing file's mtime.
    // Only our own `save()` should set that field — otherwise an external
    // writer that happens to land at the same filesystem mtime as the
    // file already had at construction time would be misclassified as
    // our own write and ignored.
    if (options?.watch) {
      this.startWatching(options.watchInterval ?? 500);
    }
  }

  private startWatching(interval: number): void {
    this.fileWatcher = watchManifest(
      this.cacheFile,
      interval,
      (mtimeMs) => mtimeMs === this.lastSelfWriteMtime,
      (mtimeMs) => this.reload(mtimeMs),
    );
  }

  private reload(mtimeMs: number): void {
    if (this.isOwnWrite()) {
      this.lastSelfWriteMtime = mtimeMs;
      return;
    }
    try {
      const own = this.data;
      this.data = this.load();
      this.keepUnsaved(own);
      // Reloading never repairs the file on disk — that is the
      // constructor's job (see `discardStaleFiles`). Writing from here
      // would make two holders on different package versions rewrite
      // each other's manifest forever, each one's save waking the other.
      this.needsPersist = false;
      this.lastSelfWriteMtime = mtimeMs;
    } catch {
      // Partial/corrupt read during another writer's tmp→rename;
      // a subsequent event will pick up the finished file.
    }
  }

  /**
   * Stop watching `cache.json`. Idempotent. Safe to call even when
   * `watch` mode was never enabled. Long-lived holders should call
   * this on graceful shutdown so chokidar's handles are released.
   * Returns a promise that resolves once the watcher has closed —
   * callers that care about determinism (tests, tear-down paths)
   * should await it; fire-and-forget is fine for process exit.
   */
  async close(): Promise<void> {
    if (this.fileWatcher) {
      const w = this.fileWatcher;
      this.fileWatcher = null;
      try {
        await w.close();
      } catch {
        /* best-effort */
      }
    }
  }

  /**
   * Whether the manifest on disk is the one this instance saved. The mtime
   * filter alone misses a save whose event arrives before `saveAsync` got to
   * read the mtime back. Only the start of the file is read: `writer` is
   * near the top, and the rest can be megabytes.
   */
  private isOwnWrite(): boolean {
    let fd: number | undefined;
    try {
      fd = openSync(this.cacheFile, 'r');
      const head = Buffer.alloc(256);
      const length = readSync(fd, head, 0, head.length, 0);
      return head
        .toString('utf-8', 0, length)
        .includes(`"writer": "${this.writerId}"`);
    } catch {
      return false;
    } finally {
      if (fd !== undefined) closeSync(fd);
    }
  }

  protected markChanged(section: Section, key: string): void {
    this.unsaved.set(`${section}\0${key}`, {
      section,
      key,
      at: ++this.changeCounter,
    });
  }

  /** Everything up to change number `upTo` has reached the disk. */
  private markSaved(upTo: number): void {
    for (const [id, change] of this.unsaved) {
      if (change.at <= upTo) this.unsaved.delete(id);
    }
  }

  /** Put the entries of `own` that aren't on disk yet back over a reload. */
  private keepUnsaved(own: CacheManifest): void {
    for (const { section, key } of this.unsaved.values()) {
      const target = this.data[section] as Record<string, unknown>;
      const entry = (own[section] as Record<string, unknown>)[key];
      if (entry === undefined) delete target[key];
      else target[key] = entry;
    }
  }

  private captureCurrentMtime(): void {
    try {
      if (existsSync(this.cacheFile)) {
        this.lastSelfWriteMtime = statSync(this.cacheFile).mtimeMs;
      }
    } catch {
      /* best-effort */
    }
  }

  /**
   * Read the manifest, or produce an empty one when the file is unusable.
   *
   * Touches nothing on disk. This also runs from the watch `reload()`
   * closure, where a read can catch another process mid-write — acting on
   * that signal would turn a transient failure into real data loss.
   * Repair is the constructor's job; see `discardStaleFiles`.
   */
  private load(): CacheManifest {
    if (existsSync(this.cacheFile)) {
      let data: unknown;
      try {
        data = JSON.parse(readTextFile(this.cacheFile));
      } catch {
        // Corrupted cache; start fresh in memory only. A stably-broken
        // file and a read that caught another writer mid-rename look
        // identical here, so the file isn't touched — a later save replaces it (see `setAsideUnreadable`), and nothing
        // healthy is destroyed.
        this.unreadable = true;
        return emptyManifest();
      }
      if (!isCacheManifest(data)) {
        throw new Error(
          `${this.cacheFile} was not written by tstogd, so its folder can't be the cache directory. ` +
            'Set "cacheDir" in tstogd.json to a folder of its own.',
        );
      }
      // A section missing from a hand-trimmed file would crash later reads.
      const version = cacheVersion();
      if (data.version === version) {
        return { ...emptyManifest(), ...data };
      }
      console.log(
        `[cache] Version changed (${data.version} → ${version}), clearing cache.`,
      );
      this.needsPersist = true;
      const knownOutputs = { ...data.knownOutputs };
      for (const [tsKey, entry] of Object.entries(data.tsToGd ?? {})) {
        if (typeof entry?.gdHash === 'string') {
          knownOutputs[tsKey] = entry.gdHash;
        }
      }
      return { ...emptyManifest(), knownOutputs };
    }
    return emptyManifest();
  }

  /**
   * Finish what `load()` deliberately left undone: when the manifest on
   * disk came from another package version, drop the files it left behind
   * and write the empty replacement. `load()` can't do this itself — on
   * the constructor path `this.data` isn't assigned while it runs.
   *
   * Constructor-only, on purpose. `load()` also runs from the watch reload
   * path, and repairing from there makes two holders on different versions
   * overwrite each other forever. Leaving it to the next construction
   * costs nothing: the mismatch is still there when that process starts.
   *
   * `preferAsync` keeps the write off the caller's thread for long-lived
   * hosts, which have other things to do.
   */
  private discardStaleFiles(preferAsync: boolean): void {
    if (!this.needsPersist) return;
    this.needsPersist = false;
    this.clearFiles();
    // A failed write leaves the stale file in place; the next process to
    // construct a cache sees the same mismatch and retries the repair.
    if (preferAsync) void this.saveAsync();
    else this.save();
  }

  /**
   * Write cache manifest to disk atomically (`.tmp` + `rename`) so concurrent
   * readers (`map-trace`, `open-editor`) never observe a partially-written file, and
   * concurrent writers (`watch` + `convert`) can't corrupt each other.
   * Last-writer-wins for entry contents — that's safe because the cache is
   * idempotent (both writers compute the same result from the same input).
   */
  save(): void {
    mkdirSync(this.cacheDir, { recursive: true });
    this.hideFromGodot();
    this.setAsideUnreadable();
    const saved = this.changeCounter;
    const json = this.serialize();
    const tmpFile = this.nextTmpFile();
    writeFileSync(tmpFile, json);
    let landed = true;
    try {
      renameSync(tmpFile, this.cacheFile);
    } catch {
      // Last resort: direct write (not atomic but preserves previous
      // semantics). Write from the in-memory `json` — reading `tmpFile`
      // back here cannot work, it was just removed.
      try {
        rmSync(tmpFile, { force: true });
        writeFileSync(this.cacheFile, json);
      } catch {
        landed = false; /* give up */
      }
    }
    if (landed) this.markSaved(saved);
    // Record our write's mtime so the watch listener (if any) ignores
    // the notification we just triggered — only genuine external edits
    // should cause a reload.
    this.captureCurrentMtime();
  }

  /**
   * Asynchronous counterpart to `save()`. Same atomic-rename semantics,
   * same self-mtime tracking for the chokidar watch filter — but every
   * disk touch goes through `fs/promises`, so long-lived hosts like
   * `watch` don't stall
   * the main thread while cache.json is being serialized + written.
   *
   * Concurrent calls are serialized via an internal promise chain:
   * each call grabs a synchronous JSON snapshot of the current state
   * up-front, then queues its I/O behind any in-flight save. Last-
   * queued write wins on disk; no renames race.
   */
  saveAsync(): Promise<void> {
    // Snapshot in-memory state NOW, before yielding control. Any
    // mutations between this call and when our I/O actually runs
    // belong to a later `saveAsync()` — not ours.
    this.setAsideUnreadable();
    const saved = this.changeCounter;
    const json = this.serialize();
    const tmpFile = this.nextTmpFile();
    const run = this.saveChain.then(() =>
      this.doSaveAsync(json, tmpFile, saved),
    );
    // Keep the chain alive even if our run rejects — next call
    // shouldn't inherit the failure (it'll write its own snapshot).
    this.saveChain = run.catch(() => {});
    return run;
  }

  /**
   * Before the first save over a `cache.json` that wasn't JSON: keep it as
   * `cache.json.unreadable`, since it may be somebody else's file. One that
   * reads fine by now was only caught mid-write.
   */
  private setAsideUnreadable(): void {
    if (!this.unreadable) return;
    this.unreadable = false;
    try {
      JSON.parse(readTextFile(this.cacheFile));
    } catch {
      const aside = `${this.cacheFile}.unreadable`;
      try {
        if (!existsSync(aside)) renameSync(this.cacheFile, aside);
      } catch {
        /* gone, or locked */
      }
    }
  }

  /**
   * Keep the folder out of Godot's file list. `.gdignore` hides all that is
   * in it, so not one with other files.
   */
  private hideFromGodot(): void {
    if (existsSync(join(this.cacheDir, '.gdignore'))) return;
    const own = basename(this.cacheFile);
    const isShared = readdirSync(this.cacheDir).some(
      (name) => !name.startsWith('.') && !name.startsWith(own),
    );
    if (!isShared) writeFileSync(join(this.cacheDir, '.gdignore'), '');
  }

  /** The manifest as it goes to disk, `writer` first; see `isOwnWrite`. */
  private serialize(): string {
    const manifest = { version: '', writer: '' };
    Object.assign(manifest, this.data, { writer: this.writerId });
    return JSON.stringify(manifest, null, 2);
  }

  private nextTmpFile(): string {
    // `pid` + `Date.now()` + monotonic counter guarantees uniqueness
    // within a single ProjectCache instance. The 8-char random suffix
    // covers the (rare) case of two independent `ProjectCache`
    // instances for the same `cacheDir` saving in the same
    // millisecond — each has its own counter starting at 0, so pid
    // + ms + counter would collide. randomUUID gives a per-write
    // cryptographic disambiguator so no two tmp paths ever clash.
    this.saveCounter = (this.saveCounter + 1) >>> 0;
    const rnd = randomUUID().replace(/-/g, '').slice(0, 8);
    return `${this.cacheFile}.tmp-${process.pid}-${Date.now()}-${this.saveCounter}-${rnd}`;
  }

  private async doSaveAsync(
    json: string,
    tmpFile: string,
    saved: number,
  ): Promise<void> {
    await fsp.mkdir(this.cacheDir, { recursive: true });
    this.hideFromGodot();
    await fsp.writeFile(tmpFile, json);
    let landed = true;
    try {
      await fsp.rename(tmpFile, this.cacheFile);
    } catch {
      // Last resort: non-atomic copy. Preserves save()'s behavior.
      try {
        await fsp.rm(tmpFile, { force: true });
        await fsp.writeFile(this.cacheFile, json);
      } catch {
        landed = false; /* give up */
      }
    }
    if (landed) this.markSaved(saved);
    // Capture mtime via the same promise chain — no `statSync` here,
    // since that would block the event loop we're specifically trying
    // to keep free.
    try {
      const stat = await fsp.stat(this.cacheFile);
      this.lastSelfWriteMtime = stat.mtimeMs;
    } catch {
      /* best-effort */
    }
  }

  /**
   * Clear every cache entry and persist the empty manifest.
   *
   * The manifest is REPLACED rather than deleted, and the cache directory
   * stays. Deleting it defeats both things this method exists for:
   *   - long-lived holders (`watch`) watch `cache.json` for
   *     `change`/`add` only, so an unlink leaves their in-memory manifest
   *     intact and their next `save()` writes every entry straight back;
   *   - Windows can't remove a directory that holds an open file at all,
   *     which is what made `clear-cache` fail with an IDE running.
   * Replacing in place also keeps `.gdignore` on disk, so a `cacheDir`
   * placed inside the Godot project is never briefly visible to the
   * engine's scanner.
   */
  clear(options?: { force?: boolean }): void {
    this.data = emptyManifest();
    this.unsaved.clear();
    // Reset before the write, not after: `save()` records its own mtime
    // only when the file ends up on disk, so a write that fails outright
    // would otherwise leave a previous save's mtime here and let the
    // watch filter mistake a later external write for our own.
    this.lastSelfWriteMtime = null;
    // Nothing on disk to reset — don't create a cache directory as a
    // side effect of clearing one that was never there.
    if (!existsSync(this.cacheDir)) return;
    this.clearFiles(options?.force === true);
    this.save();
  }

  /**
   * Delete the files this cache made, by their names: the `.gd` copies older
   * versions kept and, with `force`, `cache.json.tmp-*`. Nothing else in the folder is touched:
   * `cacheDir` may be a folder the user keeps other things in.
   *
   * A tmp file is not a leftover to sweep but another process's save between
   * its write and its rename. Deleting one makes that rename fail into the
   * non-atomic fallback, which writes the holder's full manifest back over
   * the file we just cleared. One orphaned by a crash looks the same, so
   * `force` leaves that judgement to the caller.
   */
  private clearFiles(force = false): void {
    if (force) {
      const prefix = `${basename(this.cacheFile)}.tmp-`;
      removeFiles(this.cacheDir, (name) => name.startsWith(prefix));
    }
    const copies = join(this.cacheDir, 'gd-output');
    removeFiles(copies, (name) => OLD_COPY_NAME.test(name));
    try {
      const left = readdirSync(copies);
      if (left.join() === '.gdignore') rmSync(join(copies, '.gdignore'));
      rmdirSync(copies); // fails unless empty
    } catch {
      /* absent, or something else is in there */
    }
  }

  protected normKey(absPath: string): string {
    return absPath.replace(/\\/g, '/');
  }
}
