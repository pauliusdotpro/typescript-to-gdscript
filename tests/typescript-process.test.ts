import { afterEach, describe, expect, it, spyOn } from 'bun:test';
import { spawn } from 'child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { pathToFileURL } from 'url';
import { COMPILER_OPTIONS } from '../src/browser/index.ts';
import { LiveCheck } from '../src/checker/live-check.ts';
import { OutputEmitter } from '../src/output/emit-file.ts';
import { OutputManifest } from '../src/output/manifest.ts';
import { ProgramSession } from '../src/parser/typescript/program-session.ts';
import { convertTsToGd } from '../src/converter/ts-to-gd/index.ts';
import {
  createTsProgram,
  readTsConfig,
  tsConfigFiles,
} from '../src/parser/typescript/index.ts';
import * as ts from '../src/typescript/index.ts';
import { compilerPid, killNow, untilEnded } from './compiler-process.ts';

const TYPINGS_INDEX = join(import.meta.dirname, '..', 'typings', 'index.d.ts');

const dirs: string[] = [];
function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'tstogd-process-'));
  dirs.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

const module = pathToFileURL(
  join(import.meta.dirname, '..', 'src', 'typescript', 'index.ts'),
);

describe('the process of the TypeScript compiler', () => {
  it.each([
    ['the end of the script', ''],
    ['process.exit', 'process.exit(1);'],
    ['an uncaught error', 'throw new Error();'],
    ['a kill', 'console.log("kill me"); setInterval(() => {}, 1000);'],
  ])('ends with %s', async (_, ending) => {
    const code = `
      import * as ts from ${JSON.stringify(module.href)};
      ts.createProgram([], { noLib: true, types: [] });
      console.log(ts.getTypeScript().client.channel.child.pid);
      ${ending}`;
    const file = join(tempDir(), 'run.mjs');
    writeFileSync(file, code);
    const child = spawn('node', [file], { stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    child.stdout.on('data', (chunk) => {
      output += chunk;
      if (output.includes('kill me')) child.kill('SIGKILL');
    });
    await new Promise((done) => child.on('close', done));
    const pid = parseInt(output, 10);
    expect(pid).toBeGreaterThan(0);
    await untilEnded(pid);
  });

  it('ends with closeTypeScript, and another one starts when needed', async () => {
    const pid = compilerPid();
    ts.closeTypeScript();
    await untilEnded(pid);
    expect(compilerPid()).not.toBe(pid);
  });
});

describe('a compiler that does not start', () => {
  it('says what may be wrong when its file is damaged', () => {
    const exe = join(tempDir(), 'tsc.exe');
    writeFileSync(exe, 'no program', { mode: 0o755 });
    ts.setTypeScriptOptions({ tsserverPath: exe });
    try {
      expect(() => ts.getTypeScript().parseCommandLine([])).toThrow(
        "TypeScript's compiler doesn't start",
      );
    } finally {
      ts.setTypeScriptOptions(undefined);
    }
    expect(compilerPid()).toBeGreaterThan(0);
  });

  it('is not one of a version that was installed meanwhile', () => {
    const fs = process.getBuiltinModule('fs');
    const { readFileSync } = fs;
    ts.closeTypeScript();
    const read = spyOn(fs, 'readFileSync').mockImplementation(((
      path: string,
      ...rest: []
    ) =>
      /typescript.package\.json$/.test(path)
        ? '{ "version": "7.99.0" }'
        : readFileSync(path, ...rest)) as typeof readFileSync);
    try {
      expect(() => ts.getTypeScript()).toThrow(
        `TypeScript was updated from ${ts.version} to 7.99.0 while tstogd was running. Start it again.`,
      );
    } finally {
      read.mockRestore();
    }
    expect(compilerPid()).toBeGreaterThan(0);
  });

  // Elsewhere TypeScript doesn't wait for it.
  it.skipIf(process.platform !== 'win32')(
    'gets a second chance when the first start is slow',
    async () => {
      const file = join(tempDir(), 'run.mjs');
      writeFileSync(
        file,
        `import fs from 'node:fs';
        const { openSync } = fs;
        let first;
        fs.openSync = (path, ...rest) => {
          if (String(path).includes('pipe')) {
            first ??= path;
            if (path === first) throw new Error('not yet');
          }
          return openSync(path, ...rest);
        };
        const ts = await import(${JSON.stringify(module.href)});
        console.log(ts.getTypeScript().parseCommandLine([]).fileNames.length);
        process.exit();`,
      );
      const child = spawn('node', [file], {
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      let output = '';
      child.stdout.on('data', (chunk) => (output += chunk));
      child.stderr.on('data', (chunk) => (output += chunk));
      await new Promise((done) => child.on('close', done));
      expect(output).toBe(
        "Waiting for TypeScript's compiler to start. Security software may be checking it.\n0\n",
      );
    },
  );
});

describe('after the compiler process died', () => {
  const setup = () => {
    const dir = tempDir();
    const file = join(dir, 'a.ts');
    writeFileSync(file, 'export class A extends Node { x: int = 1; }');
    const config = join(dir, 'tsconfig.json');
    writeFileSync(config, '{ "compilerOptions": { "noLib": true } }');
    return { dir, file, config };
  };
  it.each<[string, (paths: ReturnType<typeof setup>) => unknown]>([
    ['readTsConfig', ({ config }) => readTsConfig(config).fileNames.length],
    ['tsConfigFiles', ({ config }) => tsConfigFiles(config).length],
    [
      'createTsProgram',
      ({ dir, file }) =>
        createTsProgram({ rootDir: dir, files: [file] }).getSourceFile(file)
          ?.text,
    ],
    [
      'convertTsToGd',
      ({ dir, file }) => convertTsToGd({ rootDir: dir, filePath: file }).code,
    ],
    [
      'LiveCheck',
      ({ dir, file }) => {
        const live = new LiveCheck({ settings: { rootDir: dir } });
        try {
          return live.check(file).conversion.code;
        } finally {
          live.dispose();
        }
      },
    ],
  ])('%s starts another one', (_, work) => {
    const paths = setup();
    const expected = work(paths);
    expect(expected).toBeTruthy();
    killNow(compilerPid());
    expect(work(paths)).toEqual(expected);
  });

  it('getTypeScript starts another one by itself, and old programs say why they fail', async () => {
    const { file } = setup();
    const program = ts.createProgram([file], COMPILER_OPTIONS);
    const pid = compilerPid();
    process.kill(pid, 'SIGKILL');
    await untilEnded(pid);
    await Bun.sleep(100);
    expect(compilerPid()).not.toBe(pid);
    const another = compilerPid();
    expect(() => program.getSemanticDiagnostics(file)).toThrow(
      ts.TypeScriptStopped,
    );
    expect(compilerPid()).toBe(another);
  });

  it('a conversion in a program of the old one fails as a whole', () => {
    const { dir, file } = setup();
    const program = ts.createProgram([file], COMPILER_OPTIONS);
    killNow(compilerPid());
    expect(() =>
      convertTsToGd({ rootDir: dir, filePath: file, program }),
    ).toThrow(ts.TypeScriptStopped);
  });

  it('a file that stops every compiler is refused, so the others can go on', () => {
    const { dir, file } = setup();
    const layout = { tsDir: dir, gdDir: dir };
    const emitter = new OutputEmitter({
      settings: { rootDir: dir, ...layout },
      layout,
      rootDir: dir,
      cache: null,
      manifest: new OutputManifest(dir),
    });
    let made = 0;
    const emit = (deadly: number) => {
      made = 0;
      return emitter.emitWithRestart(file, () => {
        const program = ts.createProgram([file], COMPILER_OPTIONS);
        if (++made <= deadly) killNow(compilerPid());
        return { program, environment: '' };
      });
    };
    expect(emit(2)).toMatchObject({
      status: 'rejected',
      diagnostics: [{ severity: 'error', file }],
    });
    expect(made).toBe(2);
    expect(emit(1)).toMatchObject({ status: 'written', diagnostics: [] });
    expect(made).toBe(2);
  });

  it('an error of the compiler itself does not end it', () => {
    const pid = compilerPid();
    expect(() =>
      ts.getTypeScript().readConfigFile(join(tempDir(), 'none', 'x.json')),
    ).not.toThrow(ts.TypeScriptStopped);
    const { file } = setup();
    const program = ts.createProgram([file], COMPILER_OPTIONS);
    program.dispose();
    let error: unknown;
    try {
      program.getSemanticDiagnostics(file);
    } catch (thrown) {
      error = thrown;
    }
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(ts.TypeScriptStopped);
    expect(compilerPid()).toBe(pid);
  });
});

describe('createProgram', () => {
  it('with texts leaves nothing in the compiler after dispose', () => {
    const file = join(tempDir(), 'a.ts');
    const { activeSnapshots } = ts.getTypeScript() as unknown as {
      activeSnapshots: Map<number, unknown>;
    };
    const others = activeSnapshots.size;
    const texts = [[file, 'export const a: string = 1;']] as const;
    for (let i = 0; i < 3; i++) {
      const program = ts.createProgram([file], COMPILER_OPTIONS, texts);
      expect(program.getSemanticDiagnostics(file)).toHaveLength(1);
      program.dispose();
    }
    expect(activeSnapshots.size).toBe(others);
  });
});

describe('ProgramSession', () => {
  it('sees what changed on disk, and keeps the rest', () => {
    const dir = tempDir();
    const [a, b] = ['a.ts', 'b.ts'].map((f) => join(dir, f)) as [
      string,
      string,
    ];
    writeFileSync(a, 'import { b } from "./b";\nexport const a: 1 = b;');
    const session = new ProgramSession();
    const codes = () => {
      const program = session.createProgram([a], COMPILER_OPTIONS);
      return program.getSemanticDiagnostics(a).map((d) => d.code);
    };
    expect(codes()).toEqual([2307]);
    const before = session.latest!.getSourceFile(a);
    writeFileSync(b, 'export const b = 1;');
    expect(codes()).toEqual([]);
    writeFileSync(b, 'export const b = 2;');
    expect(codes()).toEqual([2322]);
    expect(session.latest!.getSourceFile(a)).toBe(before!);
    session.dispose();
  });

  it('goes on after the compiler process died', async () => {
    const file = join(tempDir(), 'a.ts');
    writeFileSync(file, 'export const a: string = 1;');
    const session = new ProgramSession();
    session.createProgram([file], COMPILER_OPTIONS);
    const pid = compilerPid();
    process.kill(pid);
    await untilEnded(pid);
    const program = session.createProgram([file], COMPILER_OPTIONS);
    expect(program.getSemanticDiagnostics(file).map((d) => d.code)).toEqual([
      2322,
    ]);
    session.dispose();
  });

  it('keeps no old versions', () => {
    const file = join(tempDir(), 'a.ts');
    const session = new ProgramSession();
    const { activeSnapshots } = ts.getTypeScript() as unknown as {
      activeSnapshots: Map<number, unknown>;
    };
    const others = activeSnapshots.size;
    for (let i = 0; i < 20; i++) {
      writeFileSync(file, `export const a = ${i};`);
      session.createProgram([file], COMPILER_OPTIONS);
      expect(activeSnapshots.size).toBe(others + 1);
    }
    session.dispose();
    expect(activeSnapshots.size).toBe(others);
  });
});

describe('LiveCheck', () => {
  it('checks the text of unsaved buffers, without keeping it', () => {
    const dir = tempDir();
    const player = join(dir, 'player.ts');
    const enemy = join(dir, 'enemy.ts');
    const source = (value: string) =>
      `import { Enemy } from './enemy';\nexport class Player extends Node {\n  hp: int = new Enemy().hp;\n  x = ${value};\n}\n`;
    writeFileSync(player, source('1'));
    writeFileSync(enemy, 'export class Enemy extends Node { hp: int = 1; }');
    const live = new LiveCheck({
      settings: { rootDir: dir },
      files: [TYPINGS_INDEX, player],
    });

    const saved = live.check(player);
    expect(saved.typescript).toEqual([]);
    expect(saved.conversion.diagnostics).toEqual([]);
    expect(saved.conversion.code).toContain('var x = 1');

    // One buffer of the file itself, one of a file it imports.
    const unsaved = live.check(
      player,
      new Map([
        [player, source('undefined')],
        [enemy, "export class Enemy extends Node { hp = ''; }"],
      ]),
    );
    expect(unsaved.typescript.map((d) => [d.line, d.file])).toEqual([
      [3, player],
    ]);
    expect(unsaved.conversion.diagnostics).toMatchObject([
      { line: 4, severity: 'error' },
    ]);
    expect(live.check(player)).toEqual(saved);

    // A buffer that has no file yet.
    const fresh = join(dir, 'fresh.ts');
    const made = live.check(
      fresh,
      new Map([[fresh, 'export class Fresh extends Node {}']]),
    );
    expect(made.typescript).toEqual([]);
    expect(made.conversion.code).toContain('class_name Fresh');

    // Half of an emoji, as while an editor deletes it.
    const half = live.check(
      player,
      new Map([[player, source("'\ud83d'; y = undefined")]]),
    );
    expect(half.conversion.code).toContain('var x = "\ufffd"');
    expect(half.conversion.diagnostics).toMatchObject([
      { line: 4, column: 16, severity: 'error' },
    ]);

    writeFileSync(player, source('2'));
    live.refresh();
    expect(live.check(player).conversion.code).toContain('var x = 2');
    live.dispose();
  });
});
