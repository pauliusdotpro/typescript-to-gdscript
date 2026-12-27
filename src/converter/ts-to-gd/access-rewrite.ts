/**
 * Classification helpers for the member-access → `.get()` rewrite.
 *
 * Plain TS object types (interfaces, type literals, inferred object
 * literals) are Dictionaries at GDScript runtime, so standalone member
 * READS on them are emitted as `obj.get("prop")`. `.get()` exists on
 * both `Dictionary` and `Object`, which makes the emitted form valid
 * even when the classification is computed from stale types — the
 * property that lets the watch/check pipeline treat staleness as a
 * visible-diagnostics problem instead of a silent-runtime one.
 *
 * Writes are NOT rewritten (`obj.get("p") = v` is invalid GDScript;
 * plain `obj.prop = v` works on both Dictionary and Object), and
 * chained links / callee positions keep dot access (no safety
 * difference, less output churn).
 */

import * as ts from '../../typescript/index.ts';
import type { GodotClassRegistry } from '../../typings/godot-registry.ts';
import { isAmbient } from '../common/gd-names.ts';
import { isArrayLikeType } from './diagnostics.ts';
import { effectiveNode } from './effective-parent.ts';
import { mayBeMissing } from './missing-element.ts';
import { typeContainsUndefined } from './parameters.ts';
import type { TransformerDelegate } from './transformer-types.ts';

/**
 * True when every non-nullish union constituent of `type` is a plain
 * TS object type — i.e. a value that exists as a `Dictionary` in the
 * generated GDScript.
 *
 * Deliberately conservative: anything unprovable (any/unknown/error
 * types, type parameters, mixed unions) returns false so the caller falls
 * back to the legacy optionality-based behavior. An intersection qualifies
 * only when every part does: a value of `A & B` is one value of both types,
 * so if each is a plain object (a Dictionary in GD), so is the whole — the
 * typings' `AnyKeyDictionary<V>` is one.
 */
export function isPlainObjectType(
  type: ts.Type,
  checker: ts.TypeChecker,
  registry?: GodotClassRegistry,
): boolean {
  const constituents = type.isUnionType()
    ? type
        .getTypes()
        .filter(
          (u) =>
            !(u.flags & ts.TypeFlags.Null) &&
            !(u.flags & ts.TypeFlags.Undefined),
        )
    : [type];
  if (constituents.length === 0) return false;
  return constituents.every((c) =>
    isPlainObjectConstituent(c, checker, registry),
  );
}

function isPlainObjectConstituent(
  type: ts.Type,
  checker: ts.TypeChecker,
  registry?: GodotClassRegistry,
): boolean {
  if (type.isIntersectionType()) {
    const alias = type.getAliasSymbol()?.name;
    if (alias === 'Dictionary' || alias === 'TSOnly') return false;
    return type
      .getTypes()
      .every((part) => isPlainObjectConstituent(part, checker, registry));
  }
  // Only structural object types qualify. Excludes any/unknown/error,
  // primitives, enums, and type parameters (all unprovable or wrong).
  if (!(type.flags & ts.TypeFlags.Object)) return false;
  // Arrays/tuples map to GD Array which has no `.get()`.
  if (checker.isArrayType(type) || checker.isTupleType(type)) return false;
  // Callables / constructor types (incl. `typeof Class` statics access).
  if (
    ts.getCallSignatures(type).length > 0 ||
    ts.getConstructSignatures(type).length > 0
  ) {
    return false;
  }

  // Check both the alias name and the target symbol name, so a type
  // alias can't smuggle an excluded type past the name checks.
  const symbols = [type.getAliasSymbol(), type.getSymbol()].filter((s) => !!s);
  const names = symbols.map((s) => s.name);
  for (const symbol of symbols) {
    const { name } = symbol;
    // A type NAMED `Dictionary` keeps its existing (optionality-based)
    // semantics. The typings' own `Dictionary` never arrives under that name:
    // it resolves to `UntypedDictionary` (an interface, rewritten like any
    // plain object), an index-signature object, or `DictionaryKeyMethods` (an
    // intersection, rejected above). `TSOnly` wraps TS-only values that never
    // reach GD.
    if (name === 'Dictionary' || name === 'TSOnly') return false;
    // Godot engine types are NOT plain objects even though our typings
    // declare many of them as interfaces (value types like Vector2 have
    // no `.get()` at runtime).
    // A type of the user's own may have the name of one.
    if (
      registry &&
      ts.getDeclarations(symbol).every(isAmbient) &&
      (registry.hasClass(name) ||
        registry.isConstructor(name) ||
        registry.isGlobalEnum(name))
    ) {
      return false;
    }
  }
  // Without a registry we cannot prove a NAMED type isn't a Godot type
  // (value types are interfaces in our typings, and `.get()` on them
  // crashes at runtime) — correctness over completeness: drop the
  // rewrite. Anonymous literals (`__type`/`__object`) stay eligible;
  // they can never be Godot types.
  if (!registry && names.some((n) => !n.startsWith('__'))) {
    return false;
  }

  // Class instances (user classes, scene-typing shadow classes) are GD
  // Objects with real properties — keep dot access. Enum objects and
  // namespaces in value position are not Dictionaries either.
  const decls = ts.getDeclarations(type.getSymbol());
  if (
    decls.some(
      (d) =>
        ts.isClassDeclaration(d) ||
        ts.isClassExpression(d) ||
        ts.isEnumDeclaration(d) ||
        ts.isModuleDeclaration(d),
    )
  ) {
    return false;
  }

  return true;
}

/**
 * True for a member of an `any` that may be missing, as the operator around it
 * says: `data.hp ?? 1`, `data['hp'] ??= 1`, `data.next?.hp`. `get` works on
 * dictionaries, arrays and objects.
 */
export function isLookedFor(node: ts.Expression, objType: ts.Type): boolean {
  if (!(objType.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown))) {
    return false;
  }
  const current = effectiveNode(node);
  const { parent } = current;
  if (ts.isBinaryExpression(parent) && parent.left === current) {
    return LOOKS_FIRST.has(parent.operatorToken.kind);
  }
  return (
    (ts.isPropertyAccessExpression(parent) ||
      ts.isElementAccessExpression(parent) ||
      ts.isCallExpression(parent)) &&
    parent.expression === current &&
    !!parent.questionDotToken
  );
}

const LOOKS_FIRST = new Set<ts.SyntaxKind>([
  ts.SyntaxKind.QuestionQuestionToken,
  ts.SyntaxKind.QuestionQuestionEqualsToken,
  ts.SyntaxKind.BarBarEqualsToken,
  ts.SyntaxKind.AmpersandAmpersandEqualsToken,
]);

/**
 * True when `node` is followed by a `.`, a `[` or a call, so that it is a step
 * on the way to something else: `obj.prop.x`, `(obj['prop']!).x = 1`,
 * `(obj.prop as Vector2).y`. Such a step stays `obj.prop`: `get` hands out a
 * copy of a value type, and a write to the copy is lost.
 */
export function isChainedAccess(node: ts.Expression): boolean {
  const current = effectiveNode(node);
  const { parent } = current;
  return (
    !!parent &&
    (ts.isCallExpression(parent) ||
      ts.isPropertyAccessExpression(parent) ||
      ts.isElementAccessExpression(parent)) &&
    parent.expression === current &&
    // `a.b?.c` looks at `a.b` first, which may be missing.
    !parent.questionDotToken
  );
}

let readTarget: ts.Node | null = null;

/** Emit the target of an assignment as the value it has before. */
export function asRead<T>(target: ts.Expression, emit: () => T): T {
  const before = readTarget;
  readTarget = target;
  try {
    return emit();
  } finally {
    readTarget = before;
  }
}

/**
 * True when `node` is the target of an assignment: LHS of `=` or any
 * compound assignment (`+=`, `||=`, …), or the operand of `++`/`--`, through
 * everything that leaves no trace in GDScript (`(obj.prop as int) += 1`).
 *
 * Assignment targets must keep plain dot/index form — `obj.get("p") = v`
 * is invalid GDScript, while `obj.prop = v` is valid on both Dictionary
 * and Object.
 */
export function isAssignmentTarget(node: ts.Expression): boolean {
  if (node === readTarget) return false;
  const current = effectiveNode(node);
  const { parent } = current;
  if (!parent) return false;

  if (
    ts.isBinaryExpression(parent) &&
    parent.left === current &&
    parent.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
    parent.operatorToken.kind <= ts.SyntaxKind.LastAssignment
  ) {
    return true;
  }
  if (
    (ts.isPrefixUnaryExpression(parent) ||
      ts.isPostfixUnaryExpression(parent)) &&
    (parent.operator === ts.SyntaxKind.PlusPlusToken ||
      parent.operator === ts.SyntaxKind.MinusMinusToken)
  ) {
    return true;
  }
  return false;
}

/**
 * True for an `a[b]` that goes out as `a.get(b)`: a read on its own, when the
 * object is a plain TS object (a Dictionary in GD), or when the element type
 * includes `undefined` (legacy fallback for other object kinds).
 */
export function isReadWithGet(
  t: TransformerDelegate,
  node: ts.ElementAccessExpression,
): boolean {
  const { checker, registry } = t.ctx;
  const type = checker.getTypeAtLocation(node.expression);
  return (
    (isPlainObjectType(type, checker, registry) ||
      isLookedFor(node, type) ||
      (typeContainsUndefined(checker.getTypeAtLocation(node)) &&
        !isElementOfChain(t, node))) &&
    !mayBeMissing(t, node) &&
    !isChainedAccess(node) &&
    !isAssignmentTarget(node)
  );
}

/** `list?.[0]`, whose `undefined` stands for the missing list. */
function isElementOfChain(
  t: TransformerDelegate,
  node: ts.ElementAccessExpression,
): boolean {
  const { checker } = t.ctx;
  const type = checker.getTypeAtLocation(node.expression);
  return (
    !!(node.flags & ts.NodeFlags.OptionalChain) &&
    isArrayLikeType(checker.getNonNullableType(type), checker)
  );
}
