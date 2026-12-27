import * as ts from '../../typescript/index.ts';
import { classesAbove, ownMembers, subclassesOf } from './class-chain.ts';
import { wordsOf } from './fresh-names.ts';
import { newNamesOfLocals } from './local-names.ts';
import type { TransformerDelegate } from './transformer-types.ts';

/**
 * Small static functions the output needs where GDScript has no expression for
 * what the TypeScript means. They go to the end of the class that uses them,
 * once each: an inner class can't call a static function of the script around
 * it, and a file shared by all scripts would be one more thing to keep in the
 * user's project.
 */
interface GeneratedFunction {
  name: string;
  /** Its lines, tabs included. Set once it is built, as one may call itself. */
  lines: string[];
  pos: { line: number; col: number };
}

type Scope = Map<string, GeneratedFunction>;

export class GeneratedFunctions {
  private readonly scopes: Scope[] = [new Map()];

  /**
   * The name of the function that `key` stands for in the class being emitted.
   * `build` writes it the first time, given its name. `name` gets a number
   * when the file uses it already.
   */
  use(
    t: TransformerDelegate,
    node: ts.Node,
    key: string,
    name: string,
    build: (name: string) => string[],
  ): string {
    const scope = this.scopes.at(-1)!;
    const known = scope.get(key);
    if (known) return known.name;
    const free = this.freeName(t, node, name);
    const fn: GeneratedFunction = {
      name: free,
      lines: [],
      pos: t.getLineAndCol(node),
    };
    scope.set(key, fn);
    fn.lines = build(free);
    return free;
  }

  /** `name`, or with a number when it is taken. `skip` leaves some out. */
  freeName(
    t: TransformerDelegate,
    node: ts.Node,
    name: string,
    skip = 0,
  ): string {
    const own = new Set([...this.scopes.at(-1)!.values()].map((f) => f.name));
    let left = skip;
    for (let i = 1; ; i++) {
      const free = i === 1 ? name : `${name}${i}`;
      if (this.isUsed(t, node, free) || own.has(free)) continue;
      if (left-- === 0) return free;
    }
  }

  /** A name in the file, or a member of a class above or below. */
  private isUsed(t: TransformerDelegate, node: ts.Node, name: string) {
    if (wordsOf(t.ctx.sourceFile).has(name)) return true;
    if (newNamesOfLocals(t).has(name)) return true;
    const owner = ts.findAncestor(node, ts.isClassLikeDeclaration);
    if (!owner) return false;
    if (t.ctx.checker.getTypeAtLocation(owner).getProperty(name)) return true;
    const has = (cls: ts.ClassLikeDeclaration, isStatic: boolean) =>
      ownMembers(cls, name, isStatic).length > 0;
    return (
      classesAbove(t.ctx, owner).some((cls) => has(cls, true)) ||
      // A child's own would run instead.
      subclassesOf(t.ctx, owner).some(
        (cls) => has(cls, true) || has(cls, false),
      )
    );
  }

  /** An inner class begins. */
  open(): void {
    this.scopes.push(new Map());
  }

  /** It ends, and its functions go here. */
  close(t: TransformerDelegate): void {
    this.flush(t);
    this.scopes.pop();
  }

  /** Write the functions of the class that ends here. */
  flush(t: TransformerDelegate): void {
    const scope = this.scopes.at(-1)!;
    for (const { lines, pos } of scope.values()) {
      t.emitter.writeEmptyLine();
      for (const line of lines) t.emitter.writeLine(line, pos.line, pos.col);
    }
    scope.clear();
  }
}
