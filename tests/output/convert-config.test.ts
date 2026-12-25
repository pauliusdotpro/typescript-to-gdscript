import { afterEach, describe, expect, it } from 'bun:test';
import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { basename, join } from 'path';
import { resolveConfig } from '../../src/config/index.ts';
import { script, TestProject } from './test-project.ts';

let project: TestProject;
afterEach(() => project?.dispose());

const FOREIGN = ['tmp/notes.txt', 'tmp/art/hero.png', 'tmp/gd-output/mine.gd'];

describe('cacheDir: a folder with other files in it', () => {
  function withForeignFiles(): void {
    project = new TestProject({ cacheDir: 'tmp' });
    for (const name of FOREIGN) project.write(name, 'mine');
    project.write('src/a.ts', script('A'));
  }
  const left = (): string[] => FOREIGN.filter((name) => project.has(name));

  it('clear-cache deletes only what the cache made', async () => {
    withForeignFiles();
    await project.cli('convert');
    const result = await project.cli('clear-cache', '--force');
    expect(result.exitCode, result.stderr).toBe(0);
    expect(left()).toEqual(FOREIGN);
    expect(project.files('tmp/gd-output')).toEqual(['mine.gd']);
    // `.gdignore` in there would hide the user's own files from Godot.
    expect(project.has('tmp/.gdignore')).toBe(false);
  });

  it('a convert after a version change deletes only what the cache made', async () => {
    withForeignFiles();
    await project.cli('convert');
    const cache = JSON.parse(project.read('tmp/cache.json'));
    project.write(
      'tmp/cache.json',
      JSON.stringify({ ...cache, version: '0.0.1' }),
    );
    const result = await project.cli('convert');
    expect(result.exitCode, result.stderr).toBe(0);
    expect(left()).toEqual(FOREIGN);
  });

  it.each(['convert', 'clear-cache'])(
    '%s refuses a cache.json of another program',
    async (command) => {
      withForeignFiles();
      const foreign = '{"version":"2.0","packages":{}}';
      project.write('tmp/cache.json', foreign);
      const result = await project.cli(command);
      expect(result.exitCode).toBe(1);
      expect(result.stderr).toContain('was not written by tstogd');
      expect(project.read('tmp/cache.json')).toBe(foreign);
      expect(left()).toEqual(FOREIGN);
    },
  );
});

describe('folder settings', () => {
  const resolved = (
    config: Record<string, unknown>,
    overrides = {},
    writesGd = true,
  ) => {
    project = new TestProject(config);
    return () => resolveConfig({ configDir: project.dir, overrides, writesGd });
  };

  it.each(['.', '..', '../..', 'src', 'src/cache', 'scripts/x', 'types'])(
    'rejects cacheDir %s',
    (cacheDir) => {
      expect(resolved({ cacheDir })).toThrow(/"cacheDir"/);
    },
  );

  it('rejects a cacheDir above the output folder', () => {
    expect(resolved({ gdDir: 'game/gd', cacheDir: 'game' })).toThrow(
      /overlaps "gdDir"/,
    );
  });

  it('allows hidden and node_modules folders inside a source folder', () => {
    for (const cacheDir of ['node_modules/.cache/x', '.tstogd', 'src/.c/x']) {
      const config = { tsDir: '.', gdDir: '.', typingsDir: 'types', cacheDir };
      expect(resolved(config)().cacheDir).toBe(project.path(cacheDir));
      project.dispose();
    }
  });

  it.each(['gdDir', 'typingsDir', 'cacheDir'])(
    'rejects %s outside the project unless allowed',
    (name) => {
      expect(resolved({ [name]: '../elsewhere' })).toThrow(
        `"${name}" is outside the project`,
      );
      project.dispose();
      const config = { [name]: '../elsewhere', allowOutsideProject: true };
      expect(resolved(config)).not.toThrow();
      project.dispose();
      expect(
        resolved({ [name]: '../elsewhere' }, { allowOutsideProject: true }),
      ).not.toThrow();
    },
  );

  it('counts the folder of project.godot as the project', () => {
    project = new TestProject();
    project.write(
      'ts/tstogd.json',
      JSON.stringify({ gdDir: '../scripts', projectFile: '../project.godot' }),
    );
    const cfg = resolveConfig({
      configDir: project.path('ts'),
      writesGd: true,
    });
    expect(cfg.gdDir).toBe(project.path('scripts'));
  });

  it('lets a command that only reads gdDir take it from anywhere', () => {
    expect(resolved({ gdDir: '../elsewhere' }, {}, false)).not.toThrow();
  });

  it('convert stops before it writes anything outside', async () => {
    const outside = mkdtempSync(join(tmpdir(), 'tstogd-outside-'));
    try {
      project = new TestProject({ gdDir: `../${basename(outside)}` });
      project.write('src/a.ts', script('A'));
      const result = await project.cli('convert');
      expect(result.exitCode).toBe(1);
      expect(result.stderr).toStartWith('Error: "gdDir" is outside');
      expect([...new Bun.Glob('*').scanSync(outside)]).toEqual([]);
      const allowed = await project.cli('convert', '--allow-outside-project');
      expect(allowed.exitCode, allowed.stderr).toBe(0);
      expect([...new Bun.Glob('*').scanSync(outside)]).toEqual(['a.gd']);
    } finally {
      rmSync(outside, { recursive: true, force: true });
    }
  });
});

describe('byte order marks', () => {
  it('are accepted in every config file', async () => {
    project = new TestProject();
    project.write('src/a.ts', script('A'));
    await project.cli('convert');
    project.write('package.json', '{"name":"game"}');
    const files = [
      'tstogd.json',
      'tsconfig.json',
      'package.json',
      '.cache/cache.json',
      'scripts/.tstogd-manifest',
    ];
    for (const name of files)
      project.write(name, `\uFEFF${project.read(name)}`);

    const result = await project.cli('--debug', 'convert', '--use-cache');

    expect(result.exitCode, result.stderr).toBe(0);
    expect(result.stdout).toContain('Skipped (cache)');
  });

  it('may say UTF-16, as PowerShell writes it', () => {
    project = new TestProject();
    const text = `\uFEFF${JSON.stringify({ tsDir: 'code' })}`;
    project.write('tstogd.json', Buffer.from(text, 'utf16le'));
    const cfg = resolveConfig({ configDir: project.dir });
    expect(cfg.tsDir).toBe(project.path('code'));
  });

  it('names the file when it is not valid JSON', () => {
    project = new TestProject();
    project.write('tstogd.json', '{ "tsDir": ');
    expect(() => resolveConfig({ configDir: project.dir })).toThrow(
      /tstogd\.json is not valid JSON/,
    );
  });
});

describe('convert --use-cache', () => {
  const data = (done: string): string =>
    `export class Data extends Node {\n  ${done}\n}\n`;
  const FIELD = 'done: () => void = () => {};';

  async function convertedPair(): Promise<void> {
    project = new TestProject();
    project.write('src/data.ts', data(FIELD));
    project.write(
      'src/user.ts',
      "import { Data } from './data';\nexport class User extends Node {\n  data!: Data;\n" +
        '  _ready(): void {\n    this.data.done();\n  }\n}\n',
    );
    await project.cli('convert');
    expect(project.read('scripts/user.gd')).toContain('.done.call()');
  }

  it('reconverts a file when a type it uses changed elsewhere', async () => {
    await convertedPair();
    project.write('src/data.ts', data('done(): void {}'));
    const result = await project.cli('convert', '--use-cache');
    expect(result.exitCode, result.stderr).toBe(0);
    expect(project.read('scripts/user.gd')).toContain('data.done()');
  });

  it('still skips it after an edit no type can depend on', async () => {
    await convertedPair();
    project.write('src/data.ts', data(`${FIELD}\n  hit(): void { print(1); }`));
    await project.cli('convert', '--use-cache');
    project.write('src/data.ts', data(`${FIELD}\n  hit(): void { print(2); }`));
    const result = await project.cli('--debug', 'convert', '--use-cache');
    expect(result.stdout).toMatch(/Skipped \(cache\): .*user\.gd/);
    expect(result.stdout).toMatch(/Written: .*data\.gd/);
    expect(project.read('scripts/data.gd')).toContain('print(2)');
  });

  it('keeps the cache of files a partial run did not cover', async () => {
    await convertedPair();
    await project.cli('convert', 'src/data.ts');
    const result = await project.cli('--debug', 'convert', '--use-cache');
    expect(result.stdout).toMatch(/Skipped \(cache\): .*user\.gd/);
  });
});
