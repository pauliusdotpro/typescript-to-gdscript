import { SyntaxType, type SyntaxNode } from '../../parser/gdscript/types.ts';
import type { GodotClassRegistry } from '../../typings/godot-registry.ts';
import type { GdToTsContext } from './context.ts';
import {
  firstSyntaxChild,
  syntaxChildren,
  typeSourceText,
} from './syntax-children.ts';
import { operatorText, reassociate } from './precedence.ts';

// ─── Type Inference (for gd.ops detection) ──────────────────

/**
 * True when a function/constructor definition carries the `static` keyword.
 * tree-sitter-gdscript represents it as a `static_keyword` NAMED CHILD of the
 * `FunctionDefinition` (unlike variable statements, which expose a `static`
 * field), so `childForFieldName('static')` does NOT find it — we scan the
 * named children instead.
 */
export function isStaticFunction(node: SyntaxNode): boolean {
  return node.namedChildren.some((c) => c.type === SyntaxType.StaticKeyword);
}

/** Extract raw GD type name from a type node */
export function extractGdTypeName(typeNode: SyntaxNode): string | null {
  if (typeNode.type === SyntaxType.Type) {
    return typeSourceText(firstSyntaxChild(typeNode) ?? typeNode);
  }
  if (typeNode.type === SyntaxType.InferredType) {
    return null;
  }
  return typeSourceText(typeNode);
}

/** Infer type from expression without context (for parseGdClassInfo). Only handles constructor calls. */
export function inferExprTypeStatic(
  node: SyntaxNode,
  registry?: GodotClassRegistry,
): string | null {
  if (node.type === SyntaxType.Call) {
    const callee = node.namedChildren[0];
    if (
      callee &&
      callee.type === SyntaxType.Identifier &&
      registry?.isConstructor(callee.text)
    ) {
      return callee.text;
    }
  }
  return literalType(node);
}

/** The type of a literal, null for anything else. */
function literalType(node: SyntaxNode): string | null {
  switch (node.type) {
    case SyntaxType.Integer:
      return 'int';
    case SyntaxType.Float:
      return 'float';
    case SyntaxType.String:
      return 'String';
    case SyntaxType.StringName:
      return 'StringName';
    case SyntaxType.NodePath:
      return 'NodePath';
    case SyntaxType.True:
    case SyntaxType.False:
      return 'bool';
    case SyntaxType.Array:
      return 'Array';
    case SyntaxType.Dictionary:
      return 'Dictionary';
    default:
      return null;
  }
}

/** Operators that always give a bool. */
const BOOL_OPS = new Set([
  ...['==', '!=', '<', '>', '<=', '>='],
  ...['in', 'not in', 'is', 'is not', 'and', 'or', '&&', '||'],
]);

/**
 * Infer the GD type of an expression, for the choices the emitter makes by
 * type (`gd.ops`, `.has()`). Best-effort: a variable without a type counts as
 * what it was initialized with. {@link staticExprType} is the strict form.
 */
export function inferExprType(
  raw: SyntaxNode,
  ctx: GdToTsContext,
): string | null {
  const node = reassociate(raw);
  const literal = literalType(node);
  if (literal) return literal;
  switch (node.type) {
    case SyntaxType.ParenthesizedExpression: {
      const inner = firstSyntaxChild(node);
      return inner ? inferExprType(inner, ctx) : null;
    }
    case SyntaxType.Call: {
      const callee = syntaxChildren(node)[0];
      if (callee?.type !== SyntaxType.Identifier) return null;
      // Constructor call: Vector2(...), Color(...), etc.
      if (ctx.registry.isConstructor(callee.text)) return callee.text;
      if (ctx.registry.isGlobalFunction(callee.text)) return null;
      return memberType(`${callee.text}()`, ctx);
    }
    case SyntaxType.Identifier:
      // Local vars first, then class members
      if (ctx.localVars.has(node.text) || ctx.localVarTypes.has(node.text)) {
        return ctx.localVarTypes.get(node.text) ?? null;
      }
      return memberType(node.text, ctx);
    case SyntaxType.Attribute:
      return selfMemberType(node, ctx);
    case SyntaxType.UnaryOperator: {
      const op = operatorText(node);
      if (op === 'not' || op === '!') return 'bool';
      const operand = firstSyntaxChild(node);
      return operand ? inferExprType(operand, ctx) : null;
    }
    case SyntaxType.BinaryOperator:
      return binaryType(node, ctx);
    case SyntaxType.ConditionalExpression: {
      const left = node.childForFieldName('left');
      const right = node.childForFieldName('right');
      const type = left && inferExprType(left, ctx);
      return type && right && inferExprType(right, ctx) === type ? type : null;
    }
    default:
      return null;
  }
}

/** The type of a member (`name`) or method (`name()`), own or of a class around. */
function memberType(name: string, ctx: GdToTsContext): string | null {
  const own = ctx.classMemberTypes.get(name);
  if (own) return own;
  const bare = name.replace('()', '');
  if (ctx.classMembers.has(bare)) return null;
  for (let scope = ctx.scope?.outer; scope; scope = scope.outer) {
    if (scope.liftedMembers.has(bare)) {
      return scope.classMemberTypes.get(name) ?? null;
    }
  }
  return null;
}

/** `self.name` and `self.name()`; what another object's member is, the typings know. */
function selfMemberType(node: SyntaxNode, ctx: GdToTsContext): string | null {
  const [head, member, ...rest] = syntaxChildren(node);
  if (head?.text !== 'self' || !member || rest.length > 0) return null;
  if (member.type === SyntaxType.Identifier) {
    return ctx.classMemberTypes.get(member.text) ?? null;
  }
  if (member.type !== SyntaxType.AttributeCall) return null;
  const name = syntaxChildren(member)[0]?.text ?? '';
  return ctx.classMemberTypes.get(`${name}()`) ?? null;
}

function binaryType(node: SyntaxNode, ctx: GdToTsContext): string | null {
  const op = operatorText(node);
  if (BOOL_OPS.has(op)) return 'bool';
  const left = node.childForFieldName('left');
  const right = node.childForFieldName('right');
  if (!left || !right) return null;
  if (op === 'as') return typeSourceText(right);
  const leftType = inferExprType(left, ctx);
  if (leftType !== 'int' && leftType !== 'float') return leftType;
  // `2 * vector` is a vector, `1 + 0.5` a float.
  const rightType = inferExprType(right, ctx);
  return rightType === 'int' ? leftType : rightType;
}

/**
 * The type Godot's analyzer gives an expression, for a `:=` whose type has to
 * be written out in TypeScript. Only what follows from the source alone and is
 * a value type: `var x := 1.0` converts what is assigned later (`x = 3` stores
 * `3.0`), so losing that type changes results. Null when not certain; the
 * `inferred-types` post-pass then asks the checker.
 */
export function staticExprType(
  raw: SyntaxNode,
  ctx: GdToTsContext,
): string | null {
  const node = reassociate(raw);
  if (node.type === SyntaxType.Array || node.type === SyntaxType.Dictionary) {
    return null;
  }
  if (node.type === SyntaxType.ParenthesizedExpression) {
    const inner = firstSyntaxChild(node);
    return inner ? staticExprType(inner, ctx) : null;
  }
  if (node.type === SyntaxType.ConditionalExpression) {
    const left = node.childForFieldName('left');
    const right = node.childForFieldName('right');
    const type = left && staticExprType(left, ctx);
    return type && right && staticExprType(right, ctx) === type ? type : null;
  }
  if (node.type === SyntaxType.BinaryOperator) {
    const op = operatorText(node);
    if (BOOL_OPS.has(op)) return 'bool';
    const left = node.childForFieldName('left');
    const right = node.childForFieldName('right');
    if (op === 'as') {
      const type = right ? typeSourceText(right) : '';
      return ctx.registry.isConstructor(type) ? type : null;
    }
    const a = left && staticExprType(left, ctx);
    const b = right && staticExprType(right, ctx);
    const numeric = (t: string | null) => t === 'int' || t === 'float';
    if (numeric(a) && numeric(b)) {
      return a === 'int' && b === 'int' ? 'int' : 'float';
    }
    if (a === 'String' && (op === '%' || (op === '+' && b === a))) return a;
    return null;
  }
  const type = inferExprType(node, ctx);
  if (!type) return null;
  // Containers keep the element types TypeScript infers, and an engine
  // object's type follows from its value.
  const known = ctx.registry.isConstructor(type);
  return known && type !== 'Array' && type !== 'Dictionary' ? type : null;
}

/** `Array[int]` -> `Array`. */
export function baseTypeName(type: string): string {
  return type.replace(/\[.*$/s, '');
}

/**
 * What gives the letters of a string to iterate, which the typings have no
 * iterator for. Without the `false`, an empty string would give one `""`.
 */
export const LETTERS = '.split("", false)';

/**
 * The method that asks a builtin container what GDScript's `x in container`
 * does. Null for a dictionary, where `in` means the same in TypeScript, and
 * for objects, where it asks for a property.
 */
export function contentTestMethodFor(
  type: string,
  registry: GodotClassRegistry,
): 'has' | 'contains' | null {
  if (type === 'String' || type === 'StringName') return 'contains';
  if (type === 'Dictionary' || !registry.isConstructor(type)) return null;
  return registry.getClass(type)?.methods.includes('has') ? 'has' : null;
}

/** GDScript primitive types that use `gd.is()` instead of `instanceof` */
export const GD_IS_PRIMITIVE_TYPES = new Set([
  'int',
  'float',
  'bool',
  'String',
]);

// ─── Helpers ──────────────────────────────────────────────────

/**
 * True when `node` contains an `await` that belongs to the function/lambda
 * owning `node`. Does NOT recurse into nested lambda bodies — a `func(): …:
 * await …` inside the body defines its own async scope and shouldn't force
 * the enclosing function to be async.
 */
export function containsAwait(node: SyntaxNode): boolean {
  if (node.type === SyntaxType.AwaitExpression) return true;
  if (node.type === SyntaxType.Lambda) return false;
  for (const child of node.namedChildren) {
    if (containsAwait(child)) return true;
  }
  return false;
}
