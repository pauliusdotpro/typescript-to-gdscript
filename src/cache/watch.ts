import { existsSync, statSync } from 'fs';
import { watch as chokidarWatch, type FSWatcher } from 'chokidar';

export interface ProjectCacheOptions {
  /**
   * Watch `cache.json` for external writes and reload the in-memory
   * manifest when another process mutates it. Intended for long-lived
   * holders (the `watch` CLI) that run
   * alongside other writers. Self-writes via `save()` don't trigger a
   * reload — the current instance's own mtime is tracked and filtered.
   *
   * Default `false`. Leave off for short-lived callers (single
   * `convert` run) to avoid the small polling cost.
   */
  watch?: boolean;
  /**
   * Polling interval (ms) for the `watch` mode. Shorter = faster
   * cross-process propagation, higher CPU/IO. Defaults to 500ms —
   * imperceptible in interactive use and well under any human-scale
   * save-to-promote cycle.
   */
  watchInterval?: number;
}

/**
 * Start watching `cache.json` for external writes via chokidar.
 * Event-driven: no idle polling, instant cross-process propagation.
 *
 * Our writers use atomic tmp-and-rename, which on Windows can surface
 * as unlink+add rather than change. We subscribe to both events to
 * cover all platforms' atomic-rename quirks. Chokidar emits the
 * stats object alongside `change`/`add` when watching a single file,
 * so we can filter our own writes by comparing `mtimeMs` against
 * the one we recorded from our last `save()`.
 *
 * `interval` is the polling fallback cadence for filesystems without
 * native events (some network/docker mounts); ignored when native
 * watching is available.
 */
export function watchManifest(
  file: string,
  interval: number,
  isOwnMtime: (mtimeMs: number) => boolean,
  reload: (mtimeMs: number) => void,
): Pick<FSWatcher, 'close'> {
  // Snapshot the file's mtime at the moment we decide to watch. If an
  // external write lands BETWEEN chokidar.watch() being called and the
  // watcher reaching its `ready` state, the event is lost — chokidar
  // only emits changes it observed after setup. We reconcile on
  // `ready` by re-stating the file: if mtime has moved past the
  // snapshot, a write happened during the gap and we reload.
  let startupMtime: number | null = null;
  try {
    if (existsSync(file)) {
      startupMtime = statSync(file).mtimeMs;
    }
  } catch {
    /* best-effort */
  }

  const handler = (_path: string, stats?: import('fs').Stats): void => {
    // If chokidar didn't supply stats (rare on some platforms), fall
    // back to a fresh stat to get mtime.
    let mtimeMs = stats?.mtimeMs;
    if (mtimeMs === undefined) {
      try {
        mtimeMs = statSync(file).mtimeMs;
      } catch {
        return; /* file transiently gone during rename */
      }
    }
    // Our own `save()` just wrote this mtime — not an external event.
    if (isOwnMtime(mtimeMs)) return;
    reload(mtimeMs);
  };

  // On `ready`, reconcile: an external writer that landed before
  // chokidar armed its watch wouldn't have fired a `change` event,
  // so compare the live mtime to our startup snapshot. But ONLY
  // reload when the current mtime is something we don't already
  // account for: either matches `startupMtime` (no change during
  // gap) or matches `lastSelfWriteMtime` (our own save() landed
  // during the gap and we already mutated in-memory past it).
  const reconcile = (): void => {
    try {
      if (!existsSync(file)) return;
      const curr = statSync(file).mtimeMs;
      if (curr === startupMtime) return;
      if (isOwnMtime(curr)) return;
      reload(curr);
    } catch {
      /* best-effort */
    }
  };

  const open = (): FSWatcher => {
    let events = 0;
    const next = chokidarWatch(file, {
      persistent: false,
      ignoreInitial: true,
      interval,
    });
    const onEvent = (path: string, stats?: import('fs').Stats): void => {
      if (next !== watcher) return;
      handler(path, stats);
      if (++events < MAX_EVENTS) return;
      retired = next;
      watcher = open();
      watcher.once('ready', () => {
        reconcile();
        void next.close();
      });
    };
    next.on('change', onEvent);
    next.on('add', onEvent);
    return next;
  };

  let watcher = open();
  let retired: FSWatcher | undefined;
  watcher.on('ready', reconcile);
  return {
    close: async () => {
      await Promise.all([watcher.close(), retired?.close()]);
    },
  };
}

/**
 * chokidar 6 keeps another listener for a watched file each time the file is
 * replaced, which is how it is saved. Watching the folder instead would stop
 * for good when `npm ci` deletes that. So the watcher is replaced now and then.
 */
const MAX_EVENTS = 50;
