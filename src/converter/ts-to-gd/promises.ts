import * as ts from '../../typescript/index.ts';
import { checkCaptures } from './capture-boxes.ts';
import { hasDeclareModifier, isAmbient } from '../common/gd-names.ts';
import { effectiveParent } from './effective-parent.ts';
import { withoutOuterWrappers } from './operator-tokens.ts';
import { checkNativeEnumNamespaceReference } from './native-enum-access.ts';
import { checkStaticThis, checkStaticWrite } from './static-this.ts';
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

/** In a `type` or a `declare`, which leave nothing in the output. */
function isErasedType(node: ts.Node): boolean {
  for (let n = node.parent; n; n = n.parent) {
    if (ts.isTypeAliasDeclaration(n) || hasDeclareModifier(n)) return true;
  }
  return false;
}

/**
 * True where `Promise<T>` only says what a call gives: the return type of an
 * `async` function, which goes out as a coroutine with the return type `T`, and
 * that of a function type, a method signature, an abstract method or an
 * overload. Calls through those are checked like any other call.
 *
 * Anything else (a variable, a parameter, a field, the result of a function that
 * isn't `async`) would hold a promise, which GDScript doesn't have.
 */
function isAllowedPromiseType(node: ts.TypeReferenceNode): boolean {
  const parent = node.parent;
  if (!parent) return false;
  if (isErasedType(node)) return true;
  // `Awaited<Promise<int>>` is `int`: no value has the type in it.
  if (
    ts.isTypeReferenceNode(parent) &&
    parent.typeName.getText() === 'Awaited'
  ) {
    return true;
  }
  // `f: (x: int) => Promise<int>` says the same of a function value.
  if (
    (ts.isFunctionTypeNode(parent) ||
      ts.isMethodSignatureDeclaration(parent) ||
      ts.isCallSignatureDeclaration(parent)) &&
    parent.type === node
  ) {
    return true;
  }
  const isFunctionLikeReturnSlot =
    (ts.isFunctionDeclaration(parent) ||
      ts.isMethodDeclaration(parent) ||
      ts.isArrowFunction(parent) ||
      ts.isFunctionExpression(parent)) &&
    parent.type === node;
  if (!isFunctionLikeReturnSlot) return false;
  // An abstract method or an overload: it only says what its calls give, and
  // those are checked.
  if (!parent.body) return true;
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
    checkStaticWrite(t, node);
    if (
      ts.isTypeReferenceNode(node) &&
      ts.isIdentifier(node.typeName) &&
      FORBIDDEN_PROMISE_TYPE_NAMES.has(node.typeName.text) &&
      !isAllowedPromiseType(node) &&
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
  checkCaptures(t);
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
  // It is declared in a lib file, or in this package's typings for a project
  // with `noLib`; a class of the user's that hides it is in a `.ts` file.
  return ts.getDeclarations(symbol).every(isAmbient);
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
  const parent = effectiveParent(node);
  if (!parent) return;
  if (!isPromiseType(returnType)) {
    if (!ts.isExpressionStatement(parent) && holdsPromises(t, returnType)) {
      t.addDiagnostic(node, 'type-error', HELD_PROMISES_ERROR);
    }
    return;
  }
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

const HELD_PROMISES_ERROR =
  'This gives a list of coroutines that already run. GDScript has no Promise ' +
  'to keep: an `await` of one that has ended waits forever. Await each call ' +
  'where you make it, `for (const x of list) await f(x)`.';

const HELD_PROMISE_ERROR =
  'This awaits a coroutine that was started before. GDScript has no Promise to ' +
  'keep: if the coroutine has ended by now, the `await` waits forever. Await ' +
  'the call itself, `await f()`.';

const THEN_ERROR =
  '`await` calls the `then` method of an object in JavaScript. GDScript waits ' +
  'only for coroutines and signals and would give the object itself. Await a ' +
  'signal or an `async` function.';

const NO_WAIT_WARNING =
  '`await` of a value that is there already does not wait in Godot, so the ' +
  'code behind it runs before the caller goes on, other than in JavaScript. ' +
  'Await a signal such as `process_frame` to go on later.';

/** True for an array, dictionary or object type with promises in it. */
function holdsPromises(
  t: TransformerDelegate,
  type: ts.Type,
  depth = 0,
): boolean {
  if (depth > 3) return false;
  if (type.isUnionType() || type.isIntersectionType()) {
    return type.getTypes().some((m) => holdsPromises(t, m, depth));
  }
  const { checker } = t.ctx;
  if (!checker.isArrayType(type) && !checker.isTupleType(type)) return false;
  return checker
    .getTypeArguments(type as ts.TypeReference)
    .some((e) => isPromiseType(e) || holdsPromises(t, e, depth + 1));
}

/** Report an `await` that never ends in Godot, or that doesn't wait there. */
export function checkAwait(
  t: TransformerDelegate,
  node: ts.AwaitExpression,
): void {
  const value = withoutOuterWrappers(node.expression);
  // What a call gives is checked there.
  if (ts.isCallExpression(value)) return;
  const type = t.ctx.checker.getTypeAtLocation(value);
  if (isPromiseType(type)) {
    if (!ts.isConditionalExpression(value)) {
      t.addDiagnostic(value, 'type-error', HELD_PROMISE_ERROR);
    }
    return;
  }
  // The typings give a signal a `then`, for the type of its `await`.
  const then = type.getProperty('then');
  if (then && !ts.getDeclarations(then).every(isAmbient)) {
    t.addDiagnostic(value, 'error', THEN_ERROR);
    return;
  }
  const ready =
    ts.TypeFlags.NumberLike |
    ts.TypeFlags.StringLike |
    ts.TypeFlags.BooleanLike |
    ts.TypeFlags.Null |
    ts.TypeFlags.Undefined;
  const members = type.isUnionType() ? type.getTypes() : [type];
  if (members.every((m) => m.flags & ready)) {
    t.addDiagnostic(value, 'warning', NO_WAIT_WARNING);
  }
}

/** Report a `for await` over coroutines that already run. */
export function checkForAwait(
  t: TransformerDelegate,
  node: ts.ForOfStatement,
): void {
  if (!node.awaitModifier || ts.isCallExpression(node.expression)) return;
  if (holdsPromises(t, t.ctx.checker.getTypeAtLocation(node.expression))) {
    t.addDiagnostic(node.expression, 'type-error', HELD_PROMISES_ERROR);
  }
}
