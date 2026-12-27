/**
 * Divisions for GD-to-TS post-processing. GDScript drops the fraction of two
 * ints, TypeScript never does, so a division whose result doesn't go straight
 * into an `int` has to say so: `int(a / b)`. Where the kinds aren't known,
 * `gd.ops.div(a, b)` leaves the choice to GDScript, as it was.
 */

import * as ts from '../../../typescript/index.ts';
import type { GodotClassRegistry } from '../../../typings/godot-registry.ts';
import { isNumberType } from '../../common/number-type.ts';
import { buildDiagnosticsTypeInfo } from '../../ts-to-gd/diagnostics.ts';
import { isIntSum, isScaled } from '../../ts-to-gd/number-place.ts';
import { TsToGdTransformer } from '../../ts-to-gd/transformer.ts';
import type { SourceFix } from '../ts-helpers.ts';
import { InferredTypeReader } from './inferred-types.ts';

/** `a / b` and `2 ** n`: what two ints give here has no fraction. */
function isAffected(node: ts.BinaryExpression): boolean {
  switch (node.operatorToken.kind) {
    case ts.SyntaxKind.SlashToken:
    case ts.SyntaxKind.SlashEqualsToken:
      return true;
    case ts.SyntaxKind.AsteriskAsteriskToken:
      return !ts.isNumericLiteral(node.right);
    default:
      return false;
  }
}

export function collectDivisionFixes(
  program: ts.Program,
  filePaths: Set<string>,
  registry: GodotClassRegistry | undefined,
): Map<string, SourceFix[]> {
  const fixesByFile = new Map<string, SourceFix[]>();
  const checker = ts.getTypeChecker(program);
  const reader = new InferredTypeReader(checker, registry, false);

  for (const sourceFile of ts.getCodeFiles(program)) {
    if (!filePaths.has(sourceFile.fileName)) continue;
    const { fileName } = sourceFile;
    // Only asked where a value goes, it converts nothing.
    const converter = new TsToGdTransformer(
      {
        program,
        checker,
        sourceFile,
        filePath: fileName,
        diagnostics: [],
        diagInfo: buildDiagnosticsTypeInfo(registry),
        registry,
        tsDir: '',
        gdDir: '',
        projectRoot: '',
        lib: false,
        externalPackages: [],
      },
      { sourceMap: false },
    );

    const kindOf = (node: ts.Expression) => {
      const type = checker.getTypeAtLocation(node);
      if (!(type.flags & ts.TypeFlags.Any) && !isNumberType(type)) return null;
      return reader.numberType(node);
    };

    const replacementOf = (node: ts.BinaryExpression): string | null => {
      const left = kindOf(node.left);
      const right = kindOf(node.right);
      if (left === 'float' || right === 'float') return null;
      const isAssignment =
        node.operatorToken.kind === ts.SyntaxKind.SlashEqualsToken;
      const [a, b] = [node.left.getText(), node.right.getText()];
      if (isAssignment) {
        const target = checker.getTypeAtLocation(node.left);
        // An `int` drops the fraction by itself.
        if (left === 'int') return null;
        return target.flags & ts.TypeFlags.Any || isNumberType(target)
          ? `${a} = gd.ops.div(${a}, ${b})`
          : null;
      }
      if (isIntSum(converter, node) && !isScaled(converter, node)) return null;
      if (left && right) return isCast(node) ? null : `int(${node.getText()})`;
      return node.operatorToken.kind === ts.SyntaxKind.SlashToken
        ? `gd.ops.div(${a}, ${b})`
        : null;
    };

    const fixes: SourceFix[] = [];
    /** Innermost first: an outer one is read again once these are done. */
    const visit = (node: ts.Node): boolean => {
      let isChanged = false;
      node.forEachChild((child) => {
        if (visit(child)) isChanged = true;
      });
      if (isChanged || !ts.isBinaryExpression(node) || !isAffected(node)) {
        return isChanged;
      }
      const replacement = replacementOf(node);
      if (replacement === null) return false;
      // The parentheses around it have done their work.
      const outer =
        ts.isParenthesizedExpression(node.parent) &&
        !/^(int|gd)\b/.test(node.parent.getText())
          ? node.parent
          : node;
      fixes.push({
        start: outer.getStart(sourceFile),
        end: outer.getEnd(),
        replacement,
      });
      return true;
    };
    visit(sourceFile);
    if (fixes.length > 0) fixesByFile.set(fileName, fixes);
  }
  return fixesByFile;
}

/** `int(a / b)` already. */
function isCast(node: ts.Expression): boolean {
  const { parent } = node;
  return ts.isCallExpression(parent) && parent.expression.getText() === 'int';
}
