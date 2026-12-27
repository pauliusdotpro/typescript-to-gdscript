import ts from 'typescript-6';
import {
  isAssigned,
  isConstant,
  isJudgedByTypes,
  isTest262Error,
  withoutExport,
} from './nodes.ts';
import { Rewriter, type Adapted, type AdaptOptions } from './rewrite.ts';
import { isAmbient, isFunction, usesOwnThis } from './scopes.ts';

interface Piece {
  text: string;
  from?: number;
}

const K = ts.SyntaxKind;

export class Adapter extends Rewriter {
  adapt(options: AdaptOptions): Adapted {
    this.options = options;
    const js = this.script(true)
      .map(({ text }) => text)
      .join('\n');
    const pieces = this.script(false);
    const statements = pieces.flatMap(({ text, from }) =>
      text.split('\n').map(() => from),
    );
    return {
      godot: `${pieces.map(({ text }) => text).join('\n')}\n`,
      js,
      statements,
    };
  }

  private script(forJs: boolean): Piece[] {
    this.forJs = forJs;
    this.fields = new Map();
    const { main } = this.options;
    const top: Piece[] = [];
    const inner: Piece[] = [];
    const members: Piece[] = [];
    const body: Piece[] = this.hoistedHere(this.file).map((text) => ({ text }));
    for (const [from, statement] of this.file.statements.entries()) {
      const place = this.placeOf(statement);
      if (place === 'drop' || this.options.omit?.has(from)) continue;
      const text = this.emit(statement);
      if (place === 'top') top.push({ text, from });
      else if (place === 'inner') inner.push({ text: `export ${text}`, from });
      else if (place === 'method')
        members.push({
          text: `static ${text.replace(/^(async )?function\s*/, '$1')}`,
          from,
        });
      else body.push({ text, from });
    }
    for (const { name, kind } of this.options.observed ?? []) {
      const symbol = this.checker
        .getSymbolsInScope(this.file.endOfFileToken, ts.SymbolFlags.Value)
        .find((s) => s.name === name);
      const own = symbol ? this.named(symbol, name) : name;
      const value =
        kind === 'variable'
          ? own
          : kind === 'function'
            ? `${own}()`
            : `new ${own}()`;
      body.push({ text: `RecX.value('${name}', ${value});` });
    }
    const fields = [...this.fields].map(([name, type]) => ({
      text: `static ${name}: ${type};`,
    }));
    const namespace =
      inner.length > 0
        ? [{ text: `export namespace ${main} {` }, ...inner, { text: '}' }]
        : [];
    const own = [
      { text: `export class ${main} extends RefCounted {` },
      ...fields,
      ...members,
      { text: `${this.options.isAsync ? 'async ' : ''}run() {` },
      ...body,
      { text: '}\n}' },
    ];
    // In JavaScript the class has to be there before its namespace.
    return [
      ...top,
      ...(forJs ? [...own, ...namespace] : [...namespace, ...own]),
    ];
  }

  private placeOf(
    statement: ts.Statement,
  ): 'top' | 'inner' | 'method' | 'body' | 'drop' {
    if (ts.isExportDeclaration(statement) && !statement.moduleSpecifier)
      return 'drop';
    if (ts.isEmptyStatement(statement)) return 'drop';
    if (
      ts.isInterfaceDeclaration(statement) ||
      ts.isTypeAliasDeclaration(statement)
    )
      return 'top';
    if (
      ts.isModuleDeclaration(statement) ||
      ts.isImportDeclaration(statement) ||
      ts.isImportEqualsDeclaration(statement) ||
      ts.isExportAssignment(statement) ||
      ts.isExportDeclaration(statement) ||
      isAmbient(statement)
    ) {
      return 'top';
    }
    if (
      ts.isClassDeclaration(statement) ||
      ts.isEnumDeclaration(statement) ||
      ts.isFunctionDeclaration(statement)
    ) {
      const symbol = statement.name && this.scopes.symbolOf(statement.name);
      const place = symbol && this.scopes.places.get(symbol);
      if (place === 'inner' || place === 'method' || place === 'top')
        return place;
    }
    return 'body';
  }
  protected special(node: ts.Node): string | undefined {
    if (ts.isIdentifier(node)) return this.identifier(node);
    if (ts.isShorthandPropertyAssignment(node)) {
      const value = this.identifier(node.name);
      const own = this.file.text.slice(
        node.name.getStart(this.file),
        node.name.end,
      );
      return value === own ? undefined : `${own}: ${value}`;
    }
    if (ts.isExpressionStatement(node)) return this.expressionStatement(node);
    if (ts.isCallExpression(node)) return this.call(node);
    if (
      ts.isThrowStatement(node) &&
      this.options.throwFails &&
      isTest262Error(node.expression)
    ) {
      return `RecX.fail('${this.lineOf(node)}');`;
    }
    if (ts.isVariableStatement(node) && !isAmbient(node))
      return this.variables(node.declarationList, node.parent) ?? '';
    if (ts.isVariableDeclarationList(node) && !isAmbient(node.parent))
      return this.loopHead(node);
    if (ts.isForStatement(node)) return this.forLoop(node);
    if (ts.isVariableDeclaration(node)) return this.declaration(node);
    if (ts.isParameter(node)) return this.parameter(node);
    if (ts.isPropertyDeclaration(node)) return this.property(node);
    if (ts.isBlock(node) || ts.isClassStaticBlockDeclaration(node))
      return this.block(node);
    if (ts.isFunctionDeclaration(node)) return this.functionDeclaration(node);
    if (ts.isFunctionExpression(node)) return this.lambda(node);
    if (ts.isClassDeclaration(node)) return this.classDeclaration(node);
    if (ts.isEnumDeclaration(node)) return withoutExport(this.splice(node));
    return this.options.ported ? this.ported(node) : undefined;
  }
  private expressionStatement(
    node: ts.ExpressionStatement,
  ): string | undefined {
    const call = node.expression;
    if (!ts.isCallExpression(call) || !ts.isIdentifier(call.expression))
      return undefined;
    const [test] = call.arguments;
    if (call.expression.text !== 'asyncTest' || !test || !isFunction(test))
      return undefined;
    return test.body && ts.isBlock(test.body)
      ? this.emit(test.body)
      : undefined;
  }

  /** The assertions of test262. */
  private call(node: ts.CallExpression): string | undefined {
    const args = (count: number) =>
      node.arguments
        .slice(0, count)
        .map((arg) =>
          ts.isIdentifier(arg) && arg.text === 'undefined'
            ? 'null'
            : this.emit(arg),
        )
        .join(', ');
    const { expression } = node;
    if (
      ts.isIdentifier(expression) &&
      expression.text === 'assert' &&
      this.isHarness(expression)
    )
      return `RecX.ok(${args(1)})`;
    if (!ts.isPropertyAccessExpression(expression)) return undefined;
    const { name, expression: target } = expression;
    if (
      ts.isIdentifier(target) &&
      target.text === 'assert' &&
      this.isHarness(target)
    ) {
      if (name.text === 'sameValue') return `RecX.same(${args(2)})`;
      if (name.text === 'notSameValue') return `RecX.not_same(${args(2)})`;
      if (name.text === 'compareArray') return `RecX.same_list(${args(2)})`;
      if (name.text === 'throws' && node.arguments[1])
        return `RecX.throws(${this.emit(node.arguments[1])})`;
    }
    return undefined;
  }

  private isHarness(name: ts.Identifier): boolean {
    return !this.scopes.symbolOf(name)?.declarations?.length;
  }

  private lineOf(node: ts.Node): string {
    return `line ${this.file.getLineAndCharacterOfPosition(node.getStart(this.file)).line + 1}`;
  }
  // ─── Functions and classes ─────────────────────────────────

  private functionDeclaration(
    node: ts.FunctionDeclaration,
  ): string | undefined {
    const symbol = node.name && this.scopes.symbolOf(node.name);
    const isMethod = symbol && this.scopes.places.get(symbol) === 'method';
    if (isMethod || !this.options.ported || !node.name || !node.body)
      return withoutExport(this.splice(node));
    if (node.asteriskToken || usesOwnThis(node) || this.refersToItself(node))
      return undefined;
    return `const ${this.identifier(node.name)} = ${this.arrow(node)};`;
  }

  private lambda(node: ts.FunctionExpression): string | undefined {
    if (node.asteriskToken || usesOwnThis(node) || this.refersToItself(node))
      return undefined;
    // An arrow at the start of a call needs parentheses.
    const { parent } = node;
    const bare = ts.isCallExpression(parent) && parent.expression === node;
    return bare || ts.isPropertyAccessExpression(parent)
      ? `(${this.arrow(node)})`
      : this.arrow(node);
  }

  private arrow(node: ts.FunctionDeclaration | ts.FunctionExpression): string {
    const isAsync = node.modifiers?.some((m) => m.kind === K.AsyncKeyword);
    const types = node.typeParameters
      ? `<${node.typeParameters.map((t) => this.emit(t)).join(', ')}>`
      : '';
    const parameters = node.parameters.map((p) => this.emit(p)).join(', ');
    const returns = node.type ? `: ${this.emit(node.type)}` : '';
    return `${isAsync ? 'async ' : ''}${types}(${parameters})${returns} => ${this.emit(node.body!)}`;
  }

  private refersToItself(
    node: ts.FunctionDeclaration | ts.FunctionExpression,
  ): boolean {
    if (!node.name) return false;
    const own = this.checker.getSymbolAtLocation(node.name);
    let found = false;
    const visit = (child: ts.Node): void => {
      if (
        ts.isIdentifier(child) &&
        this.checker.getSymbolAtLocation(child) === own
      )
        found = true;
      ts.forEachChild(child, visit);
    };
    visit(node.body!);
    return found;
  }

  private classDeclaration(node: ts.ClassDeclaration): string {
    let text = withoutExport(this.splice(node));
    if (this.options.ported) text = this.withFields(node, text);
    const isNested = node.heritageClauses?.some(
      (h) => h.token === K.ExtendsKeyword,
    );
    if (isNested || this.forJs || !node.name) return text;
    // Every class has a parent in Godot.
    const name = this.identifier(node.name);
    const from = text.indexOf(name, text.search(/\bclass\b/)) + name.length;
    const params = node.typeParameters ? text.indexOf('>', from) + 1 : from;
    return `${text.slice(0, params)} extends RefCounted${text.slice(params)}`;
  }

  /** TypeScript wants every `this.x` declared. */
  private withFields(node: ts.ClassDeclaration, text: string): string {
    const missing = new Set<string>();
    const type =
      node.name &&
      this.checker.getDeclaredTypeOfSymbol(
        this.checker.getSymbolAtLocation(node.name)!,
      );
    const visit = (child: ts.Node): void => {
      if (
        ts.isPropertyAccessExpression(child) &&
        child.expression.kind === K.ThisKeyword &&
        isAssigned(child)
      ) {
        if (ts.isIdentifier(child.name) && !type?.getProperty(child.name.text))
          missing.add(child.name.text);
      }
      ts.forEachChild(child, visit);
    };
    node.members.forEach(
      (m) =>
        !ts
          .getModifiers(m as ts.MethodDeclaration)
          ?.some((x) => x.kind === K.StaticKeyword) && visit(m),
    );
    const end = text.lastIndexOf('}');
    return missing.size === 0
      ? text
      : `${text.slice(0, end)}\n${[...missing].map((n) => `${n}: any;`).join(' ')}\n}`;
  }

  // ─── The second pass ───────────────────────────────────────

  private ported(node: ts.Node): string | undefined {
    if (
      isConstant(node) &&
      this.options.typing === 'any' &&
      isJudgedByTypes(node)
    ) {
      return `RecX.id(${this.splice(node)})`;
    }
    if (ts.isVoidExpression(node) && ts.isNumericLiteral(node.expression))
      return 'null';
    if (
      ts.isPropertyAccessExpression(node) &&
      node.name.text === 'length' &&
      !node.questionDotToken &&
      !isAssigned(node)
    ) {
      return `len(${this.emit(node.expression)})`;
    }
    if (
      ts.isMethodDeclaration(node) &&
      ts.isObjectLiteralExpression(node.parent) &&
      ts.isIdentifier(node.name)
    ) {
      if (node.asteriskToken || usesOwnThis(node) || !node.body)
        return undefined;
      return `${this.identifier(node.name)}: ${this.arrow(node as unknown as ts.FunctionExpression)}`;
    }
    if (
      ts.isPropertyAccessExpression(node) &&
      ts.isCallExpression(node.parent) &&
      node.parent.expression === node
    ) {
      const names: Record<string, string> = {
        push: 'append',
        unshift: 'push_front',
        pop: 'pop_back',
        shift: 'pop_front',
      };
      const name = Object.hasOwn(names, node.name.text)
        ? names[node.name.text]
        : undefined;
      const adds = node.name.text === 'push' || node.name.text === 'unshift';
      // These give no length in Godot, and take one value.
      if (
        !name ||
        (adds &&
          !(
            ts.isExpressionStatement(node.parent.parent) &&
            node.parent.arguments.length === 1
          ))
      )
        return undefined;
      if (
        this.scopes
          .symbolOf(node.name)
          ?.declarations?.some((d) => d.getSourceFile() === this.file)
      )
        return undefined;
      return `${this.emit(node.expression)}.${name}`;
    }
    return undefined;
  }
}
