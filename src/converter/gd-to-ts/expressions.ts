import { SyntaxType, type SyntaxNode } from '../../parser/gdscript/types.ts';
import type { GdToTsContext } from './context.ts';
import { memberReference } from './class-scope.ts';
import { emitBlockStyleComment, emitCommentLine } from './comments.ts';
import { emitDictionary } from './dictionaries.ts';
import { report } from './report.ts';
import { resourcePath } from './script-paths.ts';
import { selfClassNameIfMatches } from './type-names.ts';
import { emitLambda } from './functions.ts';
import { tsLocalName } from './lambda-copies.ts';
import { sanitizeFunctionName } from '../../typings/class-generator.ts';
import { firstSyntaxChild, syntaxChildren } from './syntax-children.ts';
import { emitOperand, emitWithPrec, TS_PREC } from './operators.ts';
import { reassociate } from './precedence.ts';
import {
  emitNodePathArgument,
  emitNumber,
  emitQuotedString,
  emitString,
} from './literals.ts';

// ─── Expressions ──────────────────────────────────────────────

export function emitExpr(raw: SyntaxNode, ctx: GdToTsContext): string {
  // The grammar groups operators its own way; read them as Godot does.
  const node = reassociate(raw);
  if (node.type === SyntaxType.Identifier) {
    if (node.text === 'self') return 'this';
    if (node.text === 'null') return 'null';
    if (node.text === 'true') return 'true';
    if (node.text === 'false') return 'false';
    // If identifier is a known class member AND not a local variable,
    // prefix with `this.` (instance) or `ClassName.` (static — const /
    // static var / enum / inner class / static func). Matches GDScript's
    // convention of accessing statics via the class name.
    const member = ctx.localVars.has(node.text)
      ? null
      : memberReference(node.text, ctx);
    if (member) return member;
    // Global enum constant → qualified name (e.g. KEY_F21 → Key.KEY_F21)
    const enumQualified = ctx.globalEnumMap.get(node.text);
    if (enumQualified) return enumQualified;
    // Bare reference. Only a LOCAL binding (var / param / loop var) gets
    // reserved-word escaping (GD `function` → TS `function_`); global names
    // stay verbatim — they're not bindings.
    if (ctx.localVars.has(node.text)) return tsLocalName(ctx, node.text);
    // … except a global whose name TypeScript cannot spell. As a CALL it
    // routes through `gd.` (see `emitCall`); as a VALUE — `var c: Callable
    // = typeof`, which GDScript accepts — there is nothing to emit. The
    // bare name is a TS syntax error, and `gd.typeof` is a TS value that
    // converts back to `gd.get("typeof")` rather than to the callable, so
    // both spellings are wrong in different ways. Say so instead.
    if (
      ctx.registry.isGlobalFunction(node.text) &&
      sanitizeFunctionName(node.text) !== node.text
    ) {
      ctx.diagnostics.push({
        message:
          `\`${node.text}\` is used as a value here, and TypeScript has no ` +
          `name for it — \`${node.text}\` is a TypeScript operator, so the ` +
          `global is only reachable as a call, \`gd.${node.text}(...)\`. ` +
          `Wrap it: \`func(v): return ${node.text}(v)\`.`,
        severity: 'error',
        file: ctx.filePath,
        line: node.startPosition.row + 1,
        column: node.startPosition.column + 1,
      });
    }
    return node.text;
  }

  if (node.type === SyntaxType.Integer || node.type === SyntaxType.Float) {
    return emitNumber(node.text);
  }

  if (node.type === SyntaxType.String) return emitString(node.text);

  if (node.type === SyntaxType.True) return 'true';
  if (node.type === SyntaxType.False) return 'false';
  if (node.type === SyntaxType.Null) return 'null';

  if (node.type === SyntaxType.Call) {
    return emitCall(node, ctx);
  }

  if (node.type === SyntaxType.Attribute) {
    return emitAttribute(node, ctx);
  }

  if (
    node.type === SyntaxType.BinaryOperator ||
    node.type === SyntaxType.UnaryOperator ||
    node.type === SyntaxType.ConditionalExpression ||
    node.type === SyntaxType.AwaitExpression
  ) {
    return emitWithPrec(node, ctx).text;
  }

  if (node.type === SyntaxType.StringName) {
    return `StringName(${emitQuotedString(node.text, "'")})`;
  }

  if (node.type === SyntaxType.NodePath) {
    return `NodePath(${emitQuotedString(node.text, "'")})`;
  }

  // $Path, $"Path/To/Node", %Unique, %"Unique"/Child -> this.get_node("…")
  if (node.type === SyntaxType.GetNode) {
    return `this.get_node(${emitNodePathArgument(node.text)})`;
  }

  if (node.type === SyntaxType.Array) {
    const elements = emitCommaList(node.namedChildren, ctx);
    return `[${elements}]`;
  }

  if (node.type === SyntaxType.Dictionary) return emitDictionary(node, ctx);

  if (node.type === SyntaxType.ParenthesizedExpression) {
    const inner = firstSyntaxChild(node);
    return inner ? `(${emitExpr(inner, ctx)})` : '()';
  }

  if (node.type === SyntaxType.Subscript) {
    // obj[key]
    const obj = node.namedChildren[0];
    const argsNode = node.childForFieldName('arguments');
    const key = argsNode && firstSyntaxChild(argsNode);
    const head = obj ? emitOperand(obj, ctx, TS_PREC.primary) : '';
    return `${head}[${key ? emitExpr(key, ctx) : ''}]`;
  }

  if (node.type === SyntaxType.Lambda) {
    return emitLambda(node, ctx);
  }

  // Inline comment in expression context — emit as trailing comment
  if (node.type === SyntaxType.Comment) return emitBlockStyleComment(node, ctx);

  // Fallback: return raw text with an error
  report(node, ctx, 'error', `Unhandled GDScript expression: ${node.type}`);
  return `/* ERROR: Unhandled GDScript expression: ${node.type} */ ${node.text}`;
}

// ─── Call Expression ──────────────────────────────────────────

/**
 * The arguments of a call, or the elements of an array literal. A comment
 * among them is a SIBLING of the values in the tree; it gets the list one line
 * per element, and stands beside or above the one it is written at. In a list
 * with nothing else it is left to the tracker, which puts it above the
 * statement.
 */
export function emitCommaList(nodes: SyntaxNode[], ctx: GdToTsContext): string {
  const children = nodes.filter((n) => n.type !== SyntaxType.LineContinuation);
  const values = children.filter((n) => n.type !== SyntaxType.Comment);
  if (values.length === 0 || values.length === children.length) {
    return values.map((c) => emitExpr(c, ctx)).join(', ');
  }
  // One per line, so that each comment stays with its element.
  const lines: string[] = [];
  let previous: SyntaxNode | undefined;
  for (const child of children) {
    if (child.type !== SyntaxType.Comment) {
      lines.push(`      ${emitExpr(child, ctx)},`);
    } else {
      const comment = emitCommentLine(child, ctx);
      const trails =
        previous?.endPosition.row === child.startPosition.row &&
        previous.type !== SyntaxType.Comment;
      if (trails) lines[lines.length - 1] += ` ${comment}`;
      else lines.push(`      ${comment}`);
    }
    previous = child;
  }
  return `\n${lines.join('\n')}\n    `;
}

/** Methods the typings type by the node path they are given, as a string. */
const NODE_PATH_METHODS = new Set(['get_node', 'get_node_or_null', 'has_node']);

/**
 * A call's arguments. `get_node(^"A/B")` is written with a plain string, like
 * `$A/B`: they mean the same path, and only the string finds the scene's type.
 */
function emitArguments(
  method: string,
  argsNode: SyntaxNode,
  ctx: GdToTsContext,
): string {
  const [only, ...rest] = argsNode.namedChildren;
  if (
    only?.type === SyntaxType.NodePath &&
    rest.length === 0 &&
    NODE_PATH_METHODS.has(method)
  ) {
    return emitQuotedString(only.text, '"');
  }
  if (only?.type === SyntaxType.String && method === 'preload') {
    return resourcePath(emitString(only.text), ctx);
  }
  return emitCommaList(argsNode.namedChildren, ctx);
}

export function emitCall(node: SyntaxNode, ctx: GdToTsContext): string {
  // call node: first named child is callee, 'arguments' field has args
  const callee = node.namedChildren[0];
  const argsNode = node.childForFieldName('arguments');
  const args = argsNode ? emitArguments(callee?.text ?? '', argsNode, ctx) : '';

  if (!callee) return `(${args})`;

  // GDScript super() → TS super.methodName() (or super() in constructors)
  if (callee.type === SyntaxType.Identifier && callee.text === 'super') {
    if (ctx.currentMethodName && ctx.currentMethodName !== 'constructor') {
      return `super.${ctx.currentMethodName}(${args})`;
    }
    return `super(${args})`;
  }

  // Bare `new()` → self-class constructor `new ClassName()`. Every GDScript
  // class exposes a hidden static `new()`; calling it unqualified instantiates
  // the current class. `ctx.className` is the already-escaped TS class name and
  // is swapped to the inner class inside `withClassScope`, so this resolves to
  // the innermost enclosing class. Skipped when `new` is a local variable.
  if (
    callee.type === SyntaxType.Identifier &&
    callee.text === 'new' &&
    ctx.className &&
    !ctx.localVars.has('new')
  ) {
    return `new ${ctx.className}(${args})`;
  }

  // A bare call to a builtin type or a global function is that, whatever the
  // class or a local variable is named: Godot looks there first (`load(…)` in
  // an `Image` subclass is the global, not `Image.load`).
  if (callee.type === SyntaxType.Identifier && isGlobalCallable(callee, ctx)) {
    // One whose GDScript name TypeScript cannot spell (`typeof`) has no
    // declaration of its own — it lives in the `gd` namespace.
    const name = callee.text;
    const isSpellable = sanitizeFunctionName(name) === name;
    return `${isSpellable ? '' : 'gd.'}${name}(${args})`;
  }

  return `${emitOperand(callee, ctx, TS_PREC.primary)}(${args})`;
}

function isGlobalCallable(callee: SyntaxNode, ctx: GdToTsContext): boolean {
  return (
    ctx.registry.isGlobalFunction(callee.text) ||
    ctx.registry.isConstructor(callee.text)
  );
}

// ─── Attribute Expression ─────────────────────────────────────

export function emitAttribute(node: SyntaxNode, ctx: GdToTsContext): string {
  // attribute node children: [object, ".", name] or [object, ".", attribute_call]
  const children = syntaxChildren(node);
  if (children.length === 0) return node.text;

  const parts: string[] = [];
  let selfSeen = false;

  for (let i = 0; i < children.length; i++) {
    const child = children[i]!;

    // `self` at the start of an attribute chain becomes:
    //   - `ClassName` if the NEXT part is a static member
    //     (static var / const / enum / inner class / static func) —
    //     matches GDScript's convention of accessing statics via the
    //     class name, and avoids TS type-check surprises from
    //     accessing a static through `this`.
    //   - `this` otherwise (regular instance member).
    if (
      i === 0 &&
      child.type === SyntaxType.Identifier &&
      child.text === 'self'
    ) {
      const nextChild = children[i + 1];
      const nextName =
        nextChild && nextChild.type === SyntaxType.Identifier
          ? nextChild.text
          : nextChild && nextChild.type === SyntaxType.AttributeCall
            ? (nextChild.namedChildren.find(
                (c) => c.type === SyntaxType.Identifier,
              )?.text ?? '')
            : '';
      if (nextName && ctx.staticMembers.has(nextName)) {
        parts.push(ctx.className);
      } else {
        parts.push('this');
      }
      selfSeen = true;
      continue;
    }

    if (child.type === SyntaxType.AttributeCall) {
      // method call on attribute: obj.method(args)
      const methodName =
        child.namedChildren.find((c) => c.type === SyntaxType.Identifier)
          ?.text ?? '';
      const argsNode = child.childForFieldName('arguments');
      const args = argsNode ? emitArguments(methodName, argsNode, ctx) : '';
      // .new() -> new ClassName(). Resolve the receiver to the name that's
      // actually in scope in the emitted TS:
      //  - inner class / class enum → `ClassName.Inner` (lives in the paired
      //    `namespace`, not visible bare from the class body)
      //  - the self class → the emitted (possibly `_Foo`→`G_Foo` escaped) name
      //  - a class member holding a script (`const Helper = preload(...)`)
      //    → qualified like any other member reference, `ClassName.Helper`.
      //    This branch replaces `parts` wholesale, so the member
      //    qualification at the end of the function never sees it.
      //  - anything else (Godot / other user class) → verbatim
      if (methodName === 'new') {
        const rawClassName = parts.join('.');
        const className =
          selfClassNameIfMatches(rawClassName, ctx) ??
          qualifyMemberHead(parts, selfSeen, ctx).join('.');
        parts.length = 0;
        // `load("x.gd").new()`: a call in the class position needs parentheses,
        // or `new` takes the call's arguments for its own.
        const target = /^[\w$.]+$/.test(className)
          ? className
          : `(${className})`;
        parts.push(`new ${target}(${args})`);
      } else {
        // `split()` gives the characters, and the whole text in JavaScript, so
        // the other direction wants the empty separator written out.
        const isBareSplit =
          methodName === 'split' && args === '' && !selfSeen && i > 0;
        parts.push(`${methodName}(${isBareSplit ? "''" : args})`);
      }
    } else if (child.type === SyntaxType.AttributeSubscript) {
      const attrName =
        child.namedChildren.find((c) => c.type === SyntaxType.Identifier)
          ?.text ?? '';
      const argsNode = child.childForFieldName('arguments');
      const key = argsNode && firstSyntaxChild(argsNode);
      parts.push(`${attrName}[${key ? emitExpr(key, ctx) : ''}]`);
    } else if (child.type === SyntaxType.Identifier) {
      // The first chain element is the base expression — a bare local var /
      // param needs reserved-word escaping (e.g. `function.x` → `function_.x`).
      // Later elements are property names, which are NOT escaped (reserved
      // words are legal as TS property names).
      if (parts.length === 0 && ctx.localVars.has(child.text)) {
        parts.push(tsLocalName(ctx, child.text));
      } else {
        parts.push(child.text);
      }
    } else {
      parts.push(emitOperand(child, ctx, TS_PREC.primary));
    }
  }

  return qualifyMemberHead(parts, selfSeen, ctx).join('.');
}

/**
 * If the first part of an attribute chain is a known class member, not
 * shadowed by a local variable, and no `self` was used, spell it the way
 * {@link memberReference} says. Returns a new array; `parts` is left alone.
 */
function qualifyMemberHead(
  parts: readonly string[],
  selfSeen: boolean,
  ctx: GdToTsContext,
): string[] {
  const [head, ...rest] = parts;
  if (selfSeen || head === undefined || ctx.localVars.has(head)) {
    return [...parts];
  }
  return [memberReference(head, ctx) ?? head, ...rest];
}
