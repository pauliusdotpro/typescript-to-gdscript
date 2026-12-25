import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import {
  chmodSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  lstatSync,
  writeFileSync,
} from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { writeFileAtomic } from '../../src/output/write-file.ts';
import { lockFile } from './lock-file.ts';

let dir: string;
let path: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'tstogd-write-'));
  path = join(dir, 'a.gd');
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('writeFileAtomic', () => {
  it('creates folders, replaces content and leaves no temp file', () => {
    writeFileAtomic(join(dir, 'x/y/b.gd'), 'one');
    writeFileAtomic(join(dir, 'x/y/b.gd'), 'two');
    expect(readFileSync(join(dir, 'x/y/b.gd'), 'utf-8')).toBe('two');
    expect(readdirSync(join(dir, 'x/y'))).toEqual(['b.gd']);
  });

  it('respects a read-only file', () => {
    writeFileSync(path, 'old');
    chmodSync(path, 0o444);
    expect(() => writeFileAtomic(path, 'new')).toThrow('read-only');
    expect(readFileSync(path, 'utf-8')).toBe('old');
    expect(readdirSync(dir)).toEqual(['a.gd']);
    chmodSync(path, 0o644);
  });

  // Windows has neither the bits nor, without extra rights, the links.
  it.if(process.platform !== 'win32')('keeps the mode and a symlink', () => {
    writeFileSync(path, 'old');
    chmodSync(path, 0o640);
    const link = join(dir, 'link.gd');
    symlinkSync(path, link);
    writeFileAtomic(link, 'new');
    expect(lstatSync(link).isSymbolicLink()).toBe(true);
    expect(readFileSync(path, 'utf-8')).toBe('new');
    expect(statSync(path).mode & 0o777).toBe(0o640);
  });

  // Only Windows stops others from replacing an open file.
  it.if(process.platform === 'win32')('fails on a locked file', async () => {
    writeFileSync(path, 'old');
    const release = await lockFile(path);
    try {
      expect(() => writeFileAtomic(path, 'new')).toThrow(/EPERM|EBUSY|EACCES/);
      expect(readdirSync(dir)).toEqual(['a.gd']);
    } finally {
      await release();
    }
    writeFileAtomic(path, 'new');
    expect(readFileSync(path, 'utf-8')).toBe('new');
  });

  it.if(process.platform === 'win32')('waits out a short lock', async () => {
    writeFileSync(path, 'old');
    // The holder lets go by itself: the write blocks this thread.
    const release = await lockFile(path, 100);
    writeFileAtomic(path, 'new');
    expect(readFileSync(path, 'utf-8')).toBe('new');
    await release();
  });
});
