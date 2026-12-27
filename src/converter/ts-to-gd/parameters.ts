import * as ts from '../../typescript/index.ts';
import { nullableGdType, tsTypeNodeToGdType } from '../common/index.ts';
import { isOrNullCall } from './gd-cast.ts';
import { isGdVariantType } from './diagnostics.ts';
import type { TransformerDelegate } from './transformer-types.ts';
import { localName } from './accessor-field.ts';
import { noteDefault } from './default-lambdas.ts';
import { emitClosed } from './prelude.ts';
import { inferredFloat } from './number-variable.ts';
import { overrideType } from './string-names.ts';
import { isOptionalAbove, overrideHint } from './override-signature.ts';
import { provenDictionaryType } from './typed-dictionary.ts';

export const DESTRUCTURING_ERROR = 'Destructuring is not supported in GDScript';

/** Check a type node for `undefined` keyword and emit a diagnostic. */
export function checkTypeForUndefined(
  t: TransformerDelegate,
  typeNode: ts.TypeNode,
): void {
  if (typeNode.kind === ts.SyntaxKind.UndefinedKeyword) {
    t.addDiagnostic(
      typeNode,
      'type-error',
      '`undefined` type is not supported in GDScript; use `null` instead',
    );
  }
  if (ts.isUnionTypeNode(typeNode)) {
    for (const u of typeNode.types) {
      if (u.kind === ts.SyntaxKind.UndefinedKeyword) {
        t.addDiagnostic(
          u,
          'type-error',
          '`undefined` type is not supported in GDScript; use `null` instead',
        );
      }
    }
  }
}

/** Check if a resolved TS type contains `undefined` (for runtime value checks). */
export function typeContainsUndefined(type: ts.Type): boolean {
  if (type.flags & ts.TypeFlags.Undefined) return true;
  if (type.isUnionType()) {
    return type.getTypes().some((u) => !!(u.flags & ts.TypeFlags.Undefined));
  }
  return false;
}

/**
 * Report each argument of a call or `new` that may be `undefined`. A
 * parameter may have a default, which TypeScript would use for
 * `undefined` where GDScript passes `null`, and which function receives
 * the value is not provable at the call (`bind`, `Callable.call`,
 * `emit_signal`, an override, a reassigned variable). So `undefined` may
 * not reach an argument at all: everywhere else it already is `null`.
 * Skips literal `undefined`, which `emitExpression` already reports, a
 * spread, and the argument of `gd.orNull(x)`, the way out.
 */
export function checkUndefinedArguments(
  t: TransformerDelegate,
  node: ts.CallExpression | ts.NewExpression,
): void {
  if (isOrNullCall(node)) return;
  const checker = t.ctx.checker;
  for (const arg of node.arguments ?? []) {
    if (ts.isSpreadElement(arg)) continue;
    if (ts.isIdentifier(arg) && arg.text === 'undefined') continue;
    if (!typeContainsUndefined(checker.getTypeAtLocation(arg))) continue;
    const text = arg.getText();
    t.addDiagnostic(
      arg,
      'type-error',
      `Argument '${text}' may be 'undefined': a parameter default would ` +
        `apply in TypeScript, GDScript passes \`null\`. Narrow it, or ` +
        `pass \`gd.orNull(${text})\` where \`null\` is accepted.`,
    );
  }
}

/**
 * Emit a parameter list as a GDScript parameter string.
 * Handles optional/null/vararg/undefined semantics.
 */
export function emitParameters(
  t: TransformerDelegate,
  params: ts.NodeArray<ts.ParameterDeclaration>,
): string {
  // `this` has a type in the list, but is no parameter.
  return params
    .filter((p) => p.name.getText() !== 'this')
    .map((p, index) => {
      if (!ts.isIdentifier(p.name)) {
        t.addDiagnostic(p.name, 'error', DESTRUCTURING_ERROR);
        return `_arg${index}`;
      }
      const name = localName(t, p.name);
      const isRest = !!p.dotDotDotToken;

      // Check for `undefined` in type annotations (type position, not value)
      if (p.type) {
        checkTypeForUndefined(t, p.type);
      }

      if (isRest) {
        // Rest parameter: `...args: Type[]` -> `...args: Array` or `...args`
        // GDScript varargs use `...name` or `...name: Array`
        let gdType: string | null = null;
        if (p.type) {
          // Strip array wrapper: `any[]` -> null, `Type[]` -> Array, `Array<Type>` -> Array
          const typeText = p.type.getText();
          if (typeText === 'any[]' || typeText === 'unknown[]') {
            gdType = null;
          } else {
            gdType = 'Array';
          }
        }
        const typeAnnotation = gdType ? `: ${gdType}` : '';
        return `...${name}${typeAnnotation}`;
      }

      // An omitted argument defaults to null, just like an unset optional field.
      const needsNullDefault =
        (p.questionToken && !p.initializer) ||
        p.initializer?.kind === ts.SyntaxKind.NullKeyword ||
        isOptionalAbove(t, p);
      const resolveType = needsNullDefault
        ? nullableGdType
        : tsTypeNodeToGdType;
      const written = provenDictionaryType(
        t,
        p,
        resolveType(p.type, t.ctx.checker, t.currentClassName, t.ctx.registry),
      );
      const gdType = overrideHint(
        t,
        p,
        overrideType(t, p.parent, p, written) ?? inferredFloat(t, p),
      );

      if (needsNullDefault) {
        return `${name}${gdType ? `: ${gdType}` : ''} = null`;
      }

      const value = p.initializer && emitClosed(t, p.initializer);
      if (value) noteDefault(t, p, value);
      const defaultValue = value ? ` = ${value}` : '';
      // Omit type annotation for variant/constructor types with non-null defaults
      // (GDScript infers type from the constructor call, e.g. Vector2.DOWN -> Vector2)
      const omitType =
        gdType && p.initializer && isGdVariantType(gdType, t.ctx.diagInfo);
      const typeAnnotation = gdType && !omitType ? `: ${gdType}` : '';
      return `${name}${typeAnnotation}${defaultValue}`;
    })
    .join(', ');
}
