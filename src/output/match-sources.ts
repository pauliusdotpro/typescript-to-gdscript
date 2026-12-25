/**
 * Finds out which `.ts` each generated `.gd` belongs to now. The path alone
 * doesn't tell: two files that swapped names both still exist, and scenes
 * would run the wrong script without anyone noticing.
 *
 * The evidence, strongest first: the same text, the same class, similar
 * words. A match that isn't unique is no match, since a wrong one attaches a
 * script to nodes it wasn't made for.
 */

import { pathKey } from '../utils/path-key.ts';
import { readTextFile } from '../utils/text-file.ts';
import { hashText, type OutputEntry } from './manifest.ts';
import { similarity } from './similarity.ts';
import { topClassName } from './source-class.ts';

/** A generated `.gd` the manifest lists. */
export interface KnownOutput {
  gdPath: string;
  entry: OutputEntry;
}

export interface MatchOptions<T extends KnownOutput> {
  outputs: T[];
  /** Every `.ts` of the project, as spelled on disk. */
  sources: string[];
  /**
   * The sources known to have changed. The others are only read when a script
   * is missing: then one of them may have it. Default: all of them.
   */
  changed?: ReadonlySet<string>;
  /**
   * Sources that have an output already, but may be the new place of another
   * one: `watch` converts a renamed file before it hears that the old one is
   * gone. `isNew` ones just appeared; `isUnused` ones have no UID yet, so no
   * scene made by Godot refers to them.
   */
  isNew: (tsPath: string) => boolean;
  isUnused: (tsPath: string) => boolean;
  /** The text of a generated file, or `undefined` if it isn't as generated. */
  readOutput: (output: T) => string | undefined;
}

export interface MatchResult<T> {
  /** The source of each output that still has one. */
  matched: Map<T, string>;
  /** Those of them that only go by similar words. */
  guessed: Set<T>;
  /** Outputs whose script is gone. */
  lost: T[];
  /**
   * Outputs that keep their source for want of proof, although its class is
   * in `other` now.
   */
  unclear: Array<{ output: T; tsPath: string; other: string }>;
  /** Sources that are a copy of another one: half of a swap, maybe. */
  copies: string[];
}

/** How much closer one of two candidates must be to decide between them. */
const CLEAR_LEAD = 0.1;
/** The only lost script and the only new file. Git's limit for a rename, too. */
const LIKELY = 0.5;
/** One of several. */
const VERY_LIKELY = 0.6;

class Source {
  readonly path: string;
  readonly text: string;
  readonly hash: string;
  private parsedClass?: string | null;

  constructor(path: string) {
    this.path = path;
    this.text = readTextFile(path);
    this.hash = hashText(this.text);
  }

  get className(): string | undefined {
    this.parsedClass ??= topClassName(this.path, this.text) ?? null;
    return this.parsedClass ?? undefined;
  }
}

export function matchSources<T extends KnownOutput>(
  options: MatchOptions<T>,
): MatchResult<T> {
  return new Matcher(options).run();
}

class Matcher<T extends KnownOutput> {
  private readonly options: MatchOptions<T>;
  private readonly paths: Map<string, string>;
  private readonly loaded = new Map<string, Source | undefined>();
  private readonly ownOutput = new Map<string, T>();
  private readonly matched = new Map<T, string>();
  private readonly guessed = new Set<T>();
  private readonly taken = new Set<string>();
  private readonly unclear: MatchResult<T>['unclear'] = [];

  constructor(options: MatchOptions<T>) {
    this.options = options;
    this.paths = new Map(options.sources.map((path) => [pathKey(path), path]));
    for (const output of options.outputs) {
      const source = this.ownSource(output);
      if (source) this.ownOutput.set(source, output);
    }
  }

  run(): MatchResult<T> {
    const { outputs, changed } = this.options;
    const isSame = (output: T, own: string): boolean =>
      this.load(own)?.hash === output.entry.tsHash;
    for (const output of outputs) {
      const own = this.ownSource(output);
      const isTrusted = own && changed && !changed.has(own);
      if (own && (isTrusted || isSame(output, own))) this.match(output, own);
    }
    if (changed && this.open().length > 0) {
      // Its event may just not have come yet.
      for (const [output, own] of [...this.matched]) {
        if (changed.has(own) || isSame(output, own)) continue;
        this.matched.delete(output);
        this.taken.delete(own);
      }
    }
    const copies = this.findCopies();
    if (this.open().length > 0) {
      this.matchByText();
      this.matchByClass();
      this.matchBySimilarity();
    }
    const lost: T[] = [];
    for (const output of this.open()) {
      const own = this.ownSource(output);
      if (own && !this.taken.has(own)) this.match(output, own);
      else lost.push(output);
    }
    return {
      matched: this.matched,
      guessed: this.guessed,
      lost,
      unclear: this.unclear,
      copies,
    };
  }

  /** The source at the path the output was generated from. */
  private ownSource(output: T): string | undefined {
    return this.paths.get(pathKey(output.entry.tsPath));
  }

  private load(path: string): Source | undefined {
    if (!this.loaded.has(path)) {
      let source: Source | undefined;
      try {
        source = new Source(path);
      } catch {
        /* unreadable at the moment */
      }
      this.loaded.set(path, source);
    }
    return this.loaded.get(path);
  }

  private match(output: T, tsPath: string): void {
    this.matched.set(output, tsPath);
    this.taken.add(tsPath);
  }

  /** Whether the source is where its output says, not one that came there. */
  private keepsPlace(path: string): boolean {
    const own = this.ownOutput.get(path);
    return own !== undefined && this.matched.get(own) === path;
  }

  private open(): T[] {
    return this.options.outputs.filter((output) => !this.matched.has(output));
  }

  /** Sources `output` may have moved to. */
  private candidates(output: T): Source[] {
    const { isNew, isUnused } = this.options;
    // Only a script that is gone from its place can have become a file that
    // has an output of its own.
    const isGone = !this.ownSource(output);
    return this.options.sources
      .filter(
        (path) =>
          !this.taken.has(path) ||
          (isGone && this.keepsPlace(path) && (isNew(path) || isUnused(path))),
      )
      .flatMap((path) => this.load(path) ?? []);
  }

  /** Pairs where `value` is the same, and the same in no other. */
  private uniquePairs(
    ofOutput: (entry: OutputEntry) => string | undefined,
    ofSource: (source: Source) => string | undefined,
  ): Array<[T, string]> {
    const open = this.open();
    return open.flatMap((output): Array<[T, string]> => {
      const value = ofOutput(output.entry);
      if (!value) return [];
      const rivals = open.filter((o) => ofOutput(o.entry) === value);
      const found = this.candidates(output).filter(
        (source) => ofSource(source) === value,
      );
      return rivals.length === 1 && found.length === 1
        ? [[output, found[0].path]]
        : [];
    });
  }

  private matchByText(): void {
    const pairs = this.uniquePairs(
      (entry) => entry.tsHash,
      (source) => source.hash,
    );
    const claimed = new Set(pairs.map(([, path]) => path));
    for (const [output, path] of pairs) {
      const own = this.ownSource(output);
      // A copy was made and the original edited: that one stays what it is.
      const isCopy =
        own !== undefined &&
        !claimed.has(own) &&
        this.load(own)?.className === output.entry.className;
      if (!isCopy) this.match(output, path);
    }
  }

  private matchByClass(): void {
    for (const output of this.open()) {
      const own = this.ownSource(output);
      if (!own || this.taken.has(own)) continue;
      const className = this.load(own)?.className;
      if (className === output.entry.className) this.match(output, own);
    }
    const pairs = this.uniquePairs(
      (entry) => entry.className,
      (source) => source.className,
    );
    const claimedByGone = new Set(
      pairs.filter(([o]) => !this.ownSource(o)).map(([, path]) => path),
    );
    for (const [output, path] of pairs) {
      const own = this.ownSource(output);
      if (!own || this.taken.has(own) || claimedByGone.has(own)) {
        this.match(output, path);
        continue;
      }
      // Moved, or was the class itself renamed? Its old text decides.
      const lead = this.likeness(output, path) - this.likeness(output, own);
      if (lead > CLEAR_LEAD) this.match(output, path);
      else if (lead >= -CLEAR_LEAD) {
        this.unclear.push({ output, tsPath: own, other: path });
      }
    }
  }

  /** A renamed file whose class was renamed as well. */
  private matchBySimilarity(): void {
    const gone = this.open().filter((output) => {
      const own = this.ownSource(output);
      return !own || this.taken.has(own);
    });
    if (gone.length === 0) return;
    const fresh = this.options.sources.filter((path) => {
      if (this.taken.has(path)) {
        return this.keepsPlace(path) && this.options.isNew(path);
      }
      const own = this.ownOutput.get(path);
      return !own || this.matched.has(own);
    });
    const isOnly = gone.length === 1 && fresh.length === 1;
    const pairs = gone
      .flatMap((output) =>
        fresh.map((path) => ({
          output,
          path,
          score: this.likeness(output, path),
        })),
      )
      .filter(({ score }) => score >= (isOnly ? LIKELY : VERY_LIKELY));
    for (const pair of pairs) {
      const isClear = pairs.every(
        (other) =>
          other === pair ||
          (other.output !== pair.output && other.path !== pair.path) ||
          pair.score - other.score > CLEAR_LEAD,
      );
      if (!isClear) continue;
      this.match(pair.output, pair.path);
      this.guessed.add(pair.output);
    }
  }

  private likeness(output: T, path: string): number {
    const code = this.options.readOutput(output);
    const source = this.load(path);
    if (code === undefined || !source) return 0;
    return similarity(code, source.text, [
      output.entry.className,
      source.className,
    ]);
  }

  private findCopies(): string[] {
    const known = new Set(
      [...this.matched.keys()].map(({ entry }) => entry.tsHash),
    );
    return this.open().flatMap((output) => {
      const own = this.ownSource(output);
      return own && known.has(this.load(own)?.hash ?? '') ? [own] : [];
    });
  }
}
