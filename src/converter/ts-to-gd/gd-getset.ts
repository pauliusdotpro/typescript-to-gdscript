/**
 * `gd.getset()` property emitter for TS→GD conversion.
 *
 * `X = gd.getset<T>({ value?, get, set })` is the TS-side escape
 * hatch for GDScript setget patterns that don't fit the native
 * `get X() {} / set X(v) {}` accessor pair — specifically:
 *   - Properties with a default value + custom get/set
 *   - The `get = fn, set = fn` function-reference form in GDScript
 *
 * Two emission modes:
 *   - **Inline**: `get` / `set` are arrow functions — emitted as
 *     native GD `var X: get: ... set(v): ...`.
 *   - **Function-reference**: `get` / `set` are identifiers /
 *     `this.fn` accesses — emitted as GD `var X: get = fn, set = fn`.
 *
 * `null` on one side means "use GDScript's default" (backing-field
 * read/write) — the corresponding side is omitted from the GD
 * output. Both-null is an error. Mixing inline bodies with function
 * references in one call is also an error.
 *
 * Type resolution order (see `resolveGetsetType`):
 *   1. Explicit `gd.getset<T>({...})` type argument
 *   2. Property declaration's own annotation (`name: T = ...`)
 *   (a written type ends the search; `typeof x` is resolved by the checker)
 *   3. `set` callback parameter type (via call signature)
 *   4. `value` expression's type, when the getter returns the field (numeric literal → `int` / `float`
 *      from source text; else `typeToString` + widening)
 */

import * as ts from '../../typescript/index.ts';
import { numberName } from '../common/number-type.ts';
import { isReferenceType, tsTypeNodeToGdType } from '../common/index.ts';
import { engineTypeName } from '../common/gd-names.ts';
import { emitClosed } from './prelude.ts';
import type { TransformerDelegate } from './transformer-types.ts';
import {
  namesOwnMember,
  returnsField,
  setterParameterName,
} from './accessor-field.ts';
import { emitAnnotations, needsVariantForExport } from './annotations.ts';
import { emitParameterBoxes } from './capture-boxes.ts';
import { isStaticMember } from './own-class-ref.ts';
import { emitFunctionEnd } from './function-end.ts';
import { isIntLiteral } from './literals.ts';
import { typeWithInitializer } from './typed-dictionary.ts';

export function visitGdGetsetProperty(
  name: string,
  node: ts.PropertyDeclaration,
  call: ts.CallExpression,
  t: TransformerDelegate,
): void {
  const pos = t.getLineAndCol(node);

  if (
    call.arguments.length !== 1 ||
    !ts.isObjectLiteralExpression(call.arguments[0]!)
  ) {
    t.addDiagnostic(
      call,
      'error',
      '`gd.getset()` requires a single object literal argument with `get` and `set` properties.',
    );
    return;
  }
  const objArg = call.arguments[0] as ts.ObjectLiteralExpression;

  let valueExpr: ts.Expression | undefined;
  let getExpr: ts.Expression | undefined;
  let setExpr: ts.Expression | undefined;
  let hasGetKey = false;
  let hasSetKey = false;

  for (const prop of objArg.properties) {
    if (!ts.isPropertyAssignment(prop) || !ts.isIdentifier(prop.name)) continue;
    const key = prop.name.text;
    if (key === 'value') valueExpr = prop.initializer;
    else if (key === 'get') {
      hasGetKey = true;
      getExpr = prop.initializer;
    } else if (key === 'set') {
      hasSetKey = true;
      setExpr = prop.initializer;
    }
  }

  if (!hasGetKey || !hasSetKey) {
    t.addDiagnostic(
      call,
      'error',
      '`gd.getset()` requires both `get` and `set` properties (use `null` for the default).',
    );
    return;
  }

  const getIsNull =
    getExpr !== undefined && getExpr.kind === ts.SyntaxKind.NullKeyword;
  const setIsNull =
    setExpr !== undefined && setExpr.kind === ts.SyntaxKind.NullKeyword;

  if (getIsNull && setIsNull) {
    t.addDiagnostic(
      call,
      'error',
      '`gd.getset()`: at least one of `get` or `set` must be non-null.',
    );
    return;
  }

  const getIsInline =
    !getIsNull &&
    getExpr !== undefined &&
    (ts.isArrowFunction(getExpr) || ts.isFunctionExpression(getExpr));
  const setIsInline =
    !setIsNull &&
    setExpr !== undefined &&
    (ts.isArrowFunction(setExpr) || ts.isFunctionExpression(setExpr));
  const getIsRef = !getIsNull && !getIsInline;
  const setIsRef = !setIsNull && !setIsInline;

  if ((getIsInline && setIsRef) || (getIsRef && setIsInline)) {
    t.addDiagnostic(
      call,
      'error',
      '`gd.getset()`: cannot mix inline `get`/`set` bodies with function-reference form.',
    );
    return;
  }

  const usingRefForm = getIsRef || setIsRef;

  // Resolve type annotation
  let gdType = resolveGetsetType(
    call,
    node,
    getIsNull ? null : getExpr,
    setIsNull ? null : setExpr,
    valueExpr,
    name,
    t,
  );
  if (valueExpr) gdType = typeWithInitializer(t, gdType, valueExpr);
  const annotations = emitAnnotations([node], t);
  const typePart = gdType
    ? `: ${gdType}`
    : needsVariantForExport(annotations, valueExpr)
      ? ': Variant'
      : '';
  const header = `${isStaticMember(node) ? 'static ' : ''}var ${name}`;
  const valuePart = valueExpr ? ` = ${emitClosed(t, valueExpr)}` : '';

  if (usingRefForm) {
    const parts: string[] = [];
    if (getIsRef) {
      const fn = extractFunctionRefName(getExpr!);
      if (!fn) {
        t.addDiagnostic(
          call,
          'error',
          '`gd.getset()`: function-reference form requires `this.fn_name` expressions.',
        );
        return;
      }
      parts.push(`get = ${fn}`);
    }
    if (setIsRef) {
      const fn = extractFunctionRefName(setExpr!);
      if (!fn) {
        t.addDiagnostic(
          call,
          'error',
          '`gd.getset()`: function-reference form requires `this.fn_name` expressions.',
        );
        return;
      }
      parts.push(`set = ${fn}`);
    }
    t.emitter.writeLine(`${header}${typePart}${valuePart}:`, pos.line, pos.col);
    t.emitter.indent();
    t.emitter.writeLine(parts.join(', '), pos.line, pos.col);
    t.emitter.dedent();
    return;
  }

  // Inline form
  t.emitter.writeLine(`${header}${typePart}${valuePart}:`, pos.line, pos.col);
  t.emitter.indent();

  if (getIsInline) {
    const getFn = getExpr as ts.ArrowFunction | ts.FunctionExpression;
    const getPos = t.getLineAndCol(getFn);
    t.emitter.writeLine('get:', getPos.line, getPos.col);
    t.emitter.indent();
    if (ts.isBlock(getFn.body)) {
      t.visitBlock(getFn.body);
      const type = t.ctx.checker.getTypeAtLocation(node.name);
      emitFunctionEnd(t, getFn.body, type, gdType);
    } else {
      t.emitter.writeLine(
        `return ${t.emitExpression(getFn.body)}`,
        getPos.line,
        getPos.col,
      );
    }
    t.emitter.dedent();
  }

  if (setIsInline) {
    const setFn = setExpr as ts.ArrowFunction | ts.FunctionExpression;
    const setPos = t.getLineAndCol(setFn);
    const paramName = setterParameterName(t, name, setFn.parameters[0]);
    t.emitter.writeLine(`set(${paramName}):`, setPos.line, setPos.col);
    t.emitter.indent();
    if (ts.isBlock(setFn.body)) {
      t.visitBlock(setFn.body);
    } else {
      emitParameterBoxes(t, setFn);
      t.emitExpressionAsStatement(setFn.body);
    }
    t.emitter.dedent();
  }

  t.emitter.dedent();
}

/**
 * Resolve type for gd.getset: generic arg > property annotation > set param >
 * value inference. A WRITTEN type ends the search even when GDScript has no
 * name for it: `unknown` says the type is not known, and guessing one from
 * the value gave `var g: int = 5` for a getter returning 2.5, cutting every
 * read to an int.
 */
function resolveGetsetType(
  call: ts.CallExpression,
  node: ts.PropertyDeclaration,
  getExpr: ts.Expression | null | undefined,
  setExpr: ts.Expression | null | undefined,
  valueExpr: ts.Expression | undefined,
  name: string,
  t: TransformerDelegate,
): string | null {
  const written = call.typeArguments?.[0] ?? node.type;
  if (written) {
    const gdType = tsTypeNodeToGdType(
      written,
      t.ctx.checker,
      t.currentClassName,
      t.ctx.registry,
    );
    // `typeof <expr>` names no type of its own; the checker knows what it is.
    if (gdType || !ts.isTypeQueryNode(written)) return gdType;
    return provableGdType(t.ctx.checker.getTypeFromTypeNode(written), node, t);
  }
  let gdType: string | null = null;
  if (setExpr) {
    const setType = t.ctx.checker.getTypeAtLocation(setExpr);
    const sigs = ts.getCallSignatures(setType);
    const param = sigs[0]?.getParameters()[0];
    if (param) {
      const paramDecl = ts.getValueDeclaration(param);
      if (paramDecl) {
        gdType = provableGdType(
          t.ctx.checker.getTypeOfSymbolAtLocation(param, paramDecl),
          node,
          t,
        );
      }
    }
  }
  // The value is what reading gives only when nothing else is returned.
  if (!gdType && valueExpr && (!getExpr || returnsField(getExpr, name))) {
    if (ts.isNumericLiteral(valueExpr)) {
      const raw = valueExpr.getText().replaceAll('_', '');
      gdType = isIntLiteral(raw) ? 'int' : 'float';
    } else {
      const inferred = t.ctx.checker.getTypeAtLocation(valueExpr);
      gdType = provableGdType(
        t.ctx.checker.getBaseTypeOfLiteralType(inferred),
        node,
        t,
      );
    }
  }
  return gdType;
}

/**
 * The GDScript type a resolved `ts.Type` PROVES, or null.
 *
 * The earlier steps read a type NODE and hand it to
 * `tsTypeNodeToGdType`, which classifies what was WRITTEN. These last
 * two have only a resolved type, so all they can read is its
 * TypeScript spelling — which has to be translated, not trusted: it
 * used to be emitted almost verbatim, which is how `number[]` reached
 * the `.gd`. A spelling proves a GD type only when it is a primitive,
 * or an engine name the user has not redeclared. Anything else is
 * dropped, which is always safe — a GD type hint is optional.
 *
 * Two things deliberately do not survive the trip:
 *
 * - A plain `number`, which may be an int. Answering `float` is still safe:
 *   Godot converts an int to a float on assignment.
 * - Arrays. That same widening stops being safe inside one, because
 *   `Array[T]` is INVARIANT in Godot — `Array[float]` refuses an
 *   `Array[int]` value, and `Array[String]` refuses `Array[StringName]`
 *   (`type StringName = String` erases the same way). A resolved type
 *   cannot tell those apart, so no array is answered here at all. A
 *   WRITTEN `int[]` still becomes `Array[int]` through the node path.
 */
function provableGdType(
  type: ts.Type,
  node: ts.PropertyDeclaration,
  t: TransformerDelegate,
): string | null {
  // `T | null` is read as `T`: a union has no symbol of its own, and the
  // name rules below need `T`'s declarations, not just its spelling.
  const nonNull = t.ctx.checker.getNonNullableType(type);
  const name = t.ctx.checker
    .typeToString(nonNull, node, ts.TypeFormatFlags.NoTruncation)
    .trim();

  // Only an object-typed GD variable holds `null`, so `int | null` has no
  // GD type (the rule `tsTypeNodeToGdType` applies to a written union).
  const gdType = provableName(name, nonNull, t);
  if (!gdType || nonNull === type || !t.ctx.registry) return gdType;
  return isReferenceType(gdType, t.ctx.registry) ? gdType : null;
}

function provableName(
  name: string,
  nonNull: ts.Type,
  t: TransformerDelegate,
): string | null {
  if (name === 'number') return 'float';
  if (numberName(nonNull) === name) return name;
  if (name === 'boolean') return 'bool';
  if (name === 'string') return 'String';

  // The same name rules a written type goes through: the user's own
  // name is theirs, and the renamed engine classes are respelled —
  // `GodotObject` is GDScript's `Object`, while TS's `Object` is the
  // plain-object interface, which a GD `Object` hint would refuse at
  // runtime (a Dictionary is no Object).
  const symbol = nonNull.getAliasSymbol() ?? nonNull.getSymbol();
  return (
    engineTypeName(name, ts.getDeclarations(symbol), t.ctx.registry) ?? null
  );
}

/** `fn` of `this.fn`, or of `ClassName.fn` on the class around it. */
function extractFunctionRefName(expr: ts.Expression): string | null {
  if (
    ts.isPropertyAccessExpression(expr) &&
    namesOwnMember(expr) &&
    ts.isIdentifier(expr.name)
  )
    return expr.name.text;
  if (ts.isIdentifier(expr)) return expr.text;
  return null;
}
