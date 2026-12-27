import type * as ts from '../../typescript/index.ts';
import type { TransformContext, TransformDiagnostic } from '../common/index.ts';
import type { ModuleNames } from './module-imports.ts';
import type { GDScriptEmitter } from './emitter.ts';
import type { GeneratedFunctions } from './generated-functions.ts';
import type { GdExpr } from './precedence.ts';

/**
 * Interface exposed by TsToGdTransformer to module functions.
 * Module functions receive this delegate instead of the full class,
 * keeping the dependency surface explicit.
 */
export interface TransformerDelegate {
  readonly ctx: TransformContext;
  readonly emitter: GDScriptEmitter;
  readonly currentClassName: string;
  readonly moduleNames: ModuleNames;
  /** Functions the output needs, written at the end of the class. */
  readonly generated: GeneratedFunctions;

  // ── Expression / statement visitors ─────────────────────────
  emitExpression(node: ts.Expression): string;
  /** With its precedence, for a place an operator or a `.` is next to. */
  emitGdExpr(node: ts.Expression): GdExpr;
  visitStatement(node: ts.Statement): void;
  emitExpressionAsStatement(expr: ts.Expression): void;
  visitBlock(block: ts.Block): void;
  visitVariableStatement(node: ts.VariableStatement): void;

  // ── Prelude (`prelude.ts`)
  /** A free name for a value kept in a variable, after what it holds. */
  newLocal(node: ts.Expression): string;
  /** Operands emitted ahead of the expression they are in. */
  readonly emitted: Map<ts.Node, GdExpr>;

  // ── Parameters ──────────────────────────────────────────────
  emitParameters(params: ts.NodeArray<ts.ParameterDeclaration>): string;

  // ── Comments ────────────────────────────────────────────────
  emitLeadingComments(node: ts.Node): void;
  /** Positions of the comments `inline-comments.ts` has written. */
  readonly writtenComments: Set<number>;

  // ── String helpers ──────────────────────────────────────────
  emitStringLiteral(
    node:
      | ts.StringLiteralLikeNode
      | ts.TemplateHead
      | ts.TemplateMiddle
      | ts.TemplateTail,
  ): string;
  escapeGdString(text: string): string;

  // ── Diagnostics / position helpers ──────────────────────────
  addDiagnostic(
    node: ts.Node,
    severity: TransformDiagnostic['severity'],
    message: string,
  ): void;
  getLineAndCol(node: ts.Node): { line: number; col: number };

  // ── gd.* detection helpers ──────────────────────────────────
  isGdHelperCall(node: ts.Expression, methodName: string): boolean;

  // ── Multi-line dict helper ──────────────────────────────────
  emitMultiLineDict(entries: string[]): string;
}
