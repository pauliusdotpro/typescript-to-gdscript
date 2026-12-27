/**
 * `x in y` and `for x in y` for GD-to-TS post-processing.
 *
 * GDScript's `in` looks for an element, TypeScript's for a key, and GDScript
 * iterates a dictionary's keys, a string's letters and the numbers up to one,
 * which TypeScript doesn't. The emitter already rewrites both where it knows the type of `y`
 * from the source alone; here the checker does it for the rest.
 */

import * as ts from '../../../typescript/index.ts';
import { isNumberType, numberName } from '../../common/number-type.ts';
import type { GodotClassRegistry } from '../../../typings/godot-registry.ts';
import type { SourceFix } from '../ts-helpers.ts';
import { contentTestMethodFor, LETTERS } from '../type-inference.ts';

/** The type without `null` / `undefined`, or null for a real union. */
function singleType(type: ts.Type): ts.Type | null {
  if (!type.isUnionType()) return type;
  const parts = type
    .getTypes()
    .filter((t) => !(t.flags & (ts.TypeFlags.Null | ts.TypeFlags.Undefined)));
  if (parts.length === 1) return parts[0]!;
  // `'a' | 'b'` is a string, an enum a number.
  const shared = (flag: ts.TypeFlags) => parts.every((t) => t.flags & flag);
  return shared(ts.TypeFlags.StringLike) || parts.every(isNumberType)
    ? parts[0]!
    : null;
}

/** The Godot builtin type an expression has, null for anything else. */
export function builtinTypeName(
  node: ts.Expression,
  checker: ts.TypeChecker,
  registry: GodotClassRegistry,
): string | null {
  const type = singleType(checker.getTypeAtLocation(node));
  if (!type) return null;
  if (type.flags & ts.TypeFlags.StringLike) return 'String';
  if (isNumberType(type)) return 'int';
  if (checker.isArrayType(type) || checker.isTupleType(type)) return 'Array';
  // By name first: a packed array has an index signature as well.
  for (const symbol of [type.getAliasSymbol(), type.getSymbol()]) {
    const name = symbol?.name;
    if (name && registry.isConstructor(name)) return name;
  }
  return isDictionary(type) ? 'Dictionary' : null;
}

/**
 * True for a `Dictionary<K, V>` in any of the shapes the typings give it — the
 * dictionary methods, or a string index — and for an object literal.
 */
function isDictionary(type: ts.Type): boolean {
  if (isClass(type)) return false;
  if (type.getProperties().some((p) => p.name === 'get_or_add')) {
    return true;
  }
  const isIterable = type
    .getProperties()
    .some((p) => p.name.startsWith('__@iterator'));
  if (isIterable) return false;
  const values = type.getStringIndexType();
  if (values && !(values.flags & ts.TypeFlags.Never)) return true;
  const declaration = ts.getValueDeclaration(type.getSymbol());
  return !!declaration && ts.isObjectLiteralExpression(declaration);
}

function isClass(type: ts.Type): boolean {
  return type.isObjectType() && !!(type.objectFlags & ts.ObjectFlags.Class);
}

/** The expression's text, fit to have a `.method()` put after it. */
export function asReceiver(node: ts.Expression): string {
  const text = node.getText();
  return ts.isLeftHandSideExpression(node) && !ts.isNumericLiteral(node)
    ? text
    : `(${text})`;
}

/**
 * The emitter writes `for x: T in y` as `for (let x_value of y)` with
 * `let x: T = x_value;` inside, unless it knows the elements to be a `T`. Where
 * the checker does, the conversion changes nothing: give back the plain loop.
 * `int` and `float` look the same here, so of numbers only `range()` counts.
 */
function needlessConversion(
  loop: ts.ForOfStatement,
  checker: ts.TypeChecker,
): { element: ts.Node; name: string; conversion: ts.Statement } | null {
  const element = ts.isVariableDeclarationList(loop.initializer)
    ? loop.initializer.declarations[0]?.name
    : undefined;
  const first = ts.isBlock(loop.statement) && loop.statement.statements[0];
  if (!element || !first || !ts.isVariableStatement(first)) return null;
  const [declared] = first.declarationList.declarations;
  const name = declared?.name.getText();
  if (!declared?.type || element.getText() !== `${name}_value`) return null;
  if (declared.initializer?.getText() !== element.getText()) return null;
  const type = declared.type.getText();
  const given = checker.getTypeAtLocation(element);
  const isSame =
    numberName(given) === 'number'
      ? type === 'int' && /^range\(/.test(loop.expression.getText())
      : checker.typeToString(given) === type;
  return isSame ? { element, name: name!, conversion: first } : null;
}

/**
 * `d[key] = value` with a key TypeScript has no index for (a `Vector2i`, an
 * object). `d.set(key, value)` stores it the same way. Reading such a key is
 * left alone: `d.get(key)` gives `null` for a missing one, `d[key]` an error.
 */
function dictionaryStore(
  node: ts.Node,
  checker: ts.TypeChecker,
): { target: ts.ElementAccessExpression; value: ts.Expression } | null {
  if (
    !ts.isBinaryExpression(node) ||
    node.operatorToken.kind !== ts.SyntaxKind.EqualsToken ||
    !ts.isElementAccessExpression(node.left) ||
    !ts.isExpressionStatement(node.parent)
  ) {
    return null;
  }
  const key = checker.getTypeAtLocation(node.left.argumentExpression);
  const indexable =
    ts.TypeFlags.StringLike | ts.TypeFlags.ESSymbolLike | ts.TypeFlags.Any;
  if (key.flags & indexable || key.isUnionType() || isNumberType(key)) {
    return null;
  }
  const type = singleType(checker.getTypeAtLocation(node.left.expression));
  return type && isDictionary(type)
    ? { target: node.left, value: node.right }
    : null;
}

export function collectContainerFixes(
  program: ts.Program,
  filePaths: Set<string>,
  registry: GodotClassRegistry,
): Map<string, SourceFix[]> {
  const fixesByFile = new Map<string, SourceFix[]>();
  const checker = ts.getTypeChecker(program);

  for (const sourceFile of ts.getCodeFiles(program)) {
    if (!filePaths.has(sourceFile.fileName)) continue;
    const fixes: SourceFix[] = [];
    const replace = (node: ts.Node, replacement: string) =>
      fixes.push({
        start: node.getStart(sourceFile),
        end: node.getEnd(),
        replacement,
      });

    const visit = (node: ts.Node): void => {
      if (
        ts.isBinaryExpression(node) &&
        node.operatorToken.kind === ts.SyntaxKind.InKeyword
      ) {
        const type = builtinTypeName(node.right, checker, registry);
        const method = type && contentTestMethodFor(type, registry);
        if (method) {
          // `!(x in y)` needs no parentheses any more.
          const isGrouped = ts.isParenthesizedExpression(node.parent);
          replace(
            isGrouped ? node.parent : node,
            `${asReceiver(node.right)}.${method}(${node.left.getText()})`,
          );
          return;
        }
      }
      if (ts.isForOfStatement(node)) {
        const type = builtinTypeName(node.expression, checker, registry);
        if (type === 'int') {
          replace(node.expression, `range(${node.expression.getText()})`);
        } else if (type === 'Dictionary') {
          replace(node.expression, `${asReceiver(node.expression)}.keys()`);
        } else if (type === 'String') {
          replace(node.expression, asReceiver(node.expression) + LETTERS);
        }
        const loop = needlessConversion(node, checker);
        if (loop) {
          replace(loop.element, loop.name);
          // With the line it is on, but not a comment above it.
          const before = sourceFile.text.slice(0, loop.conversion.getStart());
          fixes.push({
            start: before.replace(/\r?\n[ \t]*$/, '').length,
            end: loop.conversion.getEnd(),
            replacement: '',
          });
        }
      }
      const stored = dictionaryStore(node, checker);
      if (stored) {
        const { target, value } = stored;
        const key = target.argumentExpression.getText();
        const receiver = asReceiver(target.expression);
        replace(node, `${receiver}.set(${key}, ${value.getText()})`);
        return;
      }
      node.forEachChild(visit);
    };
    visit(sourceFile);
    if (fixes.length > 0) fixesByFile.set(sourceFile.fileName, fixes);
  }

  return fixesByFile;
}
