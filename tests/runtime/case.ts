/**
 * A case of the behaviour corpus: a TypeScript method `run()`, whose result in
 * Godot has to be the one JavaScript gives.
 */
export interface CaseSource {
  /** The statements of `run()`. `$C` is the name of the class, everywhere. */
  run?: string;
  /** Instead of `run`: the whole file. */
  file?: string;
  /** Put next to `run()`. */
  members?: string;
  /** The content of the class's namespace. */
  namespace?: string;
  /** Goes before the class. */
  top?: string;
  /** The base class. Default: `RefCounted`. */
  base?: string;
  async?: true;
  /** It leaves Godot in a bad state, so it gets a Godot of its own. */
  alone?: true;
  /** Other files, by name without `.ts`. */
  files?: Record<string, string>;
  /** False: the code needs Godot, so `expect` has the result. */
  js?: false;
  /** The result, where it isn't the one of JavaScript. */
  expect?: unknown;
  /** The place in the docs that tells about a result unlike JavaScript's. */
  doc?: string;
  /**
   * Set when the code must not run. Taking it off, or putting it on, is a
   * change of what tstogd supports.
   */
  reported?: Reporter;
}

/** Who refuses the code. */
export type Reporter =
  | 'converter'
  | 'typescript'
  /** Godot, when it parses the script. */
  | 'godot'
  /** Godot, with an error while the script runs. */
  | 'godot at runtime';

export interface Case extends CaseSource {
  /** Also the name of the file, and of the class: `C_<id>`. */
  id: string;
  source: string;
  files: Record<string, string>;
}

export function toCase(id: string, from: CaseSource): Case {
  const named = (text: string) => text.replaceAll('$C', `C_${id}`);
  return {
    ...from,
    id,
    source: named(from.file ?? classAround(from)),
    files: Object.fromEntries(
      Object.entries(from.files ?? {}).map(([name, text]) => [
        name,
        named(text),
      ]),
    ),
  };
}

function classAround(from: CaseSource): string {
  const { run = '', members, namespace, top, base = 'RefCounted' } = from;
  return [
    top,
    namespace && `export namespace $C {\n${namespace}\n}`,
    `export class $C extends ${base} {`,
    members,
    `  ${from.async ? 'async run()' : 'run(): unknown'} {`,
    run.trim(),
    '  }\n}\n',
  ]
    .filter((part) => part !== undefined)
    .map((part) => part.replace(/^\n/, ''))
    .join('\n');
}
