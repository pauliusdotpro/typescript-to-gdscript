import * as ts from '../../typescript/index.ts';
import {
  isAssignmentTarget,
  isChainedAccess,
  isPlainObjectType,
} from './access-rewrite.ts';
import { emitOwnField } from './accessor-field.ts';
import { emitImportedMember } from './module-imports.ts';
import { checkNativeEnumAccess } from './native-enum-access.ts';
import { resolveOwnClassRef } from './own-class-ref.ts';
import { typeContainsUndefined } from './parameters.ts';
import { receiver } from './precedence.ts';
import { checkPromiseMethodAccess } from './promises.ts';
import type { TransformerDelegate } from './transformer-types.ts';

export function emitPropertyAccess(
  t: TransformerDelegate,
  node: ts.PropertyAccessExpression,
): string {
  // Optional chaining (?.) -> not supported
  if (node.questionDotToken) {
    t.addDiagnostic(
      node,
      'error',
      'Optional chaining (`?.`) is not supported in GDScript',
    );
  }

  checkPromiseMethodAccess(t, node);
  // The property's own field inside its accessor is a bare name.
  const ownField = emitOwnField(t, node);
  if (ownField !== null) return ownField;
  const imported = emitImportedMember(t.ctx, t.moduleNames, node);
  if (imported !== null) return imported;
  const propType = t.ctx.checker.getTypeAtLocation(node);
  const objType = t.ctx.checker.getTypeAtLocation(node.expression);
  checkNativeEnumAccess(t, node, propType, objType);

  // `ClassName.member` on the enclosing class, and `this.member`
  // inside a `static` member — which spelling is valid depends on the
  // class and the context, so the decision lives in one place.
  const ownRef = resolveOwnClassRef(
    node.expression,
    node.name.text,
    t.currentClassName,
  );
  if (ownRef.kind === 'unsupported') {
    t.addDiagnostic(node, 'error', ownRef.reason);
    return node.name.text;
  }
  if (ownRef.kind === 'prefix') {
    return `${ownRef.text}${node.name.text}`;
  }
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
    typeContainsUndefined(propType)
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

  return `${obj}.${prop}`;
}
