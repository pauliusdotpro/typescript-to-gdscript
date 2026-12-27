import ts from 'typescript-6';
import { isExpression, lastName, namesIn } from './nodes.ts';
import { isAmbient, scopesOf, type Scopes } from './scopes.ts';
import { typeFor, type Typing } from './types.ts';

/** A test in the form of a script for tstogd: a class with `run()`. */
export interface Adapted {
  godot: string;
  /** The same for JavaScript, which must record what the test itself does. */
  js: string;
  /** For every line of `godot`, the statement of the test it comes from. */
  statements: (number | undefined)[];
}

export interface AdaptOptions {
  main: string;
  typing: Typing;
  /**
   * The second pass: Godot's names for `length`, `push` and so on, `null` for
   * `undefined`, lambdas for nested functions.
   */
  ported: boolean;
  /** `throw new Test262Error` ends the test, or is what the test is about. */
  throwFails: boolean;
  /** Record these at the end. */
  observed?: readonly Observed[];
  isAsync: boolean;
  /** Statements of the top level to leave out, by number. */
  omit?: ReadonlySet<number>;
}

/** A variable, or a function or class that needs no arguments. */
export interface Observed {
  name: string;
  kind: 'variable' | 'function' | 'class';
}

/** Writes a test anew, node by node, with its variables where they can live. */
export abstract class Rewriter {
  protected readonly scopes: Scopes;
  protected options!: AdaptOptions;
  protected forJs = false;
  protected fields = new Map<string, string>();
  protected readonly file: ts.SourceFile;
  protected readonly checker: ts.TypeChecker;

  constructor(file: ts.SourceFile, checker: ts.TypeChecker) {
    this.file = file;
    this.checker = checker;
    this.scopes = scopesOf(file, checker);
  }

  /** The text of a node that has to change, or nothing. */
  protected abstract special(node: ts.Node): string | undefined;

  /** The name as the adapted script has to write it. */
  protected named(symbol: ts.Symbol | undefined, name: string): string {
    const place = symbol && this.scopes.places.get(symbol);
    return place && place !== 'local' && place !== 'top'
      ? `${this.options.main}.${name}`
      : name;
  }

  protected emit(node: ts.Node): string {
    return this.special(node) ?? this.splice(node);
  }

  /** The text of a node, with its children rewritten. */
  protected splice(node: ts.Node): string {
    const { text } = this.file;
    const children: ts.Node[] = [];
    ts.forEachChild(node, (child) => void children.push(child));
    children.sort((a, b) => a.pos - b.pos);
    let from = node.getStart(this.file);
    let out = '';
    for (const child of children) {
      const start = child.getStart(this.file);
      if (start < from || child.end <= start) continue;
      out += text.slice(from, start) + this.emit(child);
      from = child.end;
    }
    return out + text.slice(from, node.end);
  }
  protected identifier(node: ts.Identifier): string {
    const { parent } = node;
    // Not `node.text`, which has no escapes any more.
    const written = this.file.text.slice(node.getStart(this.file), node.end);
    if (node.text === 'undefined' && this.options.ported && isExpression(node))
      return 'null';
    if (
      this.options.ported &&
      !this.scopes
        .symbolOf(node)
        ?.declarations?.some((d) => d.getSourceFile() === this.file) &&
      isExpression(node)
    ) {
      if (node.text === 'NaN') return 'NAN';
      if (node.text === 'Infinity') return 'INF';
      if (node.text === 'isNaN') return 'is_nan';
    }
    if (node.text === '$DONE') return 'RecX.done';
    // A name, not a use of one.
    if (
      (ts.isPropertyAccessExpression(parent) || ts.isQualifiedName(parent)) &&
      lastName(parent) === node
    )
      return written;
    if (
      'name' in parent &&
      parent.name === node &&
      !ts.isShorthandPropertyAssignment(parent)
    ) {
      const variable =
        ts.isVariableDeclaration(parent) || ts.isBindingElement(parent);
      if (!variable) return written;
    }
    return this.named(this.scopes.symbolOf(node), written);
  }
  // ─── Declarations ──────────────────────────────────────────

  /** `let x: any;` for what is declared later, or more than once. */
  protected hoistedHere(around: ts.Node): string[] {
    return (this.scopes.hoisted.get(around) ?? []).map(
      (symbol) => `let ${symbol.name}: any;`,
    );
  }

  protected block(
    node: ts.Block | ts.ClassStaticBlockDeclaration,
  ): string | undefined {
    const hoisted = this.hoistedHere(ts.isBlock(node) ? node.parent : node);
    if (hoisted.length === 0) return undefined;
    const text = this.splice(node);
    const open = text.indexOf('{') + 1;
    return `${text.slice(0, open)}\n${hoisted.join('\n')}${text.slice(open)}`;
  }

  /** `let` and `const` as they are, and assignments to what lives elsewhere. */
  protected variables(
    list: ts.VariableDeclarationList,
    around: ts.Node,
  ): string | undefined {
    const moves = list.declarations.map((d) => this.moves(d));
    if (!moves.some(Boolean))
      return `${this.keyword(list)} ${list.declarations.map((d) => this.emit(d)).join(', ')};`;
    const parts = list.declarations.map((d, i) => {
      if (!moves[i]) return `${this.keyword(list)} ${this.emit(d)};`;
      this.declareField(d);
      if (!d.initializer) return '';
      const text = `${this.emit(d.name)} = ${this.emit(d.initializer)}`;
      return ts.isObjectBindingPattern(d.name) ? `(${text});` : `${text};`;
    });
    const text = parts.filter(Boolean).join(' ');
    return ts.isBlock(around) ||
      ts.isSourceFile(around) ||
      ts.isCaseOrDefaultClause(around) ||
      parts.length === 1
      ? text || ';'
      : `{ ${text} }`;
  }

  protected keyword(list: ts.VariableDeclarationList): string {
    const flags = list.flags & ts.NodeFlags.BlockScoped;
    if (flags === 0 || flags === ts.NodeFlags.Let) return 'let';
    return this.file.text
      .slice(
        list.getStart(this.file),
        list.declarations[0]!.getStart(this.file),
      )
      .trim();
  }

  protected moves(d: ts.VariableDeclaration): boolean {
    return namesIn(d.name).some((name) => {
      const symbol = this.scopes.symbolOf(name);
      return (
        !!symbol &&
        (this.scopes.places.get(symbol) === 'static' ||
          this.scopes.isHoisted(symbol))
      );
    });
  }

  protected declareField(d: ts.VariableDeclaration): void {
    for (const name of namesIn(d.name)) {
      const symbol = this.scopes.symbolOf(name);
      if (
        !symbol ||
        this.scopes.places.get(symbol) !== 'static' ||
        this.fields.has(name.text)
      )
        continue;
      const written = symbol
        .declarations!.map((s) => ts.isVariableDeclaration(s) && s.type)
        .find(Boolean);
      const typed = written
        ? this.emit(written)
        : typeFor(this.checker, name, 'inferred');
      this.fields.set(
        name.text,
        this.options.typing === 'inferred' || written
          ? (typed ?? 'any')
          : 'any',
      );
    }
  }

  protected loopHead(list: ts.VariableDeclarationList): string | undefined {
    if (list.declarations.some((d) => this.moves(d))) {
      return list.declarations
        .map((d) => {
          this.declareField(d);
          return (
            this.emit(d.name) +
            (d.initializer ? ` = ${this.emit(d.initializer)}` : '')
          );
        })
        .join(', ');
    }
    return `${this.keyword(list)} ${list.declarations.map((d) => this.emit(d)).join(', ')}`;
  }

  protected forLoop(node: ts.ForStatement): string | undefined {
    const { initializer: list, parent } = node;
    if (
      !list ||
      !ts.isVariableDeclarationList(list) ||
      !(ts.isBlock(parent) || ts.isSourceFile(parent))
    )
      return undefined;
    if (
      list.declarations.length < 2 ||
      !list.declarations.every((d) => this.moves(d))
    )
      return undefined;
    const part = (n: ts.Node | undefined) => (n ? this.emit(n) : '');
    return `${this.variables(list, parent)}\nfor (; ${part(node.condition)}; ${part(node.incrementor)}) ${part(node.statement)}`;
  }

  protected declaration(d: ts.VariableDeclaration): string | undefined {
    if (d.type || !ts.isIdentifier(d.name) || isAmbient(d)) return undefined;
    if (
      ts.isForInStatement(d.parent.parent) ||
      ts.isForOfStatement(d.parent.parent)
    )
      return undefined;
    const type = typeFor(
      this.checker,
      d.name,
      this.options.typing,
      d.initializer,
    );
    if (!type) return undefined;
    return `${this.emit(d.name)}: ${type}${d.initializer ? ` = ${this.emit(d.initializer)}` : ''}`;
  }

  protected parameter(p: ts.ParameterDeclaration): string | undefined {
    if (p.type || ts.isIndexSignatureDeclaration(p.parent)) return undefined;
    const arrow =
      ts.isArrowFunction(p.parent) &&
      this.file.text[p.parent.parameters.pos - 1] !== '(';
    const type = typeFor(
      this.checker,
      p.name,
      this.options.typing,
      p.initializer,
    );
    if (!type) return undefined;
    const typed =
      `${p.dotDotDotToken ? '...' : ''}${this.emit(p.name)}${p.questionToken ? '?' : ''}: ${p.dotDotDotToken ? 'any[]' : type}` +
      (p.initializer ? ` = ${this.emit(p.initializer)}` : '');
    return arrow ? `(${typed})` : typed;
  }

  protected property(p: ts.PropertyDeclaration): string | undefined {
    if (p.type) return undefined;
    const type = typeFor(
      this.checker,
      p.name,
      this.options.typing,
      p.initializer,
    );
    if (!type) return undefined;
    const start = this.file.text.slice(
      p.getStart(this.file),
      p.name.getStart(this.file),
    );
    return `${start}${this.emit(p.name)}: ${type}${p.initializer ? ` = ${this.emit(p.initializer)}` : ''};`;
  }
}
