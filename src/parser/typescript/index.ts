import * as ts from '../../typescript/index.ts';
import { pathKey } from '../../utils/path-key.ts';
import { withoutBaseUrl } from './base-url.ts';
import { refuseNetworkPath } from './network-path.ts';
import type { ProgramSession } from './program-session.ts';

export interface TsProgramOptions {
  rootDir: string;
  files: string[];
  tsConfigPath?: string;
  /**
   * Makes the program a new version of the session's last one, which is gone
   * then. Without a session the program is the caller's to `dispose()`: the
   * compiler keeps it in memory until then.
   */
  session?: ProgramSession;
  /**
   * Compiler options applied on top of the ones the tsconfig resolves
   * to. Used by the addon declaration emitter, which needs the user's
   * type resolution but its own emit settings.
   */
  overrideOptions?: ts.RawCompilerOptions;
  /**
   * Add `files` to the program as extra roots alongside the ones the
   * tsconfig resolves to. Off by default: with a tsconfig the config's
   * own file set is the program, and every existing caller passes files
   * that set already covers.
   *
   * Addon declaration emit is the exception — its sources live in a temp
   * dir outside the project, so nothing in the config pulls them in and
   * nothing imports them either.
   */
  includeFilesAsRoots?: boolean;
  /**
   * Narrows the roots taken from the tsconfig. Programs over addon code
   * use it to take the project's declarations but not the addon output
   * they are rebuilding — see `addonProgramRoots`.
   */
  filterConfigRoots?: (file: string) => boolean;
}

/** Read a tsconfig.json. Throws when it, or one it extends, is broken. */
export function readTsConfig(tsConfigPath: string): ts.ParsedCommandLine {
  return ts.withRestart(() => parseTsConfig(tsConfigPath));
}

function parseTsConfig(tsConfigPath: string): ts.ParsedCommandLine {
  const path = tsConfigPath.replace(/\\/g, '/');
  refuseNetworkPath(path);
  const fail = (error: ts.Diagnostic): never => {
    const at = error.startPosition;
    throw new Error(
      `${error.fileName ?? path}${at ? `:${at.line + 1}:${at.character + 1}` : ''}: ` +
        ts.flattenDiagnosticMessage(error, '\n'),
    );
  };
  const api = ts.getTypeScript();
  const { error } = api.readConfigFile(path);
  if (error) fail(error);
  const parsed = api.parseConfigFile(path);
  const broken = parsed.errors.find(({ code }) => EXTENDS_ERRORS.has(code));
  if (broken) fail(broken);
  return parsed;
}

/** A tsconfig.json and the config files it extends. */
export function tsConfigFiles(tsConfigPath: string): readonly string[] {
  const path = tsConfigPath.replace(/\\/g, '/');
  return ts.withRestart(() => {
    const api = ts.getTypeScript();
    const snapshot = api.createSnapshot({ openProjects: [path] });
    try {
      const project = snapshot.getConfiguredProject(path);
      return project?.program.getConfigFileNames() ?? [path];
    } finally {
      snapshot.dispose();
    }
  });
}

/**
 * A base config that isn't there, isn't JSON or extends itself. Without its
 * options the types are other ones. The remaining errors leave the options
 * that matter here in place; `tsConfigHints` tells about them.
 */
const EXTENDS_ERRORS = new Set([1005, 5083, 6053, 18000]);

/**
 * Run `use` on a program and free it afterwards, unless it is a session's.
 * Once more with a new compiler if the first one stops working.
 */
export function withTsProgram<T>(
  options: TsProgramOptions,
  use: (program: ts.Program) => T,
): T {
  return ts.withRestart(() => {
    const program = createTsProgram(options);
    try {
      return use(program);
    } finally {
      if (!options.session) program.dispose();
    }
  });
}

export function createTsProgram(options: TsProgramOptions): ts.Program {
  return ts.withRestart(() => makeProgram(options));
}

function makeProgram(options: TsProgramOptions): ts.Program {
  if (options.tsConfigPath) {
    const parsedConfig = readTsConfig(options.tsConfigPath);
    const rootNames: string[] = options.filterConfigRoots
      ? parsedConfig.fileNames.filter(options.filterConfigRoots)
      : [...parsedConfig.fileNames];
    if (options.includeFilesAsRoots) {
      const seen = new Set(rootNames.map(pathKey));
      for (const f of options.files) {
        const key = pathKey(f);
        if (seen.has(key)) continue;
        seen.add(key);
        rootNames.push(f);
      }
    }
    const configOptions = {
      ...withoutBaseUrl(parsedConfig.options),
      ...options.overrideOptions,
    };
    if (options.session) {
      return options.session.createProgram(rootNames, configOptions);
    }
    return ts.getTypeScript().createProgram(rootNames, configOptions);
  }

  refuseNetworkPath(options.rootDir);
  const compilerOptions: ts.RawCompilerOptions = {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ES2022,
    strict: true,
    rootDir: options.rootDir,
    declaration: false,
    noEmit: true,
    ...options.overrideOptions,
  };

  if (options.session) {
    return options.session.createProgram(options.files, compilerOptions);
  }
  return ts.getTypeScript().createProgram(options.files, compilerOptions);
}
