import type { TransformDiagnostic } from '../converter/common/index.ts';
import type { TransformResult } from '../converter/common/index.ts';
import { convertTsToGd } from '../converter/ts-to-gd/index.ts';
import { internalError } from '../output/emit-file.ts';
import {
  shapeHash,
  type ConversionSettings,
} from '../output/type-environment.ts';
import { createTsProgram } from '../parser/typescript/index.ts';
import { ProgramSession } from '../parser/typescript/program-session.ts';
import * as ts from '../typescript/index.ts';
import { pathKey } from '../utils/path-key.ts';
import {
  collectTsDiagnostics,
  collectTsNoise,
  type TsNoise,
} from './ts-diagnostics.ts';

export interface LiveCheckOptions {
  settings: ConversionSettings;
  tsConfigPath?: string;
  /** The scripts of the project, for one without a tsconfig.json. */
  files?: string[] | (() => string[]);
}

export interface LiveCheckResult {
  /** What TypeScript says, without the noise `convert` leaves out as well. */
  typescript: TransformDiagnostic[];
  /** The GDScript, its source map and what the converter says. */
  conversion: TransformResult;
  /** Changes with everything other files can see of this one. */
  shape: string;
}

function convert(
  settings: ConversionSettings,
  filePath: string,
  program: ts.Program,
): TransformResult {
  try {
    return convertTsToGd({ ...settings, filePath, sourceMap: true, program });
  } catch (error) {
    if (error instanceof ts.TypeScriptStopped) throw error;
    return { code: '', diagnostics: [internalError(filePath, error)] };
  }
}

type Texts = ReadonlyMap<string, string>;

/**
 * Checks single files the way an editor has them: with the text of its unsaved
 * buffers in place of what is on disk. Nothing is written.
 */
export class LiveCheck {
  private readonly options: LiveCheckOptions;
  private readonly session = new ProgramSession();
  private isStale = true;
  private known = new Set<string>();

  constructor(options: LiveCheckOptions) {
    this.options = options;
  }

  /** Something changed on disk: a script, a typing, the tsconfig.json. */
  refresh(): void {
    this.isStale = true;
  }

  /** `unsaved` has the text of every open buffer by its path, if it differs. */
  check(
    file: string,
    unsaved: Texts = new Map(),
    { typescript = true } = {},
  ): LiveCheckResult {
    const { settings } = this.options;
    return this.withProgram(file, unsaved, (program) => {
      const source = program.getSourceFile(file);
      return {
        typescript: typescript
          ? collectTsDiagnostics(program, this.tsDir, file)
          : [],
        conversion: convert(settings, file, program),
        shape: source ? shapeHash(source) : '',
      };
    });
  }

  /** The errors of TypeScript that mean nothing in this dialect. */
  noise(file: string, unsaved: Texts = new Map()): TsNoise[] {
    return this.withProgram(file, unsaved, (program) =>
      collectTsNoise(program, this.tsDir, file),
    );
  }

  /** Whether the project's program has the file, as of the last check. */
  includes(file: string): boolean {
    return this.known.has(pathKey(file));
  }

  dispose(): void {
    this.session.dispose();
    this.isStale = true;
  }

  private get tsDir(): string {
    const { settings } = this.options;
    return settings.tsDir ?? settings.rootDir;
  }

  private withProgram<T>(
    file: string,
    unsaved: Texts,
    use: (program: ts.Program) => T,
  ): T {
    return ts.withRestart(() => {
      if (this.isStale || !this.session.isUsable) this.update(file);
      return this.session.withTexts(unsaved, use);
    });
  }

  private update(file: string): void {
    const { settings, tsConfigPath, files = [file] } = this.options;
    const program = createTsProgram({
      rootDir: settings.rootDir,
      files: typeof files === 'function' ? files() : files,
      tsConfigPath,
      session: this.session,
    });
    this.known = new Set(program.getSourceFileNames().map(pathKey));
    this.isStale = false;
  }
}
