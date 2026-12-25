import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { execFileSync } from 'child_process';
import {
  appendFileSync,
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import {
  hasConflictMarkers,
  hashText,
  OLD_OUTPUT_MANIFEST,
  OUTPUT_MANIFEST,
  OutputManifest,
} from '../../src/output/manifest.ts';

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'tstogd-manifest-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const open = (): OutputManifest => new OutputManifest(join(dir, 'gd'));
const gd = (name: string): string => join(dir, 'gd', `${name}.gd`);
const file = (): string => join(dir, 'gd', OUTPUT_MANIFEST);
const text = (): string => readFileSync(file(), 'utf-8');
const entry = (name: string, code: string) => ({
  tsPath: join(dir, 'src', `${name}.ts`),
  className: name.toUpperCase(),
  tsHash: hashText(`ts of ${code}`),
  gdHash: hashText(code),
});

function save(...names: string[]): OutputManifest {
  const manifest = open();
  for (const name of names) manifest.set(gd(name), entry(name, name));
  manifest.save();
  return manifest;
}

describe('OutputManifest', () => {
  it('has a line per file, sorted, whatever the order', () => {
    save('b', 'sub/c', 'a');
    const files = text()
      .split('\n')
      .filter((line) => line.startsWith('{'))
      .map((line) => JSON.parse(line).file);
    expect(files).toEqual(['a.gd', 'b.gd', 'sub/c.gd']);
    const before = text();
    save('sub/c', 'a');
    expect(text()).toBe(before);
  });

  it('knows a file by its old and new content from the announcement on', () => {
    save('a');
    // The process ends after either step: nothing is saved.
    open().announce(gd('a'), entry('a', 'new'));
    open().announce(gd('b'), entry('b', 'b'));
    const next = open();
    expect(next.wrote(gd('a'), 'a')).toBe(true);
    expect(next.wrote(gd('a'), 'new')).toBe(true);
    expect(next.isCurrent(gd('a'), 'a')).toBe(false);
    expect(next.wrote(gd('b'), 'b')).toBe(true);

    next.set(gd('a'), entry('a', 'new'));
    next.save();
    expect(open().wrote(gd('a'), 'a')).toBe(false);
    expect(open().wrote(gd('a'), 'new')).toBe(true);
    expect(text().match(/"file":"a\.gd"/g)).toHaveLength(1);
  });

  it('goes on after a line that was cut off', () => {
    save('a');
    appendFileSync(file(), '\n{"file":"b.gd","sour');
    open().announce(gd('c'), entry('c', 'c'));
    const next = open();
    expect(next.entries().map(({ gdPath }) => gdPath)).toEqual([
      gd('a'),
      gd('c'),
    ]);
    next.save();
    expect(text()).not.toContain('b.gd');
  });

  it('refuses the announcement when it cannot be recorded', () => {
    save('a');
    chmodSync(file(), 0o444);
    expect(() => open().announce(gd('a'), entry('a', 'new'))).toThrow(
      'the file is read-only',
    );
    chmodSync(file(), 0o644);
  });

  it('keeps the hashes of both sides of a merge until the file is rewritten', () => {
    save('a', 'b');
    const lines = text().split('\n');
    const at = lines.findIndex((line) => line.includes('"a.gd"'));
    const theirs = lines[at].replace(hashText('a'), hashText('theirs'));
    lines.splice(at, 1, '<<<<<<< x', lines[at], '=======', theirs, '>>>>>>> y');
    writeFileSync(file(), lines.join('\r\n'));

    // Saved while the conflict in the .ts still stands.
    save('b');
    expect(text()).not.toContain('<<<');
    for (const code of ['a', 'theirs']) {
      expect(open().wrote(gd('a'), code)).toBe(true);
    }
    save('a');
    expect(open().wrote(gd('a'), 'theirs')).toBe(false);
  });

  it('merges in Git when neighbouring scripts changed', () => {
    const git = (...args: string[]): string =>
      execFileSync(
        'git',
        ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args],
        {
          cwd: join(dir, 'gd'),
          encoding: 'utf-8',
          stdio: 'pipe',
        },
      );
    const commit = (names: string[], message: string): void => {
      const manifest = open();
      for (const name of names) {
        manifest.set(gd(name), entry(name, `${message} ${name}`));
      }
      manifest.save();
      git('add', '-A');
      git('commit', '-qm', message);
    };
    save('a', 'b', 'c', 'e');
    git('init', '-q', '-b', 'main');
    commit(['a', 'b', 'c', 'e'], 'base');
    git('checkout', '-qb', 'other');
    commit(['b', 'd'], 'theirs');
    git('checkout', '-q', 'main');
    commit(['a', 'c'], 'ours');
    git('merge', '-q', 'other');
    const merged = open();
    for (const [name, message] of [
      ['a', 'ours'],
      ['b', 'theirs'],
      ['c', 'ours'],
      ['d', 'theirs'],
      ['e', 'base'],
    ]) {
      expect(merged.isCurrent(gd(name), `${message} ${name}`)).toBe(true);
    }
  });

  it('takes over the JSON file it had before', () => {
    mkdirSync(join(dir, 'gd'));
    const old = join(dir, 'gd', OLD_OUTPUT_MANIFEST);
    const line = (hash: string): string =>
      `    "a.gd": {"source":"../src/a.ts","class":"A","ts":"0","gd":"${hash}"}`;
    writeFileSync(
      old,
      `{\n  "version": 1,\n  "files": {\n<<<<<<< x\n${line(hashText('a'))},\n=======\n${line(hashText('b'))},\n>>>>>>> y\n  }\n}\n`,
    );
    const manifest = open();
    expect(manifest.exists()).toBe(true);
    expect(manifest.wrote(gd('a'), 'a')).toBe(true);
    expect(manifest.wrote(gd('a'), 'b')).toBe(true);
    manifest.save();
    expect(existsSync(old)).toBe(false);
    expect(open().get(gd('a'))?.tsPath).toBe(join(dir, 'src', 'a.ts'));
  });

  it('stops at one of a newer version', () => {
    save('a');
    writeFileSync(file(), text().replace('manifest 2', 'manifest 3'));
    expect(open).toThrow('newer version of tstogd');
  });

  it('takes no path out of its folder', () => {
    save('a');
    const line = JSON.parse(
      text()
        .split('\n')
        .find((l) => l.startsWith('{'))!,
    );
    for (const name of [
      '../x.gd',
      '..\\x.gd',
      'a/../../x.gd',
      'C:x.gd',
      'C:/x.gd',
      '/x.gd',
      '__proto__',
    ]) {
      appendFileSync(file(), `${JSON.stringify({ ...line, file: name })}\n`);
    }
    expect(open().entries()).toHaveLength(1);
  });
});

describe('hasConflictMarkers', () => {
  it('needs all three, at the start of a line', () => {
    const conflict = 'a\n<<<<<<< HEAD\nb\n=======\nc\n>>>>>>> x\nd\n';
    expect(hasConflictMarkers(conflict)).toBe(true);
    expect(hasConflictMarkers(conflict.replace(/\n/g, '\r\n'))).toBe(true);
    expect(hasConflictMarkers(conflict.replace('=======\n', ''))).toBe(false);
    expect(hasConflictMarkers(conflict.replace(/\n/g, '\n# '))).toBe(false);
  });
});
