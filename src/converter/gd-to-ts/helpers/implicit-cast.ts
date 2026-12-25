/**
 * Implicit downcasts for GD-to-TS post-processing.
 *
 * GDScript takes a Variant, or a base class, wherever a more specific type is
 * declared, and checks the value when the line runs: `var s: Sprite2D = $Spr`,
 * `var hp: int = data["hp"]`. TypeScript wants that said. `x as T` says it and
 * no more: it is erased on the way back, so the `.gd` keeps its own check.
 *
 * `null` stays in the assertion (`as T | null`), except for a node path written
 * out in the source (`$Spr`), which names a node the author knows is there.
 */

import * as ts from '../../../typescript/index.ts';
import type { SourceFix } from '../ts-helpers.ts';
import {
  TS_ASSIGNMENT_ERROR_CODES,
  assignedValueNode,
  findNodeAt,
} from './explicit-convert.ts';
import { typeTextForSource } from './type-text.ts';

function includesNull(type: ts.Type): boolean {
  const parts = type.isUnionType() ? type.getTypes() : [type];
  return parts.some((t) => t.flags & ts.TypeFlags.Null);
}

function withoutUndefined(type: ts.Type, checker: ts.TypeChecker): ts.Type {
  if (!type.isUnionType()) return type;
  const hasUndefined = type
    .getTypes()
    .some((t) => t.flags & ts.TypeFlags.Undefined);
  return hasUndefined && !includesNull(type)
    ? checker.getNonNullableType(type)
    : type;
}

/** `this.get_node("Path")`, which is what `$Path` converts to. */
function isNodeLiteral(node: ts.Expression): boolean {
  return (
    ts.isCallExpression(node) &&
    ts.isPropertyAccessExpression(node.expression) &&
    node.expression.name.text === 'get_node' &&
    node.arguments.length === 1 &&
    ts.isStringLiteral(node.arguments[0]!)
  );
}

/** The annotation a value is assigned to directly, as written. */
function writtenTargetType(value: ts.Expression): string | null {
  const { parent } = value;
  const isInitializer =
    (ts.isVariableDeclaration(parent) || ts.isPropertyDeclaration(parent)) &&
    parent.initializer === value;
  return isInitializer && parent.type ? parent.type.getText() : null;
}

export interface ImplicitCast {
  value: ts.Expression;
  /** What to put behind the value: `!`, or ` as T`. */
  suffix: string;
  /** The result may still be `null`. */
  isNullable: boolean;
}

/** The assertion that makes `node` fit where it goes, null when none is due. */
export function implicitCastFor(
  node: ts.Node,
  checker: ts.TypeChecker,
): ImplicitCast | null {
  if (!ts.isExpression(node) || ts.isAsExpression(node)) return null;
  const contextual = checker.getContextualType(node);
  // An optional parameter's `undefined` is no value to assert.
  const target = contextual && withoutUndefined(contextual, checker);
  if (!target || target.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) {
    return null;
  }
  const source = checker.getTypeAtLocation(node);
  const isUnknown = !!(source.flags & ts.TypeFlags.Unknown);
  const given = checker.getNonNullableType(source);
  const wanted = checker.getNonNullableType(target);
  const losesNull = !isUnknown && includesNull(source) && !includesNull(target);
  const isKnownNode = losesNull && isNodeLiteral(node);

  if (!isUnknown && checker.isTypeAssignableTo(given, wanted)) {
    return isKnownNode ? { value: node, suffix: '!', isNullable: false } : null;
  }
  const isDowncast =
    isUnknown ||
    (!!(given.flags & ts.TypeFlags.Object) &&
      !!(wanted.flags & ts.TypeFlags.Object) &&
      // A class instance, not a collection or an object literal.
      !!given.getSymbol() &&
      !!(given.getSymbol()!.flags & ts.SymbolFlags.Class) &&
      checker.isTypeAssignableTo(wanted, given));
  if (!isDowncast) return null;

  const isNullable = losesNull && !isKnownNode;
  let text =
    writtenTargetType(node) ??
    typeTextForSource(
      checker,
      target,
      node,
      ts.TypeFormatFlags.NoTruncation |
        ts.TypeFormatFlags.UseFullyQualifiedType,
    );
  if (isNullable) text += ' | null';
  return { value: node, suffix: ` as ${text}`, isNullable };
}

/** `@onready x = this.get_node("X")` without a type: the node is there. */
function onreadyNodeValue(node: ts.Node): ts.Expression | null {
  if (!ts.isPropertyDeclaration(node) || !node.initializer) return null;
  const isOnready = ts
    .getDecorators(node)
    ?.some((d) => d.expression.getText() === 'onready');
  return isOnready && isNodeLiteral(node.initializer) ? node.initializer : null;
}

export function collectImplicitCastFixes(
  program: ts.Program,
  filePaths: Set<string>,
): Map<string, SourceFix[]> {
  const fixesByFile = new Map<string, SourceFix[]>();
  const checker = ts.getTypeChecker(program);

  for (const sourceFile of ts.getCodeFiles(program)) {
    if (!filePaths.has(sourceFile.fileName)) continue;
    const fixes: SourceFix[] = [];
    const seen = new Set<ts.Node>();
    const add = ({ value, suffix }: ImplicitCast) => {
      if (seen.has(value)) return;
      seen.add(value);
      const text = value.getText(sourceFile);
      const isSimple = ts.isLeftHandSideExpression(value);
      fixes.push({
        start: value.getStart(sourceFile),
        end: value.getEnd(),
        replacement: `${isSimple ? text : `(${text})`}${suffix}`,
      });
    };

    for (const diag of program.getSemanticDiagnostics(sourceFile.fileName)) {
      if (!TS_ASSIGNMENT_ERROR_CODES.has(diag.code)) continue;
      const found = findNodeAt(sourceFile, diag.pos, diag.end - diag.pos);
      const cast = found && implicitCastFor(assignedValueNode(found), checker);
      if (cast) add(cast);
    }

    const visit = (node: ts.Node): void => {
      const value = onreadyNodeValue(node);
      if (value && includesNull(checker.getTypeAtLocation(value))) {
        const hasType = !!(node as ts.PropertyDeclaration).type;
        if (!hasType) add({ value, suffix: '!', isNullable: false });
      }
      node.forEachChild(visit);
    };
    visit(sourceFile);
    if (fixes.length > 0) fixesByFile.set(sourceFile.fileName, fixes);
  }

  return fixesByFile;
}
