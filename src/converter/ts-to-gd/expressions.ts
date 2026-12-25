import * as ts from '../../typescript/index.ts';
import { emitTemplateExpression } from './template.ts';
import {
  typeContainsUndefined,
  checkUndefinedArguments,
} from './parameters.ts';
import {
  isAssignmentTarget,
  isChainedAccess,
  isPlainObjectType,
} from './access-rewrite.ts';
import { getOwnClassName, isStaticContext } from './own-class-ref.ts';
import type { TransformerDelegate } from './transformer-types.ts';
import { emitOwnField, isMemberAccess, localName } from './accessor-field.ts';
import { emitImportedMember } from './module-imports.ts';
import { gdClassSpelling, resolvedDeclarations } from '../common/gd-names.ts';
import { godotClassName } from '../../typings/type-mapping.ts';
import { joinList } from './inline-comments.ts';
import { emitLambda } from './lambda.ts';
import { checkCallbackArity } from './callback-arity.ts';
import { checkNativeEnumAccess } from './native-enum-access.ts';
import { VOID_OPERATOR_ERROR } from './void-value.ts';
import { withCollectionType } from './typed-collection.ts';
import { floatLiteral, needsFloatCast } from './float-slot.ts';
import { emitIncrement, emitPrefixUnary } from './operator-tokens.ts';
import { emitBinaryExpression } from './binary-expression.ts';
import { emitCallExpression } from './calls.ts';
import { emitPropertyAccess } from './property-access.ts';
import {
  checkDictionaryValue,
  emitDictionaryKey,
  emitPropertyKey,
  isDictionaryType,
} from './dictionary-keys.ts';
import { emitNumericLiteral } from './literals.ts';
import {
  atom,
  Prec,
  prefix,
  receiver,
  ternary,
  type GdExpr,
} from './precedence.ts';

// ---- Main Expression Emitter ----

/**
 * An expression on its own, in a slot nothing around it can regroup: an
 * argument, an initializer, a `return`. Beside an operator or in front of a
 * `.`, take {@link emitGdExpr} and let `precedence.ts` group it.
 */
export function emitExpression(
  t: TransformerDelegate,
  node: ts.Expression,
): string {
  return emitGdExpr(t, node).text;
}

export function emitGdExpr(
  t: TransformerDelegate,
  node: ts.Expression,
): GdExpr {
  checkCallbackArity(t, node);
  checkDictionaryValue(t, node);
  const result = emitNode(t, node);
  const expr = typeof result === 'string' ? atom(result) : result;
  if (needsFloatCast(t, node)) return atom(`float(${expr.text})`);
  const typed = withCollectionType(t, node, expr.text);
  return typed === expr.text ? expr : atom(typed);
}

/** Plain text is an {@link atom}; anything looser says how loose it is. */
function emitNode(
  t: TransformerDelegate,
  node: ts.Expression,
): GdExpr | string {
  // `super` is a name GDScript has too, in both the call and the
  // receiver position, and it goes out as written — a bare `super()`
  // included. Whether anything answers it (a parent `_init`, a method
  // rather than an engine virtual) is Godot's to report, and it does so
  // when it parses the script (AGENTS.md rule 10).
  if (node.kind === ts.SyntaxKind.SuperKeyword) return 'super';

  // Identifiers
  if (ts.isIdentifier(node)) {
    const text = node.text;
    if (text === 'undefined') {
      t.addDiagnostic(node, 'error', '`undefined` is restricted; use `null`');
      return 'null';
    }
    if (text === 'null') return 'null';
    if (text === 'true') return 'true';
    if (text === 'false') return 'false';
    const imported = emitImportedMember(t.ctx, t.moduleNames, node);
    if (imported !== null) return imported;
    // `GodotObject` is GDScript's `Object`. Only a name the typings
    // actually renamed is worth asking the checker about.
    return godotClassName(text) === text
      ? localName(t, node)
      : gdClassSpelling(text, resolvedDeclarations(t.ctx.checker, node));
  }

  // this -> self. Inside a `static` member there is no `self` in
  // GDScript, and TS `this` means the class itself there, so it
  // resolves through the class name instead.
  if (node.kind === ts.SyntaxKind.ThisKeyword) {
    if (!isStaticContext(node)) return 'self';
    const ownName = getOwnClassName(node, t.currentClassName);
    if (ownName === null) {
      t.addDiagnostic(
        node,
        'error',
        '`this` as a value inside a `static` member of an anonymous ' +
          'class has no GDScript equivalent — `self` does not exist in a ' +
          '`static func`, and the `_Name` convention emits no ' +
          '`class_name` to name the class instead. Rename the class so it ' +
          'emits a `class_name`.',
      );
      return 'self';
    }
    return ownName;
  }

  // null keyword
  if (node.kind === ts.SyntaxKind.NullKeyword) return 'null';
  if (node.kind === ts.SyntaxKind.TrueKeyword) return 'true';
  if (node.kind === ts.SyntaxKind.FalseKeyword) return 'false';

  // Numeric literals -- preserve original source text to keep 100.0 vs 100
  if (ts.isNumericLiteral(node)) {
    return floatLiteral(t, node, emitNumericLiteral(t, node));
  }

  // String literals -- properly escape
  if (ts.isStringLiteralLikeNode(node)) {
    return t.emitStringLiteral(node);
  }

  // Template literals
  if (ts.isTemplateExpression(node)) {
    return emitTemplateExpression(t, node);
  }

  // Property access
  if (ts.isPropertyAccessExpression(node)) {
    return emitPropertyAccess(t, node);
  }

  // Element access: a[b] — convert standalone reads to .get() when the
  // object is a plain TS object (a Dictionary in GD), or when the element
  // type includes undefined (legacy fallback for other object kinds).
  if (ts.isElementAccessExpression(node)) {
    // Optional chaining (?.[) -> not supported, like ?. on a property or call
    if (node.questionDotToken) {
      t.addDiagnostic(
        node,
        'error',
        'Optional chaining (`?.`) is not supported in GDScript',
      );
    }
    const ownField = isMemberAccess(node) ? emitOwnField(t, node) : null;
    if (ownField !== null) return ownField;
    const elemType = t.ctx.checker.getTypeAtLocation(node);
    const objType = t.ctx.checker.getTypeAtLocation(node.expression);
    checkNativeEnumAccess(t, node, elemType, objType);
    const object = receiver(t.emitGdExpr(node.expression));
    const key = isDictionaryType(t, objType)
      ? emitDictionaryKey(t, node.argumentExpression, objType).text
      : t.emitExpression(node.argumentExpression);
    if (
      isPlainObjectType(objType, t.ctx.checker, t.ctx.registry) ||
      typeContainsUndefined(elemType)
    ) {
      if (!isChainedAccess(node) && !isAssignmentTarget(node)) {
        return `${object}.get(${key})`;
      }
    }
    return `${object}[${key}]`;
  }

  // Call expression
  if (ts.isCallExpression(node)) {
    return emitCallExpression(t, node);
  }

  // New expression -> ClassName.new()
  if (ts.isNewExpression(node)) {
    checkUndefinedArguments(t, node);
    const className = receiver(t.emitGdExpr(node.expression));
    const args = node.arguments
      ? joinList(
          t,
          node.arguments,
          node.arguments.map((a) => t.emitExpression(a)),
          node.end - 1,
        )
      : '';
    return `${className}.new(${args})`;
  }

  // Binary expression
  if (ts.isBinaryExpression(node)) {
    return emitBinaryExpression(t, node);
  }

  // `++` / `--`, either side
  if (ts.isPrefixUnaryExpression(node) || ts.isPostfixUnaryExpression(node)) {
    const increment = emitIncrement(t, node);
    if (increment !== null) return increment;
  }

  // Prefix unary
  if (ts.isPrefixUnaryExpression(node)) {
    return emitPrefixUnary(t, node);
  }

  // Parenthesized
  if (ts.isParenthesizedExpression(node)) {
    return `(${t.emitExpression(node.expression)})`;
  }

  // Array literal
  if (ts.isArrayLiteralExpression(node)) {
    const elements = node.elements.map((e) => t.emitExpression(e));
    return `[${joinList(t, node.elements, elements, node.end - 1)}]`;
  }

  // Object literal -> Dictionary
  if (ts.isObjectLiteralExpression(node)) {
    const entries: string[] = [];
    for (const p of node.properties) {
      if (ts.isPropertyAssignment(p)) {
        const key = emitPropertyKey(t, p.name, node);
        const value = t.emitExpression(p.initializer);
        entries.push(`${key}: ${value}`);
      } else if (ts.isShorthandPropertyAssignment(p)) {
        const name = p.name as ts.Identifier;
        const key = t.escapeGdString(name.text);
        entries.push(`"${key}": ${t.emitExpression(name)}`);
      } else {
        // Spread, method, accessor: dropping one ships a smaller Dictionary.
        t.addDiagnostic(
          p,
          'error',
          'Only `key: value` and shorthand properties can go in a Dictionary',
        );
      }
    }
    // A property left out is an error, and the comments have no place then.
    if (entries.length !== node.properties.length) {
      return entries.length === 0 ? '{}' : t.emitMultiLineDict(entries);
    }
    const isEmpty = entries.length === 0;
    return `{${joinList(t, node.properties, entries, node.end - 1, !isEmpty)}}`;
  }

  // Conditional (ternary) -> GDScript ternary
  if (ts.isConditionalExpression(node)) {
    return ternary(
      t.emitGdExpr(node.condition),
      t.emitGdExpr(node.whenTrue),
      t.emitGdExpr(node.whenFalse),
    );
  }

  // Await
  if (ts.isAwaitExpression(node)) {
    return prefix(Prec.Await, 'await ', t.emitGdExpr(node.expression));
  }

  // Type assertion (as) -> skip
  if (ts.isAsExpression(node)) {
    return t.emitGdExpr(node.expression);
  }

  // Satisfies expression -> skip (type-only, no runtime effect)
  if (ts.isSatisfiesExpression(node)) {
    return t.emitGdExpr(node.expression);
  }

  // Non-null assertion (!) -> skip
  if (ts.isNonNullExpression(node)) {
    return t.emitGdExpr(node.expression);
  }

  // Arrow function / function expression -> lambda
  if (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) {
    return emitLambda(t, node);
  }

  // Spread -> not supported
  if (ts.isSpreadElement(node)) {
    t.addDiagnostic(
      node,
      'error',
      'Spread operator is not supported in GDScript',
    );
    return t.emitExpression(node.expression);
  }

  // Yield -> not supported
  if (ts.isYieldExpression(node)) {
    t.addDiagnostic(
      node,
      'error',
      '`yield` is not supported; use `await` instead',
    );
    return node.getText();
  }

  // `void expr` -> not supported
  if (ts.isVoidExpression(node)) {
    t.addDiagnostic(node, 'error', VOID_OPERATOR_ERROR);
    return t.emitExpression(node.expression);
  }

  // Fallback -- unsupported expression
  t.addDiagnostic(
    node,
    'error',
    `Unsupported expression: ${ts.SyntaxKind[node.kind]}`,
  );
  return node.getText();
}

// ---- Multi-line Dict ----

/** Emit a multi-line GDScript dict with proper indentation */
export function emitMultiLineDict(
  t: TransformerDelegate,
  entries: string[],
): string {
  const innerIndent = t.emitter.getIndentStr(t.emitter.getIndentLevel() + 1);
  const outerIndent = t.emitter.getIndentStr();
  const lines = entries.map((e) => `${innerIndent}${e},`);
  return `{\n${lines.join('\n')}\n${outerIndent}}`;
}
