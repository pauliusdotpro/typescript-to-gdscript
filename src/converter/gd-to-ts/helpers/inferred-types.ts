/**
 * Types of `:=` declarations for GD-to-TS post-processing.
 *
 * `var x := f()` fixes the type of `x` in GDScript, so what is assigned later
 * converts to it. TypeScript infers one as well, but has a single `number` for
 * `int` and `float`, and converting back leaves the variable without a type.
 * The emitter writes the type where the source alone tells it and leaves
 * `INFERRED_TYPE_MARKER` elsewhere; here the typings are asked. They do name
 * `int` and `float` — in their declarations, which is where this looks.
 */

import * as ts from '../../../typescript/index.ts';
import { isNumberEnum, isNumberType } from '../../common/number-type.ts';
import type { GodotClassRegistry } from '../../../typings/godot-registry.ts';
import { INFERRED_TYPE_MARKER } from '../members.ts';
import type { SourceFix } from '../ts-helpers.ts';
import { typeTextForSource } from './type-text.ts';

type Declared =
  ts.VariableDeclaration | ts.PropertyDeclaration | ts.ParameterDeclaration;

const COMPARISONS = new Set([
  ts.SyntaxKind.EqualsEqualsEqualsToken,
  ts.SyntaxKind.ExclamationEqualsEqualsToken,
  ts.SyntaxKind.LessThanToken,
  ts.SyntaxKind.LessThanEqualsToken,
  ts.SyntaxKind.GreaterThanToken,
  ts.SyntaxKind.GreaterThanEqualsToken,
  ts.SyntaxKind.InKeyword,
  ts.SyntaxKind.InstanceOfKeyword,
  ts.SyntaxKind.AmpersandAmpersandToken,
  ts.SyntaxKind.BarBarToken,
]);

const BITWISE = new Set([
  ts.SyntaxKind.AmpersandToken,
  ts.SyntaxKind.BarToken,
  ts.SyntaxKind.CaretToken,
  ts.SyntaxKind.LessThanLessThanToken,
  ts.SyntaxKind.GreaterThanGreaterThanToken,
]);

function isDeclared(node: ts.Node | undefined): node is Declared {
  return (
    !!node &&
    (ts.isVariableDeclaration(node) ||
      ts.isPropertyDeclaration(node) ||
      ts.isParameterDeclaration(node))
  );
}

export class InferredTypeReader {
  private readonly visiting = new Set<ts.Node>();
  private readonly checker: ts.TypeChecker;
  private readonly registry: GodotClassRegistry | undefined;
  /** Whether a variable without a type counts as what it starts with. */
  private readonly trustsInitializer: boolean;

  constructor(
    checker: ts.TypeChecker,
    registry: GodotClassRegistry | undefined,
    trustsInitializer = true,
  ) {
    this.checker = checker;
    this.registry = registry;
    this.trustsInitializer = trustsInitializer;
  }

  /** `int` or `float` for a number, null when the typings don't say which. */
  numberType(expr: ts.Expression): 'int' | 'float' | null {
    if (ts.isParenthesizedExpression(expr) || ts.isNonNullExpression(expr)) {
      return this.numberType(expr.expression);
    }
    if (ts.isNumericLiteral(expr)) {
      const text = expr.getText();
      return !/^0[xb]/i.test(text) && /[.e]/i.test(text) ? 'float' : 'int';
    }
    if (ts.isPrefixUnaryExpression(expr)) {
      return expr.operator === ts.SyntaxKind.TildeToken
        ? 'int'
        : this.numberType(expr.operand);
    }
    if (ts.isBinaryExpression(expr)) {
      if (BITWISE.has(expr.operatorToken.kind)) return 'int';
      const left = this.numberType(expr.left);
      const right = this.numberType(expr.right);
      // Both have to be numbers: `*` on something untyped is one to TypeScript.
      if (!left || !right) return null;
      return left === 'float' ? left : right;
    }
    if (ts.isConditionalExpression(expr)) {
      const type = this.numberType(expr.whenTrue);
      return type === this.numberType(expr.whenFalse) ? type : null;
    }
    if (ts.isAwaitExpression(expr)) return this.numberType(expr.expression);
    if (this.checker.getTypeAtLocation(expr).flags & ts.TypeFlags.EnumLike) {
      return 'int';
    }
    if (ts.isCallExpression(expr)) {
      const declaration = ts.getSignatureDeclaration(
        this.checker.getResolvedSignature(expr),
      );
      if (
        declaration?.getSourceFile().isDeclarationFile &&
        ts.isIdentifier(expr.expression) &&
        this.registry?.returnsVariant(expr.expression.text)
      ) {
        // `max(a, b)` gives back the kind it was given.
        if (expr.expression.text === 'lerp') return 'float';
        const given = new Set(expr.arguments.map((a) => this.numberType(a)));
        return given.size === 1 ? [...given][0]! : null;
      }
      return this.fromTypeNode(declaration?.type);
    }
    if (ts.isElementAccessExpression(expr)) {
      return this.elementNumberType(expr.expression);
    }
    const name = ts.isPropertyAccessExpression(expr) ? expr.name : expr;
    return this.fromSymbol(this.checker.getSymbolAtLocation(name));
  }

  private fromTypeNode(node: ts.TypeNode | undefined): 'int' | 'float' | null {
    if (!node) return null;
    if (ts.isTypeReferenceNode(node) && node.typeArguments?.length === 1) {
      const isPromise = node.typeName.getText() === 'Promise';
      return isPromise ? this.fromTypeNode(node.typeArguments[0]) : null;
    }
    const text = node.getText();
    return text === 'int' || text === 'float' ? text : null;
  }

  private fromSymbol(symbol: ts.Symbol | undefined): 'int' | 'float' | null {
    if (!symbol) return null;
    const target =
      symbol.flags & ts.SymbolFlags.Alias
        ? this.checker.getAliasedSymbol(symbol)
        : symbol;
    for (const declaration of ts.getDeclarations(target)) {
      if (
        ts.isGetAccessorDeclaration(declaration) ||
        ts.isPropertySignatureDeclaration(declaration)
      ) {
        return this.fromTypeNode(declaration.type);
      }
      if (!isDeclared(declaration)) continue;
      if (declaration.type) return this.fromTypeNode(declaration.type);
      const loop = declaration.parent.parent;
      if (ts.isForOfStatement(loop)) {
        return this.elementNumberType(loop.expression);
      }
      // Another `:=`, or a loop variable.
      if (!declaration.initializer || this.visiting.has(declaration)) continue;
      const isConst =
        ts.isVariableDeclaration(declaration) &&
        !!(ts.getCombinedNodeFlags(declaration) & ts.NodeFlags.Const);
      if (!isConst && !this.trustsInitializer) return null;
      this.visiting.add(declaration);
      const type = this.numberType(declaration.initializer);
      this.visiting.delete(declaration);
      return type;
    }
    return null;
  }

  /** The element type of `Array<int>` or `PackedFloat32Array`. */
  private elementNumberType(list: ts.Expression): 'int' | 'float' | null {
    const type = this.checker.getTypeAtLocation(list);
    const index = this.checker.getIndexInfoOfType(type, ts.IndexKind.Number);
    const declared = this.fromTypeNode(index?.declaration?.resolve()?.type);
    if (declared) return declared;
    if (ts.isArrayLiteralExpression(list)) {
      const [first, ...rest] = list.elements.map((e) => this.numberType(e));
      return first && rest.every((t) => t === first) ? first : null;
    }
    const typeNode = this.declaredTypeNode(list);
    return typeNode &&
      ts.isTypeReferenceNode(typeNode) &&
      typeNode.typeName.getText() === 'Array'
      ? this.fromTypeNode(typeNode.typeArguments?.[0])
      : null;
  }

  /** The type annotation behind a call's result, a property or a variable. */
  private declaredTypeNode(expr: ts.Expression): ts.TypeNode | undefined {
    if (ts.isCallExpression(expr)) {
      return ts.getSignatureDeclaration(this.checker.getResolvedSignature(expr))
        ?.type;
    }
    const name = ts.isPropertyAccessExpression(expr) ? expr.name : expr;
    const declaration = ts.getValueDeclaration(
      this.checker.getSymbolAtLocation(name),
    );
    return isDeclared(declaration) ? declaration.type : undefined;
  }

  /**
   * What `gd.ops.mul(cell, 2.0)` gives in Godot, where an operator tells an
   * int from a float: a `Vector2`, while TypeScript reads `2.0` as an int. The
   * typings mark such an operator with `num`. `undefined` for any other value,
   * null when the kind of number stays open.
   */
  private operatorType(value: ts.Expression): string | null | undefined {
    if (ts.isParenthesizedExpression(value)) {
      return this.operatorType(value.expression);
    }
    if (!ts.isCallExpression(value) || value.arguments.length !== 2) {
      return undefined;
    }
    const callee = value.expression;
    if (
      !ts.isPropertyAccessExpression(callee) ||
      callee.expression.getText() !== 'gd.ops'
    ) {
      return undefined;
    }
    const [a, b] = value.arguments as unknown as [ts.Expression, ts.Expression];
    const isNumber = (e: ts.Expression) =>
      isNumberType(this.checker.getTypeAtLocation(e));
    const [operand, number] = isNumber(a) ? [b, a] : [a, b];
    if (!isNumber(number)) return undefined;
    // An operand that is such an operator itself is not what TypeScript says.
    const inner = this.operatorType(operand);
    if (inner !== undefined) return inner;

    const symbol = `[__ops_${callee.name.text}]`;
    const entries = this.checker
      .getTypeAtLocation(operand)
      .getProperties()
      .map((p) => ts.getValueDeclaration(p))
      .filter((d) => d !== undefined && ts.isPropertySignatureDeclaration(d))
      .find((d) => d.name.getText() === symbol)?.type;
    if (!entries || !ts.isUnionTypeNode(entries)) return undefined;
    const field = (entry: ts.TypeNode, name: string) =>
      ts.isTypeLiteralNode(entry)
        ? entry.members
            .filter(ts.isPropertySignatureDeclaration)
            .find((m) => m.name.getText() === name)
            ?.type?.getText()
        : undefined;
    if (!entries.types.some((e) => field(e, 'num'))) return undefined;
    const kind = this.numberType(number);
    const entry = entries.types.find((e) => field(e, 'num') === `'${kind}'`);
    return (entry && field(entry, 'ret')) ?? null;
  }

  /**
   * The type to write for a `:=` with this value. `unknown-number` when it is
   * a number of unknown kind; null when leaving the type out loses nothing.
   */
  read(value: ts.Expression): string | null {
    if (
      ts.isBinaryExpression(value) &&
      COMPARISONS.has(value.operatorToken.kind)
    ) {
      return 'boolean';
    }
    const operator = this.operatorType(value);
    if (operator !== undefined) return operator ?? 'unknown-number';
    const type = this.checker.getBaseTypeOfLiteralType(
      this.checker.getTypeAtLocation(value),
    );
    if (type.flags & ts.TypeFlags.BooleanLike) return 'boolean';
    if (type.flags & ts.TypeFlags.StringLike) return 'string';
    // An enum of several values is a union, and has a name of its own.
    const isEnum = type.isUnionType() && isNumberEnum(type);
    if (isNumberType(type) && !isEnum) {
      return this.numberType(value) ?? 'unknown-number';
    }
    if (!(type.flags & (ts.TypeFlags.Object | ts.TypeFlags.Union))) return null;
    // Collections keep the element types TypeScript infers: written out, a
    // `number[]` would come back as an `Array[float]`.
    if (ts.isArrayLiteralExpression(value)) return null;
    const text = typeTextForSource(
      this.checker,
      type,
      value,
      ts.TypeFormatFlags.NoTruncation |
        ts.TypeFormatFlags.UseFullyQualifiedType,
    );
    if (this.registry?.isConstructor(text)) return text;
    return this.isDeclaredResult(value) &&
      /^[A-Z]\w*(\.\w+)*( \| null)?$/.test(text)
      ? text
      : null;
  }

  /**
   * True when the type is what Godot declares for the value too. A generic
   * signature (`get_node("Label")`) says more than that, and a variable typed
   * by it in GDScript would refuse what it takes now.
   */
  private isDeclaredResult(value: ts.Expression): boolean {
    if (ts.isNewExpression(value)) return true;
    if (ts.isCallExpression(value)) {
      const declaration = ts.getSignatureDeclaration(
        this.checker.getResolvedSignature(value),
      );
      return !!declaration?.type && !declaration.typeParameters?.length;
    }
    if (ts.isPropertyAccessExpression(value)) {
      const declaration = ts.getValueDeclaration(
        this.checker.getSymbolAtLocation(value.name),
      );
      return isDeclared(declaration) && !!declaration.type;
    }
    return false;
  }
}

/** The value a marked declaration starts with; for `gd.getset`, its `value`. */
function initialValue(declaration: Declared): ts.Expression | undefined {
  const { initializer } = declaration;
  const settings =
    initializer &&
    ts.isCallExpression(initializer) &&
    initializer.expression.getText() === 'gd.getset' &&
    initializer.arguments[0];
  if (!settings || !ts.isObjectLiteralExpression(settings)) return initializer;
  for (const property of settings.properties) {
    if (
      ts.isPropertyAssignment(property) &&
      property.name.getText() === 'value'
    ) {
      return property.initializer;
    }
  }
  return undefined;
}

/** The declaration a marker belongs to: the innermost one around it. */
function declarationAt(
  sourceFile: ts.SourceFile,
  pos: number,
): Declared | undefined {
  let found: Declared | undefined;
  const visit = (node: ts.Node): void => {
    if (pos < node.pos || pos >= node.end) return;
    if (isDeclared(node)) found = node;
    node.forEachChild(visit);
  };
  visit(sourceFile);
  return found;
}

export interface UntypedNumber {
  file: string;
  message: string;
  line: number;
  column: number;
}

/**
 * Replace every marker with the type it stands for, or with nothing. Numbers
 * whose kind stays open are listed: without a type they no longer convert what
 * is assigned to them.
 */
export function collectInferredTypeFixes(
  program: ts.Program,
  filePaths: Set<string>,
  registry: GodotClassRegistry | undefined,
  untyped: UntypedNumber[],
): Map<string, SourceFix[]> {
  const fixesByFile = new Map<string, SourceFix[]>();
  const reader = new InferredTypeReader(ts.getTypeChecker(program), registry);

  for (const sourceFile of ts.getCodeFiles(program)) {
    if (!filePaths.has(sourceFile.fileName)) continue;
    const fixes: SourceFix[] = [];
    const { text } = sourceFile;
    let start = text.indexOf(INFERRED_TYPE_MARKER);
    for (
      ;
      start !== -1;
      start = text.indexOf(INFERRED_TYPE_MARKER, start + 1)
    ) {
      const markerEnd = start + INFERRED_TYPE_MARKER.length;
      const placeholder = /^(unknown|any)\b/.exec(text.slice(markerEnd))?.[0];
      const declaration = declarationAt(sourceFile, start);
      const value = declaration && initialValue(declaration);
      const type = value ? reader.read(value) : null;
      if (type === 'unknown-number' && declaration) {
        const at = sourceFile.getLineAndCharacterOfPosition(start);
        untyped.push({
          file: sourceFile.fileName,
          message:
            `\`${declaration.name.getText()}\` had its type from \`:=\`, and ` +
            'the typings do not tell whether it is an `int`, a `float` or ' +
            'something else. Add the annotation: without it, assigned values ' +
            'are no longer converted to that type.',
          line: at.line + 1,
          column: at.character + 1,
        });
      }
      const known = type === 'unknown-number' ? null : type;
      fixes.push({
        start,
        end: markerEnd + (known && placeholder ? placeholder.length : 0),
        replacement: known ? (placeholder ? known : `: ${known}`) : '',
      });
    }
    if (fixes.length > 0) fixesByFile.set(sourceFile.fileName, fixes);
  }

  return fixesByFile;
}
