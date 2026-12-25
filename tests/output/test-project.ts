import { execFile } from 'child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'fs';
import { tmpdir } from 'os';
import { dirname, join, resolve } from 'path';
import { OUTPUT_MANIFEST } from '../../src/output/manifest.ts';

export const CLI = resolve(__dirname, '../../src/cli/index.ts');
const TYPINGS = resolve(__dirname, '../../typings').replace(/\\/g, '/');

export interface CliResult {
  stdout: string;
  stderr: string;
  exitCode: number;
}

/** A project in the OS temp folder, set up as `tstogd init` does. */
export class TestProject {
  readonly dir = mkdtempSync(join(tmpdir(), 'tstogd-project-'));

  constructor(config: Record<string, unknown> = {}) {
    this.write('project.godot', 'config_version=5\n');
    this.write(
      'tstogd.json',
      JSON.stringify({
        tsDir: 'src',
        gdDir: 'scripts',
        typingsDir: 'types',
        disableGodotLint: true,
        // The default is shared by every project of this name in the temp folder.
        cacheDir: '.cache',
        ...config,
      }),
    );
    this.write(
      'tsconfig.json',
      JSON.stringify({
        compilerOptions: {
          target: 'esnext',
          module: 'esnext',
          moduleResolution: 'bundler',
          noLib: true,
          strict: true,
          noEmit: true,
          types: [],
        },
        include: [TYPINGS, 'src/**/*.ts', 'types/**/*.d.ts'],
      }),
    );
    mkdirSync(this.path('src'));
  }

  path(name: string): string {
    return join(this.dir, name);
  }

  write(name: string, content: string | Buffer): void {
    mkdirSync(dirname(this.path(name)), { recursive: true });
    writeFileSync(this.path(name), content);
  }

  read(name: string): string {
    return readFileSync(this.path(name), 'utf-8');
  }

  has(name: string): boolean {
    return existsSync(this.path(name));
  }

  delete(...names: string[]): void {
    for (const name of names) {
      rmSync(this.path(name), { recursive: true, force: true });
    }
  }

  /** The files the output manifest lists, with what it says about each. */
  outputs(gdDir = 'scripts'): Record<string, Record<string, unknown>> {
    return Object.fromEntries(
      this.read(`${gdDir}/${OUTPUT_MANIFEST}`)
        .split('\n')
        .filter((line) => line.startsWith('{'))
        .map((line) => {
          const { file, ...entry } = JSON.parse(line);
          return [file, entry];
        }),
    );
  }

  /** Files below `dir`, spelled as on disk. */
  files(dir = '.'): string[] {
    return [
      ...new Bun.Glob('**/*').scanSync({ cwd: this.path(dir), dot: true }),
    ]
      .map((name) => name.replace(/\\/g, '/'))
      .sort();
  }

  /** Run the CLI under Node in the project folder. */
  cli(...args: string[]): Promise<CliResult> {
    return new Promise((done) => {
      execFile(
        'node',
        [CLI, ...args],
        { cwd: this.dir, timeout: 60_000 },
        (err, stdout, stderr) =>
          done({
            stdout,
            stderr,
            exitCode: err ? Number((err as { code?: unknown }).code ?? 1) : 0,
          }),
      );
    });
  }

  dispose(): void {
    rmSync(this.dir, { recursive: true, force: true });
  }
}

/** A script class with one method that prints `value`. */
export function script(name: string, value: string | number = 1): string {
  return [
    `export class ${name} extends Node {`,
    '  _ready(): void {',
    `    print(${JSON.stringify(value)});`,
    '  }',
    '}',
    '',
  ].join('\n');
}

/** Crashes the converter: its recursion runs out of stack on this. */
export function crashingScript(name: string): string {
  return `export class ${name} extends Node {\n  sum: int = ${Array(20_000).fill('1').join(' + ')};\n}\n`;
}
