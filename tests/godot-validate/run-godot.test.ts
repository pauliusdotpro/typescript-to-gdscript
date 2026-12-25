import { describe, expect, it } from 'bun:test';
import { spawn } from 'child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import {
  createLimiter,
  descendants,
  godotExecutable,
  killTree,
  runGodot,
} from '../../src/godot-validate/run-godot.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

describe('createLimiter', () => {
  it('runs at most `max` tasks at a time and all of them in the end', async () => {
    const limit = createLimiter(2);
    let active = 0;
    let peak = 0;
    let done = 0;
    await Promise.all(
      Array.from({ length: 7 }, () =>
        limit(async () => {
          peak = Math.max(peak, ++active);
          await sleep(5);
          active--;
          done++;
        }),
      ),
    );
    expect({ peak, done }).toEqual({ peak: 2, done: 7 });
  });

  it('gives the slot back when a task fails', async () => {
    const limit = createLimiter(1);
    await expect(limit(() => Promise.reject(new Error('x')))).rejects.toThrow(
      'x',
    );
    expect(await limit(() => Promise.resolve(1))).toBe(1);
  });

  it('drops an aborted task from the queue without starting it', async () => {
    const limit = createLimiter(1);
    let release = () => {};
    const first = limit(() => new Promise<void>((r) => (release = r)));
    const ctrl = new AbortController();
    let started = false;
    const second = limit(async () => {
      started = true;
    }, ctrl.signal);
    ctrl.abort();
    await expect(second).rejects.toThrow();
    release();
    await first;
    expect(await limit(() => Promise.resolve('next'))).toBe('next');
    expect(started).toBe(false);
  });
});

describe('killTree', () => {
  // Like Godot's `_console.exe`: the process we start only starts another.
  it('kills what the started process started', async () => {
    const sleeper = `setTimeout(() => {}, 60000)`;
    const child = spawn(
      'node',
      [
        '-e',
        `const c = require('child_process').spawn(process.execPath, ['-e', ${JSON.stringify(sleeper)}]);
         console.log(c.pid); ${sleeper}`,
      ],
      { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true },
    );
    const grandchild = await new Promise<number>((r) =>
      child.stdout.once('data', (d) => r(Number(String(d)))),
    );
    expect(isAlive(grandchild)).toBe(true);
    await killTree(child);
    for (let i = 0; i < 100 && isAlive(grandchild); i++) await sleep(50);
    expect(isAlive(grandchild)).toBe(false);
  });

  it('finds descendants in a process table', () => {
    const table = '  10 1\n  11 10\n  12 11\n  13 1\n';
    expect(descendants(10, table)).toEqual([11, 12]);
  });
});

describe('runGodot', () => {
  it('says so when the program does not exist', async () => {
    const run = await runGodot(join(tmpdir(), 'no-such-godot.exe'), [], {
      timeoutMs: 1000,
    });
    expect(run.notStarted).toBe(true);
    expect(run.failure).toContain('could not be started');
  });

  it('rejects at once for an aborted signal', async () => {
    const ctrl = new AbortController();
    ctrl.abort();
    await expect(
      runGodot('godot', [], { timeoutMs: 1000, signal: ctrl.signal }),
    ).rejects.toThrow();
  });
});

describe('godotExecutable on Windows', () => {
  it('replaces the console wrapper with the program it starts', () => {
    const dir = mkdtempSync(join(tmpdir(), 'tstogd-exe-'));
    try {
      const real = join(dir, 'Godot_v4.8-stable_win64.exe');
      const wrapper = join(dir, 'Godot_v4.8-stable_win64_console.exe');
      writeFileSync(wrapper, '');
      expect(godotExecutable(wrapper, 'win32')).toBe(wrapper);
      writeFileSync(real, '');
      expect(godotExecutable(wrapper, 'win32')).toBe(real);
      expect(godotExecutable(wrapper, 'linux')).toBe(wrapper);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  // Windows looks for a bare name in the current folder first.
  it.if(process.platform === 'win32')(
    'finds a bare name on PATH only, not in the current folder',
    () => {
      const dir = mkdtempSync(join(tmpdir(), 'tstogd-exe-'));
      const saved = { path: process.env.PATH, cwd: process.cwd() };
      try {
        const project = join(dir, 'project');
        const bin = join(dir, 'bin');
        for (const d of [project, bin]) {
          mkdirSync(d);
          writeFileSync(join(d, 'godot.exe'), '');
        }
        process.chdir(project);
        process.env.PATH = join(dir, 'empty');
        expect(godotExecutable('godot')).toBeUndefined();
        process.env.PATH = bin;
        expect(godotExecutable('godot')).toBe(join(bin, 'godot.exe'));
      } finally {
        process.chdir(saved.cwd);
        process.env.PATH = saved.path;
        rmSync(dir, { recursive: true, force: true });
      }
    },
  );
});
