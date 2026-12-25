import * as ts from '../../typescript/index.ts';
import { effectiveParent } from './effective-parent.ts';
import { checkNativeEnumNamespaceReference } from './native-enum-access.ts';
import { checkStaticThis } from './static-this.ts';
import type { TransformerDelegate } from './transformer-types.ts';

/**
 * Promise method names that can't map to GDScript. `.then` / `.catch`
 * / `.finally` would need callback-based desugaring, but GD's
 * coroutine model works the other way round — the whole point of
 * `await` is that you don't need `.then`. Flag any access of these
 * method names on a Promise-typed object as a `type-error`; the
 * emitted GD would be broken (`.then` doesn't exist on GD's
 * `GDScriptFunctionState`), but leaving GD output intact keeps
 * downstream lint/Godot passes informative.
 */
const PROMISE_FORBIDDEN_METHODS = new Set<string>(['then', 'catch', 'finally']);

/**
 * True when `node` is the direct `.type` slot of a function-like
 * declaration that carries the `async` modifier. This is the ONLY
 * position where an explicit `Promise<T>` annotation is meaningful
 * in this project — async functions/methods/arrows desugar to GD
 * coroutines, and the `Promise<T>` wrapper is stripped by
 * `tsTypeNodeToGdType` before emit.
 *
 * Anything else — variable annotations, parameter types, non-async
 * return types, nested generics, type aliases, generic constraints
 * — is explicit Promise usage that has no GD counterpart.
 *
 * The four kinds below are the ONLY function-like declarations that
 * can carry an `async` modifier in TypeScript. Getters/setters, the
 * constructor, `MethodSignature`, `FunctionTypeNode`, and call/
 * construct signatures cannot be async — a `Promise<T>` return on
 * any of those correctly falls through and gets flagged. Do NOT
 * expand this list.
 */
function isAsyncFunctionReturnTypeSlot(node: ts.TypeReferenceNode): boolean {
  const parent = node.parent;
  if (!parent) return false;
  const isFunctionLikeReturnSlot =
    (ts.isFunctionDeclaration(parent) ||
      ts.isMethodDeclaration(parent) ||
      ts.isArrowFunction(parent) ||
      ts.isFunctionExpression(parent)) &&
    parent.type === node;
  if (!isFunctionLikeReturnSlot) return false;
  const modifiers = ts.canHaveModifiers(parent)
    ? parent.getModifiers()
    : undefined;
  return modifiers?.some((m) => m.kind === ts.SyntaxKind.AsyncKeyword) ?? false;
}

/**
 * Type-reference names that represent "a thing you await" at the TS
 * type level. Both have no GD counterpart:
 *   - `Promise<T>` — the standard lib type. `await` unwraps it.
 *   - `PromiseLike<T>` — the structural minimum (`.then` only). TS's
 *                       `await` accepts either interchangeably.
 * Users rarely write `PromiseLike` explicitly, but when they do the
 * intent is identical ("this is awaitable") and GDScript has no way
 * to express it.
 */
const FORBIDDEN_PROMISE_TYPE_NAMES = new Set<string>([
  'Promise',
  'PromiseLike',
]);

/**
 * The source pre-pass forbids explicit `Promise<T>` / `PromiseLike<T>` type
 * annotations anywhere except as the return type of an `async`
 * function / method / arrow.
 *
 * Walks the whole source file once so variable annotations,
 * parameter types, non-async return types, type aliases, generic
 * constraints, and nested positions (e.g. `Array<Promise<T>>`) are
 * all caught in a single place — no per-call-site sprinkling.
 *
 * Only flags USER-WRITTEN annotations (TypeReferenceNodes with a
 * forbidden name). Inferred Promise types from `async` functions
 * aren't touched here — those are handled by
 * `tsTypeNodeToGdType` stripping `Promise<T>` → `T` on emission,
 * and by `checkPromiseUsedAsValue` for value-position misuse.
 *
 * A symbol-level check (via `checker.getSymbolAtLocation`) runs
 * only when the name-based gate already matched, so the cost is
 * bounded by the number of Promise-named references in the file
 * (typically 0–5). It filters out user-shadowed names like
 * `class Promise {}` that aren't actually the global Promise.
 */
export function checkSourceReferences(t: TransformerDelegate): void {
  const walk = (node: ts.Node): void => {
    checkNativeEnumNamespaceReference(t, node);
    checkStaticThis(t, node);
    if (
      ts.isTypeReferenceNode(node) &&
      ts.isIdentifier(node.typeName) &&
      FORBIDDEN_PROMISE_TYPE_NAMES.has(node.typeName.text) &&
      !isAsyncFunctionReturnTypeSlot(node) &&
      resolvesToBuiltinAwaitable(t, node.typeName)
    ) {
      const typeName = node.typeName.text;
      t.addDiagnostic(
        node,
        'type-error',
        `Explicit \`${typeName}<T>\` type is forbidden except as the return type of ` +
          'an `async` function / method / arrow. GDScript has no Promise — ' +
          'remove the annotation, or wrap the callsite in an `async` function ' +
          'whose `Promise<T>` return is auto-unwrapped on emit.',
      );
      // Still recurse into type arguments — `Promise<Promise<T>>` must
      // flag the INNER one too (nested Promises are invalid anywhere,
      // including inside an otherwise-allowed async return slot).
    }
    node.forEachChild(walk);
  };
  walk(t.ctx.sourceFile);
}

/**
 * True when the identifier resolves to the built-in `Promise` /
 * `PromiseLike` type from TypeScript's lib, NOT a user-defined
 * symbol that happens to share the name. Defense-in-depth for the
 * rare case of `class Promise {}` shadowing the global — without
 * this filter the name-only check would mis-flag uses of the
 * shadow.
 *
 * When the symbol can't be resolved (no type-checker, or an
 * unresolvable name), defaults to `true` — safer to over-flag than
 * to silently let a real Promise reference through.
 */
function resolvesToBuiltinAwaitable(
  t: TransformerDelegate,
  identifier: ts.Identifier,
): boolean {
  const symbol = t.ctx.checker.getSymbolAtLocation(identifier);
  if (!symbol) return true;
  // The global Promise / PromiseLike declarations live in lib files
  // whose names contain ".d.ts". A user class shadowing them would
  // be declared in a user `.ts` file. Checking the declaration's
  // source-file name is cheap and avoids comparing against the
  // global symbol directly (which requires a global-scope lookup
  // and more plumbing).
  const decls = ts.getDeclarations(symbol);
  if (decls.length === 0) return true;
  return decls.some((d) => {
    const fileName = d.getSourceFile().fileName;
    return fileName.includes('/lib.') || fileName.includes('\\lib.');
  });
}

export function checkPromiseMethodAccess(
  t: TransformerDelegate,
  node: ts.PropertyAccessExpression,
): void {
  if (!PROMISE_FORBIDDEN_METHODS.has(node.name.text)) return;
  const objType = t.ctx.checker.getTypeAtLocation(node.expression);
  if (!isPromiseType(objType)) return;
  const method = node.name.text;
  const hint =
    method === 'catch'
      ? 'and no exceptions, so there is nothing to catch. Let the coroutine return an error value (`null`, an `Error` code) and check the result of `await fn()`'
      : method === 'finally'
        ? '— run cleanup after `await` completes — GDScript has no `finally` equivalent for coroutines'
        : '— use `await` and normal control flow — the unwrapped value is what you get from `await fn()`';
  t.addDiagnostic(
    node.name,
    'type-error',
    `Promise.${method} is not supported in GDScript. GDScript has no Promise type ${hint}.`,
  );
}

/**
 * True when `type` is a TypeScript `Promise<T>` (or a union/intersection that
 * contains one). In GDScript there is no Promise; an unawaited coroutine
 * yields a `GDScriptFunctionState` at runtime, not the resolved value.
 */
function isPromiseType(type: ts.Type): boolean {
  if (type.isUnionType() || type.isIntersectionType()) {
    return type.getTypes().some((t) => isPromiseType(t));
  }
  const symbol = type.getAliasSymbol() ?? type.getSymbol();
  return symbol?.name === 'Promise';
}

/**
 * Report a `type-error` when a call that returns `Promise<T>` is used as a
 * value without `await`. Calls used as statements (value discarded) and
 * calls directly awaited are fine.
 *
 * Only checks call expressions — other producers of Promise values (e.g.
 * reading a Promise-typed variable) are rare, and the error at the call
 * site that originally created the Promise covers the common path.
 */
export function checkPromiseUsedAsValue(
  t: TransformerDelegate,
  node: ts.CallExpression,
): void {
  const returnType = t.ctx.checker.getTypeAtLocation(node);
  if (!isPromiseType(returnType)) return;
  const parent = effectiveParent(node);
  if (!parent) return;
  // `await fn()` — the whole point of the Promise, clearly fine.
  if (ts.isAwaitExpression(parent)) return;
  // `fn();` on its own line — value is discarded, same as not caring about
  // the coroutine's result in GD. Allowed.
  if (ts.isExpressionStatement(parent)) return;
  t.addDiagnostic(
    node,
    'type-error',
    'Promise value used without `await`. In GDScript an unawaited coroutine ' +
      'resolves to a `GDScriptFunctionState`, not the value — this will fail ' +
      'at runtime. Prefix with `await`, or discard the call as a statement.',
  );
}
