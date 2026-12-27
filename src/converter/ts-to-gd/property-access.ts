import * as ts from '../../typescript/index.ts';
import {
  isAssignmentTarget,
  isChainedAccess,
  isLookedFor,
  isPlainObjectType,
} from './access-rewrite.ts';
import { emitOwnField } from './accessor-field.ts';
import { isDictionaryType } from './dictionary-keys.ts';
import { effectiveNode } from './effective-parent.ts';
import { checkClassIndex } from './class-index.ts';
import { emitImportedMember } from './module-imports.ts';
import { checkNativeEnumAccess } from './native-enum-access.ts';
import { optionalMethodAccess } from './optional-method.ts';
import { typeContainsUndefined } from './parameters.ts';
import { receiver } from './precedence.ts';
import { checkPromiseMethodAccess } from './promises.ts';
import { ownClassPrefix } from './self-constant.ts';
import type { TransformerDelegate } from './transformer-types.ts';
import { storesRight } from './operator-tokens.ts';

export function emitPropertyAccess(
  t: TransformerDelegate,
  node: ts.PropertyAccessExpression,
): string {
  checkPromiseMethodAccess(t, node);
  checkClassIndex(t, node);
  // The property's own field inside its accessor is a bare name.
  const ownField = emitOwnField(t, node);
  if (ownField !== null) return ownField;
  const imported = emitImportedMember(t.ctx, t.moduleNames, node);
  if (imported !== null) return imported;
  if (optionalMethodAccess(t, node) === 'by name') {
    const object = receiver(t.emitGdExpr(node.expression));
    return `${object}.get("${node.name.text}")`;
  }
  const propType = t.ctx.checker.getTypeAtLocation(node);
  const objType = t.ctx.checker.getTypeAtLocation(node.expression);
  checkNativeEnumAccess(t, node, propType, objType);

  // `ClassName.member` on the enclosing class, and `this.member`
  // inside a `static` member — which spelling is valid depends on the
  // class and the context, so the decision lives in one place.
  const prefix = ownClassPrefix(t, node.expression, node.name.text);
  if (prefix !== null) return `${prefix}${node.name.text}`;
  const obj = receiver(t.emitGdExpr(node.expression));
  const prop = node.name.text;

  // Property access → `obj.get("prop")` rewrite. Applies to standalone
  // READS when:
  // - the object is a plain TS object type (interface / type literal /
  //   object literal) — a Dictionary in GD, where `.get()` is the
  //   stale-type-safe access form (it also exists on Object); or
  // - the property type includes `undefined` (legacy fallback for other
  //   object kinds).
  // Skip when:
  // - chained or called: obj.prop(), obj.prop.inner, obj.prop["key"]
  // - assignment target: obj.prop = v / obj.prop += v / obj.prop++
  //   (`obj.get("p") = v` is invalid GD; plain assignment works on both
  //   Dictionary and Object)
  // - accessing a class field (always defined in GDScript)
  if (
    isPlainObjectType(objType, t.ctx.checker, t.ctx.registry) ||
    isLookedFor(node, objType) ||
    (!(node.flags & ts.NodeFlags.OptionalChain) &&
      typeContainsUndefined(propType))
  ) {
    // Check if the property is a class field (declared via PropertyDeclaration in a class body).
    // PropertySignature (in interfaces/type literals) is NOT a class field.
    const symbol = t.ctx.checker.getSymbolAtLocation(node.name);
    const isClassField =
      ts.getDeclarations(symbol).some((d) => ts.isPropertyDeclaration(d)) ??
      false;
    if (!isChainedAccess(node) && !isClassField && !isAssignmentTarget(node)) {
      return `${obj}.get("${prop}")`;
    }
  }

  return makesKey(t, node, objType)
    ? `${obj}["${t.escapeGdString(prop)}"]`
    : `${obj}.${prop}`;
}

/**
 * True for `d.b = 1` where the dictionary may not have the key yet. Written with
 * a dot, GDScript adds a `StringName`, which `keys()` hands out and which sorts
 * apart from the strings.
 */
function makesKey(
  t: TransformerDelegate,
  node: ts.PropertyAccessExpression,
  objType: ts.Type,
): boolean {
  const target = effectiveNode(node);
  const { parent } = target;
  if (
    !ts.isBinaryExpression(parent) ||
    parent.left !== target ||
    !storesRight(parent.operatorToken.kind) ||
    !isDictionaryType(t, objType)
  ) {
    return false;
  }
  const type = t.ctx.checker.getNonNullableType(objType);
  const parts = type.isUnionType() ? type.getTypes() : [type];
  return parts.some((part) => {
    const key = t.ctx.checker.getPropertyOfType(part, node.name.text);
    return !key || !!(key.flags & ts.SymbolFlags.Optional);
  });
}
