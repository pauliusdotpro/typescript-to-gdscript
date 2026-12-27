/**
 * Operator fix helper for GD-to-TS post-processing.
 * Collects TS operator type errors and produces gd.ops.X() wrappers.
 */

import * as ts from '../../../typescript/index.ts';
import { GD_OPS_BY_OPERATOR } from '../../common/gd-ops.ts';
import type { GodotClassRegistry } from '../../../typings/godot-registry.ts';
import { mayCompareContent, isEquality } from '../../ts-to-gd/equality.ts';
import type { SourceFix } from '../ts-helpers.ts';

/** TS error codes for operator type mismatches */
export const TS_OPERATOR_ERROR_CODES = new Set([
  2365, // Operator 'X' cannot be applied to types 'Y' and 'Z'.
  2362, // The left-hand side of an arithmetic operation must be of type 'any', 'number', 'bigint' or an enum type.
  2363, // The right-hand side of an arithmetic operation must be of type 'any', 'number', 'bigint' or an enum type.
]);

/** Find the innermost BinaryExpression at a given position */
export function findBinaryExpressionAt(
  sourceFile: ts.SourceFile,
  pos: number,
): ts.BinaryExpression | undefined {
  function visit(node: ts.Node): ts.BinaryExpression | undefined {
    if (node.getStart(sourceFile) > pos || node.getEnd() <= pos)
      return undefined;

    // Check children first for deeper match
    for (const child of node.getChildren(sourceFile)) {
      const found = visit(child);
      if (found) return found;
    }

    if (ts.isBinaryExpression(node)) {
      return node;
    }
    return undefined;
  }
  return visit(sourceFile);
}

/** `-v` / `+v` on a vector, color, …: `gd.ops.minus(v)` / `gd.ops.plus(v)`. */
function findSignedObjects(
  sourceFile: ts.SourceFile,
  checker: ts.TypeChecker,
): Array<{ expr: ts.PrefixUnaryExpression; replacement: string }> {
  const found: Array<{ expr: ts.PrefixUnaryExpression; replacement: string }> =
    [];
  const visit = (node: ts.Node): void => {
    // Innermost first: an outer one is seen in the next pass.
    node.forEachChild(visit);
    if (!ts.isPrefixUnaryExpression(node)) return;
    const helper = GD_OPS_BY_OPERATOR.get(
      `unary${ts.tokenToString(node.operator)}`,
    );
    const type = checker.getNonNullableType(
      checker.getTypeAtLocation(node.operand),
    );
    if (!helper || !(type.flags & ts.TypeFlags.Object)) return;
    const operand = ts.isParenthesizedExpression(node.operand)
      ? node.operand.expression
      : node.operand;
    found.push({
      expr: node,
      replacement: `gd.ops.${helper}(${operand.getText(sourceFile)})`,
    });
  };
  visit(sourceFile);
  return found;
}

/**
 * `a === b` of two arrays or dictionaries: GDScript compares what is in them,
 * TypeScript asks whether they are the same one. Two values without a type may
 * be some.
 */
function findContentComparisons(
  sourceFile: ts.SourceFile,
  checker: ts.TypeChecker,
  registry: GodotClassRegistry | undefined,
): Array<{ expr: ts.BinaryExpression; replacement: string }> {
  const found: Array<{ expr: ts.BinaryExpression; replacement: string }> = [];
  const visit = (node: ts.Node): void => {
    node.forEachChild(visit);
    if (!ts.isBinaryExpression(node)) return;
    if (!isEquality(node.operatorToken.kind)) return;
    if (!mayCompareContent({ ctx: { checker, registry } }, node)) return;
    const isEqual = !ts.tokenToString(node.operatorToken.kind)?.startsWith('!');
    const [left, right] = [node.left, node.right].map((e) =>
      e.getText(sourceFile),
    );
    found.push({
      expr: node,
      replacement: `gd.ops.${isEqual ? 'eq' : 'ne'}(${left}, ${right})`,
    });
  };
  visit(sourceFile);
  return found;
}

/**
 * Collect operator-related TS errors and produce source fixes.
 */
export function collectOperatorFixes(
  program: ts.Program,
  filePaths: Set<string>,
  registry?: GodotClassRegistry,
): Map<string, SourceFix[]> {
  const fixesByFile = new Map<string, SourceFix[]>();
  const checker = ts.getTypeChecker(program);

  for (const sourceFile of ts.getCodeFiles(program)) {
    const fileName = sourceFile.fileName;
    if (!filePaths.has(fileName)) continue;

    const diagnostics = program.getSemanticDiagnostics(sourceFile.fileName);

    // Track fixed ranges to deduplicate and prevent overlapping fixes.
    // Overlapping fixes (nested operators like `a + b * c`) corrupt positions --
    // only the innermost is fixed per pass; the outer loop catches the rest.
    const fixedRanges: Array<{ start: number; end: number }> = [];

    function overlapsExisting(start: number, end: number): boolean {
      return fixedRanges.some(
        (r) =>
          (start >= r.start && start < r.end) ||
          (end > r.start && end <= r.end) ||
          (start <= r.start && end >= r.end),
      );
    }

    // TypeScript lets any value have a sign and calls the result a number, so
    // no diagnostic points at `-velocity`; its consequences show up elsewhere.
    for (const { expr, replacement } of [
      ...findSignedObjects(sourceFile, checker),
      ...findContentComparisons(sourceFile, checker, registry),
    ]) {
      const start = expr.getStart(sourceFile);
      const end = expr.getEnd();
      if (overlapsExisting(start, end)) continue;
      const fixes = fixesByFile.get(fileName) ?? [];
      fixes.push({ start, end, replacement });
      fixesByFile.set(fileName, fixes);
      fixedRanges.push({ start, end });
    }

    for (const diag of diagnostics) {
      if (!TS_OPERATOR_ERROR_CODES.has(diag.code)) continue;

      const expr = findBinaryExpressionAt(sourceFile, diag.pos);
      if (!expr) continue;

      const exprStart = expr.getStart(sourceFile);
      const exprEnd = expr.getEnd();
      if (overlapsExisting(exprStart, exprEnd)) continue;

      const spelling = ts.tokenToString(expr.operatorToken.kind);
      // Only strict TS equality can use the GDScript comparison helpers.
      if (!spelling || spelling === '==' || spelling === '!=') continue;
      const operator =
        spelling === '===' || spelling === '!=='
          ? spelling.slice(0, -1)
          : spelling;
      const opName = GD_OPS_BY_OPERATOR.get(operator);
      // Look up comparisons as written before trying the token without `=`.
      const compoundOpName =
        !opName && operator.endsWith('=')
          ? GD_OPS_BY_OPERATOR.get(operator.slice(0, -1))
          : undefined;

      if (!opName && !compoundOpName) continue;

      const leftText = expr.left.getText(sourceFile);
      const rightText = expr.right.getText(sourceFile);

      let replacement: string;
      if (compoundOpName) {
        // a += b -> a = gd.ops.add(a, b)
        replacement = `${leftText} = gd.ops.${compoundOpName}(${leftText}, ${rightText})`;
      } else {
        replacement = `gd.ops.${opName}(${leftText}, ${rightText})`;
      }

      let fixes = fixesByFile.get(fileName);
      if (!fixes) {
        fixes = [];
        fixesByFile.set(fileName, fixes);
      }
      fixes.push({
        start: exprStart,
        end: exprEnd,
        replacement,
      });
      fixedRanges.push({ start: exprStart, end: exprEnd });
    }
  }

  return fixesByFile;
}
