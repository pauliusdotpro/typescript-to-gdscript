/**
 * Per-class context for GD→TS emission.
 *
 * Every class (top-level script class OR inner class) has its own set
 * of member names, static classification, inferred types, and lifted
 * type names. Rather than mutating these fields on `GdToTsContext`
 * directly and manually save/restore-ing around inner class emission
 * — which accumulated bugs across iterations — we collect them once
 * into an immutable `ClassScope` and install it via `withClassScope`,
 * which guarantees restore-on-exit through `try/finally`.
 *
 * ## Building a scope
 *
 * `buildClassScope(className, statements, ctx)` walks a class body
 * (or the file root for the script class) ONCE and returns the
 * populated scope. Pure — no mutation beyond temporarily installing
 * the partial scope's `classMemberTypes` on `ctx` so
 * `inferExprType` value inferences during the walk can see
 * same-class members already collected.
 *
 * ## Entering a scope
 *
 * `withClassScope(ctx, scope, fn)` swaps the six per-class fields
 * onto `ctx`, runs `fn`, then restores — even if `fn` throws.
 * Function-scope state (`localVars`, `localVarTypes`) is always reset
 * fresh on entry since function-scope doesn't leak across class
 * boundaries.
 */

import { SyntaxType, type SyntaxNode } from '../../parser/gdscript/types.ts';
import {
  implicitBase,
  resolveAllInheritedMembers,
  resolveInheritedMemberTypes,
  scriptAncestors,
  type GdToTsContext,
} from './context.ts';
import { absoluteExtends } from './script-paths.ts';
import {
  extractGdTypeName,
  inferExprType,
  isStaticFunction,
} from './type-inference.ts';

export interface ClassScope {
  /** TS-side class name (already-escaped, e.g. `G_Foo` for a GD `_Foo`). */
  className: string;
  /** Known instance + static member names — drives `this.X` prefixing. */
  classMembers: Set<string>;
  /**
   * Names accessed via `ClassName.X` rather than `this.X` — consts,
   * static vars, enums, inner classes, static funcs.
   */
  staticMembers: Set<string>;
  /**
   * The {@link staticMembers} that lift into the paired `namespace` (consts,
   * enums, enumerators, inner classes): inside it they are in scope by their
   * bare name.
   */
  liftedMembers: Set<string>;
  /**
   * Resolved GD type strings per member name (for `gd.ops` detection), and
   * per `name()` the declared return type of a function.
   */
  classMemberTypes: Map<string, string>;
  /**
   * Class-level types that can qualify as `ClassName.X` in emitted TS
   * (enum names + inner class names). See `type-names.ts`.
   */
  classTypeNames: Set<string>;
  /** Subset of {@link classTypeNames} that are enums (not inner classes). */
  classEnumNames: Set<string>;
  /** Enums of its inner classes, by their dotted name (`Inner.Mode`). */
  nestedEnums: Set<string>;
  /** The class it extends, as GDScript names it. */
  base: string;
  /**
   * Per static name of the script classes it inherits from (constant, enum,
   * enumerator, inner class, static function or variable): the class that
   * declares it.
   */
  inheritedStatics: Map<string, string>;
  /** The scope of the class this one is declared in, whose constants it sees. */
  outer: ClassScope | null;
}

/**
 * Walk a class body (or the file root for the script class) and
 * collect everything that belongs in the per-class scope. Returns a
 * fresh scope — doesn't persistently mutate `ctx`.
 *
 * @param className  TS-side class name (already escaped).
 * @param statements The class body's children (for inner classes)
 *                   or the file root's children (for script class).
 *                   Non-member node types are ignored.
 * @param extendsClass The raw `extends` target, `''` without one.
 * @param ctx        Used only for `inferExprType` (reads
 *                   `registry`, `localVarTypes`, `classMemberTypes`).
 *                   The partial scope's `classMemberTypes` is
 *                   temporarily installed so value-expr inferences
 *                   during the walk see same-class members already
 *                   collected.
 */
export function buildClassScope(
  className: string,
  statements: readonly SyntaxNode[],
  extendsClass: string,
  ctx: GdToTsContext,
): ClassScope {
  const scope: ClassScope = {
    className,
    classMembers: new Set(),
    staticMembers: new Set(),
    liftedMembers: new Set(),
    classMemberTypes: new Map(),
    classTypeNames: new Set(),
    classEnumNames: new Set(),
    nestedEnums: new Set(),
    base: implicitBase(absoluteExtends(extendsClass, ctx.filePath)),
    inheritedStatics: new Map(),
    outer: ctx.scope,
  };

  // Temporarily install `scope.classMemberTypes` so `inferExprType`
  // can resolve a member's value-expr type against same-class members
  // that have already been seen in this walk. Restored on exit so the
  // caller's context is untouched.
  const savedMemberTypes = ctx.classMemberTypes;
  ctx.classMemberTypes = scope.classMemberTypes;
  try {
    for (const child of statements) {
      collectMember(child, scope, ctx);
    }
  } finally {
    ctx.classMemberTypes = savedMemberTypes;
  }
  collectInherited(scope, ctx);

  return scope;
}

/** Add what the class inherits; its own members take priority. */
function collectInherited(scope: ClassScope, ctx: GdToTsContext): void {
  const own = new Set(scope.classMembers);
  const { base } = scope;
  for (const name of resolveAllInheritedMembers(
    base,
    ctx.userClasses,
    ctx.registry,
  )) {
    scope.classMembers.add(name);
  }
  resolveInheritedMemberTypes(base, ctx.userClasses, scope.classMemberTypes);
  for (const cls of scriptAncestors(base, ctx.userClasses)) {
    for (const name of cls.staticMembers) {
      if (own.has(name) || scope.inheritedStatics.has(name)) continue;
      // Only a class with a name can be reached by it.
      if (cls.name) scope.inheritedStatics.set(name, cls.name);
    }
  }
}

/**
 * Inspect a single statement and, if it's a class member, add it to
 * `scope`. Non-member nodes (annotations, comments, extends, etc.)
 * are silently ignored — callers pass broader statement lists
 * (e.g. the file root) and rely on this routine to filter.
 */
function collectMember(
  child: SyntaxNode,
  scope: ClassScope,
  ctx: GdToTsContext,
): void {
  if (
    child.type === SyntaxType.FunctionDefinition ||
    child.type === SyntaxType.ConstructorDefinition
  ) {
    const raw = child.childForFieldName('name')?.text ?? '_init';
    const name = raw === '_init' ? 'constructor' : raw;
    scope.classMembers.add(name);
    // `static func foo()` → accessed as `ClassName.foo()` from
    // instance methods, so tracked as static. tree-sitter exposes the
    // keyword as a `static_keyword` child, not a `static` field.
    if (isStaticFunction(child)) scope.staticMembers.add(name);
    const returnType = child.childForFieldName('return_type');
    const returned = returnType && extractGdTypeName(returnType);
    if (returned) scope.classMemberTypes.set(`${name}()`, returned);
    return;
  }

  if (
    child.type === SyntaxType.VariableStatement ||
    child.type === SyntaxType.ExportVariableStatement ||
    child.type === SyntaxType.OnreadyVariableStatement
  ) {
    const name = child.childForFieldName('name')?.text;
    if (!name) return;
    scope.classMembers.add(name);
    const isStatic = child.childForFieldName('static') !== null;
    if (isStatic) scope.staticMembers.add(name);
    const typeNode = child.childForFieldName('type');
    const valueNode = child.childForFieldName('value');
    // `:=` has a type node without a name in it.
    const inferredType =
      (typeNode && extractGdTypeName(typeNode)) ??
      (valueNode && inferExprType(valueNode, ctx));
    if (inferredType) scope.classMemberTypes.set(name, inferredType);
    return;
  }

  if (child.type === SyntaxType.SignalStatement) {
    const name = child.childForFieldName('name')?.text;
    if (name) scope.classMembers.add(name);
    return;
  }

  if (child.type === SyntaxType.ConstStatement) {
    const name = child.childForFieldName('name')?.text;
    if (name) {
      addLifted(name, scope);
      const typeNode = child.childForFieldName('type');
      const valueNode = child.childForFieldName('value');
      const type =
        (typeNode && extractGdTypeName(typeNode)) ??
        (valueNode && inferExprType(valueNode, ctx));
      if (type) scope.classMemberTypes.set(name, type);
    }
    return;
  }

  if (child.type === SyntaxType.EnumDefinition) {
    const nameNode = child.childForFieldName('name');
    if (nameNode) {
      // Named enum → both static access (`ClassName.X.VALUE`) AND a
      // class-level type name (so a type reference `X` can qualify to
      // `ClassName.X`).
      addLifted(nameNode.text, scope);
      scope.classTypeNames.add(nameNode.text);
      scope.classEnumNames.add(nameNode.text);
    } else {
      // Anonymous enum → each enumerator is a static constant in
      // its own right (GDScript flattens them into the class namespace).
      const bodyNode = child.childForFieldName('body');
      if (bodyNode) {
        for (const e of bodyNode.namedChildren) {
          if (e.type !== SyntaxType.Enumerator) continue;
          const eName = e.childForFieldName('left')?.text;
          if (!eName) continue;
          addLifted(eName, scope);
          scope.classMemberTypes.set(eName, 'int');
        }
      }
    }
    return;
  }

  if (child.type === SyntaxType.ClassDefinition) {
    const name = child.childForFieldName('name')?.text;
    if (!name) return;
    addLifted(name, scope);
    scope.classTypeNames.add(name);
    collectNestedEnums(child, name, scope.nestedEnums);
  }
}

/** Add the enums of an inner class to `out`, as `path.Name`. */
export function collectNestedEnums(
  cls: SyntaxNode,
  path: string,
  out: Set<string>,
): void {
  for (const child of cls.childForFieldName('body')?.namedChildren ?? []) {
    const name = child.childForFieldName('name')?.text;
    if (!name) continue;
    if (child.type === SyntaxType.EnumDefinition) out.add(`${path}.${name}`);
    if (child.type === SyntaxType.ClassDefinition) {
      collectNestedEnums(child, `${path}.${name}`, out);
    }
  }
}

/** A constant, enum or inner class: static, and declared in the namespace. */
function addLifted(name: string, scope: ClassScope): void {
  scope.classMembers.add(name);
  scope.staticMembers.add(name);
  scope.liftedMembers.add(name);
}

/**
 * How a bare GDScript name reaches the static or instance member it means, in
 * the TypeScript being emitted: `this.name`, `ClassName.name`, or the bare name
 * where the paired namespace has it in scope. Null when no class in sight has
 * such a member. An inner class sees the constants, enums and classes of the
 * ones around it — not their static functions and variables (verified 4.8:
 * `Identifier "count" not declared in the current scope`).
 */
export function memberReference(
  name: string,
  ctx: GdToTsContext,
): string | null {
  if (ctx.classMembers.has(name)) {
    if (!ctx.staticMembers.has(name)) {
      const owner = ctx.scope?.inheritedStatics.get(name);
      return `${owner ?? 'this'}.${name}`;
    }
    const inScope = ctx.inNamespace && ctx.scope?.liftedMembers.has(name);
    return inScope ? name : `${ctx.className}.${name}`;
  }
  for (let scope = ctx.scope?.outer; scope; scope = scope.outer) {
    if (scope.liftedMembers.has(name)) return name;
  }
  return null;
}

/** Emit declarations that go into the current class's paired `namespace`. */
export function inNamespace<T>(ctx: GdToTsContext, fn: () => T): T {
  const saved = ctx.inNamespace;
  ctx.inNamespace = true;
  try {
    return fn();
  } finally {
    ctx.inNamespace = saved;
  }
}

/**
 * Run `fn` with the given `ClassScope` installed on `ctx`. Swaps
 * `className`, `classMembers`, `staticMembers`, `classMemberTypes`,
 * `classTypeNames`, and RESETS `localVars` / `localVarTypes` to
 * fresh empty collections (function-scope doesn't carry across class
 * boundaries).
 *
 * Restores the previous values on return — including when `fn`
 * throws. This is the single point where per-class scope management
 * happens, replacing the earlier scatter of save/restore triples.
 */
export function withClassScope<T>(
  ctx: GdToTsContext,
  scope: ClassScope,
  fn: () => T,
): T {
  const saved = {
    className: ctx.className,
    classMembers: ctx.classMembers,
    staticMembers: ctx.staticMembers,
    classMemberTypes: ctx.classMemberTypes,
    classTypeNames: ctx.classTypeNames,
    classEnumNames: ctx.classEnumNames,
    localVars: ctx.localVars,
    localVarTypes: ctx.localVarTypes,
    scope: ctx.scope,
    inNamespace: ctx.inNamespace,
  };
  ctx.scope = scope;
  ctx.inNamespace = false;
  ctx.className = scope.className;
  ctx.classMembers = scope.classMembers;
  ctx.staticMembers = scope.staticMembers;
  ctx.classMemberTypes = scope.classMemberTypes;
  ctx.classTypeNames = scope.classTypeNames;
  ctx.classEnumNames = scope.classEnumNames;
  ctx.localVars = new Set();
  ctx.localVarTypes = new Map();
  try {
    return fn();
  } finally {
    ctx.className = saved.className;
    ctx.classMembers = saved.classMembers;
    ctx.staticMembers = saved.staticMembers;
    ctx.classMemberTypes = saved.classMemberTypes;
    ctx.classTypeNames = saved.classTypeNames;
    ctx.classEnumNames = saved.classEnumNames;
    ctx.localVars = saved.localVars;
    ctx.localVarTypes = saved.localVarTypes;
    ctx.scope = saved.scope;
    ctx.inNamespace = saved.inNamespace;
  }
}
