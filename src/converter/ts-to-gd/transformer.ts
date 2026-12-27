import * as ts from '../../typescript/index.ts';
import type {
  TransformContext,
  TransformResult,
  TransformDiagnostic,
} from '../common/index.ts';
import { processImports, type ImportEntry } from './imports.ts';
import { processModuleImports, type ModuleNames } from './module-imports.ts';
import { defaultValue } from './module-default.ts';
import { emitModule, isModuleFile } from './modules.ts';
import { GDScriptEmitter } from './emitter.ts';
import type { TransformerDelegate } from './transformer-types.ts';
import { emitClassMembers } from './class-body.ts';
import { emitClassHeader } from './class-header.ts';
import { collectLiftedNames, emitFileScopeNamespace } from './file-scope.ts';
import { hasDeclareModifier } from '../common/gd-names.ts';
import {
  isErasedFileStatement,
  reportCodeWithoutScriptClass,
} from './erased-statements.ts';
import { emitParameters as emitParametersImpl } from './parameters.ts';
import {
  emitExpressionAsStatement as emitExpressionAsStatementImpl,
  visitBlock as visitBlockImpl,
  visitStatement as visitStatementImpl,
  visitVariableStatement as visitVariableStatementImpl,
} from './statements.ts';
import { emitInnerComments } from './inline-comments.ts';
import { emitLeadingComments as emitLeadingCommentsImpl } from './comments.ts';
import {
  emitStringLiteral as emitStringLiteralImpl,
  escapeGdString as escapeGdStringImpl,
} from './literals.ts';
import type { GdExpr } from './precedence.ts';
import {
  emitExpression as emitExpressionImpl,
  emitGdExpr as emitGdExprImpl,
  emitMultiLineDict as emitMultiLineDictImpl,
} from './expressions.ts';
import { checkSourceReferences } from './promises.ts';
import { checkTraps } from './traps/index.ts';
import { newName } from './fresh-names.ts';
import { GeneratedFunctions } from './generated-functions.ts';

/** After what it holds. A guard calls its value `_value` (`switch.ts`). */
function nameFor(node: ts.Expression): string {
  const name = lastNameIn(node);
  return /^value\d*$/.test(name) ? 'val' : name;
}

function lastNameIn(node: ts.Expression): string {
  let n: ts.Node = node;
  for (;;) {
    if (ts.isIdentifier(n)) return n.text.replace(/^_+/, '') || 'val';
    if (ts.isPropertyAccessExpression(n)) n = n.name;
    else if (ts.isCallExpression(n) || ts.isNonNullExpression(n))
      n = n.expression;
    else if (ts.isParenthesizedExpression(n) || ts.isAsExpression(n))
      n = n.expression;
    else if (ts.isPostfixUnaryExpression(n) || ts.isPrefixUnaryExpression(n))
      n = n.operand;
    else if (ts.isElementAccessExpression(n)) return 'item';
    else return 'val';
  }
}

export interface TransformerOptions {
  sourceMap: boolean;
}

/**
 * Transforms a TypeScript AST into GDScript code.
 *
 * The class acts as the orchestrator: it owns the emitter and
 * context, implements `TransformerDelegate`, and dispatches each
 * top-level statement to the appropriate module emitter.
 *
 * Major responsibilities split across modules:
 *   - `class-header.ts` — `emitClassHeader`
 *   - `class-body.ts`   — `emitClassMembers`
 *   - `file-scope.ts`   — `emitFileScopeNamespace` + the four
 *                          lifting emitters (const / enum / class /
 *                          namespace body) + `collectLiftedNames`
 *   - `class-members.ts` — per-member emitters (signal / enum /
 *                          property / method / ctor / accessor)
 *   - `expressions.ts` / `statements.ts` / `parameters.ts` —
 *                          expression, statement, and parameter emitters
 */
export class TsToGdTransformer implements TransformerDelegate {
  readonly ctx: TransformContext;
  readonly emitter: GDScriptEmitter;
  private opts: TransformerOptions;
  private _currentClassName: string = '';
  /**
   * Local-name → import entry, populated once at the start of
   * `transform()` and reused across `emitClassHeader` (extends
   * rewrite) and field-conflict checks. Empty when the file has no
   * preload-worthy imports — see `processImports` for the inclusion
   * rules.
   */
  private _importMap: Map<string, ImportEntry> = new Map();
  /**
   * Pre-rendered `const X = preload("res://…")` lines emitted between
   * `class_name` and the class body. Order preserved from source.
   */
  private _importConsts: string[] = [];
  /** Constants for the plain modules this file uses (`module-imports.ts`). */
  moduleNames: ModuleNames = new Map();
  readonly writtenComments = new Set<number>();
  readonly generated = new GeneratedFunctions();
  readonly emitted = new Map<ts.Node, GdExpr>();
  /**
   * Names that lift into the script class body — file-scope `const`,
   * `enum`, `class`, and the same names re-exposed via a paired
   * `namespace`. Class fields/methods that collide with any of these
   * trigger a hard error during `emitClassHeader`. Populated once
   * per file in `visitSourceFile` before any emission begins so the
   * collision check can run before the first body line is written.
   */
  private _liftedNames: Set<string> = new Set();

  /** Where a failure of the converter itself is reported. */
  private _lastNode: ts.Node;

  get currentClassName(): string {
    return this._currentClassName;
  }

  constructor(ctx: TransformContext, opts: TransformerOptions) {
    this.ctx = ctx;
    this.opts = opts;
    this._lastNode = ctx.sourceFile;
    const gdFilePath = ctx.filePath.replace(/\.ts$/, '.gd');
    this.emitter = new GDScriptEmitter(
      ctx.filePath,
      gdFilePath,
      opts.sourceMap,
    );
  }

  /**
   * Convert the file. A bug in the converter comes back as a diagnostic at the
   * code it was working on: a file it can't convert must not stop the others.
   */
  transform(): TransformResult {
    try {
      this.convert();
    } catch (error) {
      if (error instanceof ts.TypeScriptStopped) throw error;
      const reason = error instanceof Error ? error.message : String(error);
      this.addDiagnostic(
        this._lastNode,
        'error',
        `The converter crashed here, which is a bug in it: ${reason}`,
      );
    }
    return {
      code: this.emitter.getOutput(),
      sourceMap: this.emitter.getSourceMap(),
      diagnostics: this.ctx.diagnostics,
    };
  }

  private convert(): void {
    if (this.opts.sourceMap) {
      this.emitter.setSourceContent(this.ctx.sourceFile.getFullText());
    }

    // Build the import map BEFORE visiting any statements so the
    // class-emit path can consult it for `extends`-rewrites and the
    // member-emit path can flag field-name conflicts.
    const imports = processImports(this.ctx.sourceFile, this.ctx);
    this._importMap = imports.importMap;
    this._importConsts = imports.consts;
    this.moduleNames = processModuleImports(
      this.ctx.sourceFile,
      this.ctx,
      imports,
    );
    for (const err of imports.errors) {
      this.ctx.diagnostics.push(err);
    }

    // See source references in type declarations and other erased code.
    checkSourceReferences(this);
    checkTraps(this);

    this.visitSourceFile(this.ctx.sourceFile);
    this.generated.flush(this);
    // Every lambda body reserved during emission must have been
    // written by now; one left over means an expression string was
    // built and dropped, taking a function body with it. Next to an error
    // that is expected: what it reports is replaced in the output.
    if (!this.ctx.diagnostics.some((d) => d.severity === 'error')) {
      this.emitter.assertBlocksDrained();
    }
  }

  // ---- TransformerDelegate: delegated to modules ----

  emitExpression(node: ts.Expression): string {
    return emitExpressionImpl(this, node);
  }

  emitGdExpr(node: ts.Expression): GdExpr {
    this._lastNode = node;
    return emitGdExprImpl(this, node);
  }

  visitStatement(node: ts.Statement): void {
    this._lastNode = node;
    visitStatementImpl(this, node);
  }

  emitExpressionAsStatement(expr: ts.Expression): void {
    emitExpressionAsStatementImpl(this, expr);
  }

  visitBlock(block: ts.Block): void {
    visitBlockImpl(this, block);
  }

  visitVariableStatement(node: ts.VariableStatement): void {
    visitVariableStatementImpl(this, node);
  }

  newLocal(node: ts.Expression): string {
    return newName(this, node, `_${nameFor(node)}`);
  }

  emitParameters(params: ts.NodeArray<ts.ParameterDeclaration>): string {
    return emitParametersImpl(this, params);
  }

  emitLeadingComments(node: ts.Node): void {
    emitLeadingCommentsImpl(this, node);
  }

  emitStringLiteral(node: Parameters<typeof emitStringLiteralImpl>[1]): string {
    return emitStringLiteralImpl(this, node);
  }

  escapeGdString(text: string): string {
    return escapeGdStringImpl(text);
  }

  addDiagnostic(
    node: ts.Node,
    severity: TransformDiagnostic['severity'],
    message: string,
  ): void {
    const { line, col } = this.getLineAndCol(node);
    // `col` is 0-based (source-map-native — the emitter below feeds
    // it into a source-map entry as-is). `TransformDiagnostic.column`
    // is 1-based per its documented convention (matches the CLI's
    // `line:col` display and what IDEs/editors expect). Add 1 on
    // the way into the diagnostic, leaving the source-map write
    // below untouched.
    const column = col + 1;
    // A node can be emitted more than once (the step of a C-style `for`), and
    // is still one problem.
    const reported = this.ctx.diagnostics.some(
      (d) =>
        d.message === message &&
        d.severity === severity &&
        d.line === line &&
        d.column === column,
    );
    if (!reported) {
      this.ctx.diagnostics.push({
        message,
        severity,
        file: this.ctx.filePath,
        line,
        column,
      });
    }
    // Emit inline error comment in output for --emit-on-error visibility
    if (severity === 'error') {
      this.emitter.capture(() =>
        this.emitter.writeLine(`# ERROR: ${message}`, line, col),
      );
    }
  }

  getLineAndCol(node: ts.Node): { line: number; col: number } {
    const { line, character } =
      this.ctx.sourceFile.getLineAndCharacterOfPosition(
        node.getStart(this.ctx.sourceFile),
      );
    // `line` is 1-based to match `TransformDiagnostic`'s line
    // convention and the GDScriptEmitter's line numbering; `col`
    // stays 0-based because the source-map spec is 0-based and the
    // emitter feeds this directly into source-map entries.
    // `addDiagnostic` does the `+1` when lifting to a diagnostic
    // (whose `column` IS 1-based — see `TransformDiagnostic` in
    // `common/index.ts`).
    return { line: line + 1, col: character };
  }

  isGdHelperCall(node: ts.Expression, methodName: string): boolean {
    if (!ts.isCallExpression(node)) return false;
    if (!ts.isPropertyAccessExpression(node.expression)) return false;
    const obj = node.expression.expression;
    return (
      ts.isIdentifier(obj) &&
      obj.text === 'gd' &&
      node.expression.name.text === methodName
    );
  }

  emitMultiLineDict(entries: string[]): string {
    return emitMultiLineDictImpl(this, entries);
  }

  // ---- Source File ----
  //
  // Conversion model: the GDScript file IS the script class. The file's
  // header (`extends`, `class_name`, import-driven `const … = preload(…)`
  // lines) gets emitted once at the very top of the GD output —
  // regardless of where the user's `class Foo {}` appears in the TS
  // source. Then we walk the file's top-level statements in source
  // order, dispatching each to the right emitter; the script class
  // statement triggers a walk of its body members.
  //
  // File-scope statements OUTSIDE an `export namespace Foo { ... }`
  // block error with a migration-guidance message — users expressing
  // class-level consts / enums / inner classes must wrap them in the
  // script-class-paired namespace. Inside the namespace, the
  // `file-scope.ts` emitters take over.

  private visitSourceFile(sf: ts.SourceFile): void {
    // Identify the script class — it's the single `export class` in
    // the file. Non-exported file-scope classes are inner-class lifts
    // (handled inside the namespace dispatch in `file-scope.ts`), not
    // duplicate script-class candidates.
    const classDecls = sf.statements
      .filter(ts.isClassDeclaration)
      .filter((c) => !hasDeclareModifier(c));
    const exportedClasses = classDecls.filter((c) =>
      c.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword),
    );
    if (exportedClasses.length > 1) {
      for (const cls of exportedClasses.slice(1)) {
        this.addDiagnostic(
          cls,
          'error',
          'Only one `export class` is allowed per file: it becomes the script class. Put this one in a file of its own, or in the ' +
            `\`export namespace ${exportedClasses[0]!.name?.text ?? 'ScriptClass'} { ... }\` block, where it becomes an inner class.`,
        );
      }
    }
    const scriptClass = exportedClasses[0];
    if (!scriptClass && isModuleFile(sf)) {
      emitModule(sf, this, this._importConsts);
      return;
    }
    if (!scriptClass) {
      // No script to emit into: fine for a types-only module, an error
      // for any code that would otherwise vanish.
      reportCodeWithoutScriptClass(sf, this);
      return;
    }

    // Pre-walk: collect every name that lifts into the script class
    // body (file-scope const/enum/class + direct namespace exports).
    // Used by `emitClassHeader` to flag any class field/method whose
    // name collides with one of these.
    this._liftedNames = collectLiftedNames(sf, scriptClass);

    // Leading comments on the script class — e.g. `@gd.eval: @tool`
    // magic comments — must surface BEFORE the header (`@tool`
    // precedes `extends`/`class_name` in idiomatic GDScript). Emitted
    // once here; `emitClassMembers` does NOT re-emit them.
    this.emitLeadingComments(scriptClass);
    emitInnerComments(this, scriptClass);

    // Emit the class header up front. Imports were processed in
    // `transform()` and surface here as `_importConsts` lines. The
    // header emitter returns the resolved class name so we can
    // update `_currentClassName` — downstream type lookups
    // (`Foo.X` qualifier resolution) read it off the delegate.
    this._currentClassName = emitClassHeader(scriptClass, this, {
      importMap: this._importMap,
      liftedNames: this._liftedNames,
      importConsts: this._importConsts,
    });

    const value = defaultValue(this.ctx.checker, sf);
    if (value) {
      this.addDiagnostic(
        value,
        'error',
        'A file with an `export class` is the script of that class, which has ' +
          'no place for another default value. Export it by name from a file ' +
          'of its own.',
      );
    }

    // Top-down dispatch over file statements. The script class
    // statement triggers body emission; file-scope lifts inside the
    // script-class-paired namespace flow through `emitFileScopeNamespace`.
    for (const statement of sf.statements) {
      if (isErasedFileStatement(statement)) continue;
      if (ts.isClassDeclaration(statement)) {
        if (statement === scriptClass) {
          emitClassMembers(statement, this);
        } else {
          // File-scope (non-script) classes are no longer supported
          // outside a namespace. Wrap them in an
          // `export namespace ScriptClass { ... }` block so the
          // member dispatch lifts them as GDScript inner classes.
          const name = statement.name?.text ?? '<anonymous>';
          this.addDiagnostic(
            statement,
            'error',
            `File-scope class '${name}' is not supported. Move it inside an \`export namespace ${scriptClass.name?.text ?? 'ScriptClass'} { ... }\` block — its members will lift into the GDScript script class as an inner class.`,
          );
        }
        continue;
      }
      if (ts.isVariableStatement(statement)) {
        const declNames = statement.declarationList.declarations
          .map((d) => (d.name && ts.isIdentifier(d.name) ? d.name.text : '?'))
          .join(', ');
        this.addDiagnostic(
          statement,
          'error',
          `File-scope \`const\`/\`let\`/\`var\` (${declNames}) is not supported. Move it inside an \`export namespace ${scriptClass.name?.text ?? 'ScriptClass'} { export const ... }\` block to lift into the GDScript script class as a class const.`,
        );
        continue;
      }
      if (ts.isEnumDeclaration(statement)) {
        this.addDiagnostic(
          statement,
          'error',
          `File-scope \`enum ${statement.name.text}\` is not supported. Move it inside an \`export namespace ${scriptClass.name?.text ?? 'ScriptClass'} { export enum ${statement.name.text} { ... } }\` block to lift into the GDScript script class as an enum.`,
        );
        continue;
      }
      if (ts.isModuleDeclaration(statement)) {
        // TS namespace at file scope. Must pair with the script class
        // by name — its members lift into the script class body.
        emitFileScopeNamespace(statement, scriptClass, this, this._importMap);
        continue;
      }
      this.addDiagnostic(
        statement,
        'error',
        `Top-level statement outside class is not supported: ${ts.SyntaxKind[statement.kind]}`,
      );
    }
  }
}
