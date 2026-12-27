import { SyntaxType, type SyntaxNode } from '../../parser/gdscript/types.ts';
import type { GdToTsContext } from './context.ts';
import { emitExpr } from './expressions.ts';
import {
  emitCommentLine,
  takeCommentLines,
  takeTrailingComment,
  withTrailingComment,
} from './comments.ts';
import { isTripleQuoted } from './literals.ts';
import { emitBlockComment, emitLocalVariable } from './members.ts';
import { emitOperand, TS_PREC } from './operators.ts';
import { operatorText, reassociate } from './precedence.ts';
import { report } from './report.ts';
import { escapeTsBindingName } from './identifiers.ts';
import { emitMatchStatement } from './match.ts';
import { firstSyntaxChild, syntaxChildren } from './syntax-children.ts';
import {
  baseTypeName,
  extractGdTypeName,
  inferExprType,
  LETTERS,
} from './type-inference.ts';
import { splitTypeArguments, tsTypeOf } from './type-names.ts';

// ─── Break Resolution ────────────────────────────────────────────

/**
 * True for a `break` whose nearest enclosing loop is reached through a
 * `match`. GDScript `match` is not breakable, so such a `break` exits
 * the loop around it — but the `switch` it converts into *is*
 * breakable, so the same word would exit the branch instead. TypeScript
 * has no way to name the outer loop (GDScript has no labels either, so
 * the dialect does not carry them), which leaves the construct
 * unconvertible rather than merely unsupported.
 */
function breaksThroughMatch(node: SyntaxNode): boolean {
  let parent = node.parent;
  while (parent) {
    // A `break` cannot cross a function boundary. The grammar also has
    // `ConstructorDefinition`, `GetBody` and `SetBody`, but none of
    // those can nest inside a `match` or a loop, so the walk can never
    // reach one before it stops.
    if (
      parent.type === SyntaxType.FunctionDefinition ||
      parent.type === SyntaxType.Lambda
    ) {
      return false;
    }
    if (
      parent.type === SyntaxType.WhileStatement ||
      parent.type === SyntaxType.ForStatement
    ) {
      return false;
    }
    if (parent.type === SyntaxType.MatchStatement) return true;
    parent = parent.parent;
  }
  return false;
}

// ─── Body / Statements ────────────────────────────────────────

export function emitBody(
  node: SyntaxNode,
  ctx: GdToTsContext,
  depth: number,
): string {
  const indent = '  '.repeat(depth);
  const lines: string[] = [];

  const children = node.namedChildren;
  for (const [i, child] of children.entries()) {
    if (child.type === SyntaxType.Comment) {
      if (ctx.comments.isPending(child)) {
        lines.push(`${indent}${emitCommentLine(child, ctx)}`);
      }
      continue;
    }
    const outerLines = ctx.linesBefore;
    ctx.linesBefore = [];
    const emitted = emitStatement(child, ctx, depth);
    const linesBefore = ctx.linesBefore.map((line) => `${indent}${line}`);
    ctx.linesBefore = outerLines;
    const text =
      emitted === null
        ? null
        : withTrailingComment(emitted, child, children[i + 1], ctx);
    // Comments somewhere in the statement go above it.
    lines.push(
      ...takeTrailingComment(child, children[i + 1], ctx, indent),
      ...takeCommentLines(child.startIndex, child.endIndex, ctx, indent),
    );
    lines.push(...linesBefore);
    if (text !== null) lines.push(text);
  }

  return lines.join('\n');
}

/** One statement, indented; null for one that needs no TypeScript. */
function emitStatement(
  child: SyntaxNode,
  ctx: GdToTsContext,
  depth: number,
): string | null {
  const indent = '  '.repeat(depth);
  switch (child.type) {
    case SyntaxType.ExpressionStatement: {
      const expr = firstSyntaxChild(child);
      if (!expr) return null;
      // Triple-quoted string as standalone expression → block comment
      if (expr.type === SyntaxType.String && isTripleQuoted(expr.text)) {
        return emitBlockComment(expr.text, indent);
      }
      return `${indent}${emitStatementExpression(expr, ctx)};`;
    }
    case SyntaxType.ReturnStatement: {
      const value = firstSyntaxChild(child);
      return value
        ? `${indent}return ${emitExpr(value, ctx)};`
        : `${indent}return;`;
    }
    case SyntaxType.VariableStatement:
      return emitLocalVariable(child, ctx, indent);
    // A GDScript `const` inside a function body is a local binding, not
    // a class member — the class-scope emitter only ever sees the
    // file/class-level ones. It carries the same name/type/value fields
    // as a `var`, so it goes through the same emitter under `const`.
    case SyntaxType.ConstStatement:
      return emitLocalVariable(child, ctx, indent, 'const');
    case SyntaxType.IfStatement:
      return emitIfStatement(child, ctx, depth);
    case SyntaxType.ForStatement:
      return emitForStatement(child, ctx, depth);
    case SyntaxType.WhileStatement:
      return emitWhileStatement(child, ctx, depth);
    case SyntaxType.MatchStatement:
      return emitMatchStatement(child, ctx, depth);
    case SyntaxType.PassStatement:
      return null;
    case SyntaxType.BreakStatement:
      if (breaksThroughMatch(child)) {
        report(
          child,
          ctx,
          'error',
          '`break` inside a `match` branch has no TypeScript ' +
            'equivalent. In GDScript it exits the loop around the ' +
            '`match`; in the `switch` this becomes, `break` would leave ' +
            'the branch instead. Restructure the loop (an early ' +
            '`return`, or a flag checked by its condition).',
        );
        return (
          `${indent}/* ERROR: \`break\` inside a \`match\` branch has no ` +
          `TypeScript equivalent */`
        );
      }
      return `${indent}break;`;
    case SyntaxType.ContinueStatement:
      return `${indent}continue;`;
    case SyntaxType.BreakpointStatement:
      return `${indent}debugger;`;
    // Annotations inside function bodies → // @gd.eval: magic comments
    case SyntaxType.Annotation:
      return `${indent}// @gd.eval: ${child.text}`;
    // Reported already, by `reportSyntaxErrors`.
    case 'ERROR' as SyntaxType:
      return `${indent}/* ERROR: Can't read this GDScript */ ${child.text.split('\n')[0]}`;
    default:
      report(
        child,
        ctx,
        'error',
        `Unhandled GDScript statement: ${child.type}`,
      );
      return `${indent}/* ERROR: Unhandled GDScript statement: ${child.type} */ ${child.text.split('\n')[0]}`;
  }
}

// ─── Control Flow ─────────────────────────────────────────────

/**
 * ` {…}` for the block of a compound statement or clause. A comment behind its
 * `:` becomes the block's first line. The locals declared in it end with it.
 */
function emitBlock(
  owner: SyntaxNode,
  ctx: GdToTsContext,
  depth: number,
  firstLine = '',
): string {
  const indent = '  '.repeat(depth);
  const body = owner.childForFieldName('body');
  if (!body) return `{\n\n${indent}}`;
  const inner = `${indent}  `;
  const lines = takeCommentLines(owner.startIndex, body.startIndex, ctx, inner);
  if (firstLine) lines.push(`${inner}${firstLine}`);
  const savedLocals = new Set(ctx.localVars);
  const savedTypes = new Map(ctx.localVarTypes);
  const text = emitBody(body, ctx, depth + 1);
  ctx.localVars = savedLocals;
  ctx.localVarTypes = savedTypes;
  if (text || lines.length === 0) lines.push(text);
  return `{\n${lines.join('\n')}\n${indent}}`;
}

function emitCondition(node: SyntaxNode, ctx: GdToTsContext): string {
  const condition = node.childForFieldName('condition');
  return condition ? emitExpr(condition, ctx) : 'true';
}

function emitIfStatement(
  node: SyntaxNode,
  ctx: GdToTsContext,
  depth: number,
): string {
  const indent = '  '.repeat(depth);
  let result = `${indent}if (${emitCondition(node, ctx)}) ${emitBlock(node, ctx, depth)}`;
  for (const alt of node.childrenForFieldName('alternative')) {
    if (alt.type === SyntaxType.ElifClause) {
      result += ` else if (${emitCondition(alt, ctx)}) ${emitBlock(alt, ctx, depth)}`;
    } else if (alt.type === SyntaxType.ElseClause) {
      result += ` else ${emitBlock(alt, ctx, depth)}`;
    }
  }
  return result;
}

function emitForStatement(
  node: SyntaxNode,
  ctx: GdToTsContext,
  depth: number,
): string {
  const indent = '  '.repeat(depth);
  const left = node.childForFieldName('left');
  const right = node.childForFieldName('right');

  // Escape the name if it collides with a TS reserved word (`function` → `function_`).
  const gdVarName = left?.text ?? 'item';
  const varName = escapeTsBindingName(gdVarName);

  // In `for x in a + b + c`, `+` is always array concatenation → gd.ops.add (recursive)
  function emitArrayConcat(raw: SyntaxNode): string {
    const node = reassociate(raw);
    if (node.type === SyntaxType.BinaryOperator && operatorText(node) === '+') {
      const lhs = node.childForFieldName('left');
      const rhs = node.childForFieldName('right');
      return `gd.ops.add(${lhs ? emitArrayConcat(lhs) : ''}, ${rhs ? emitExpr(rhs, ctx) : ''})`;
    }
    return emitExpr(node, ctx);
  }
  const iterable = right ? emitIterable(right, emitArrayConcat, ctx) : '[]';

  // Register the loop var as a local (under its GD name) for the body so its
  // references resolve as locals (consistent escaping, no stray `this.` prefix
  // if it shadows a member). Scoped to the loop body via save/restore.
  const savedLocals = new Set(ctx.localVars);
  const savedTypes = new Map(ctx.localVarTypes);
  ctx.localVars.add(gdVarName);
  ctx.localVarTypes.delete(gdVarName);

  const { type, converts } = loopVariableType(node, right, ctx);
  if (type) ctx.localVarTypes.set(gdVarName, type);
  // TypeScript has no place for the type of a loop variable. Where it converts
  // the elements, that has to happen still: the elements go through a variable
  // of that type.
  const element = converts ? `${varName}_value` : varName;
  const conversion = converts
    ? `let ${varName}: ${tsTypeOf(type!, ctx)} = ${element};`
    : '';
  const block = emitBlock(node, ctx, depth, conversion);
  ctx.localVars = savedLocals;
  ctx.localVarTypes = savedTypes;

  return `${indent}for (let ${element} of ${iterable}) ${block}`;
}

/**
 * What a loop iterates, where GDScript goes over things TypeScript doesn't:
 * the keys of a dictionary, the letters of a string and the numbers up to one. Where the type isn't
 * known here, the `iteration` post-pass asks the checker.
 */
function emitIterable(
  node: SyntaxNode,
  emit: (node: SyntaxNode) => string,
  ctx: GdToTsContext,
): string {
  const type = inferExprType(node, ctx);
  if (type === 'int') return `range(${emitExpr(node, ctx)})`;
  if (type && baseTypeName(type) === 'Dictionary') {
    return `${emitOperand(node, ctx, TS_PREC.primary)}.keys()`;
  }
  if (type === 'String' || type === 'StringName') {
    return `${emitOperand(node, ctx, TS_PREC.primary)}${LETTERS}`;
  }
  return emit(node);
}

/** The type of what a loop over `node` gives, null when not known. */
function elementType(node: SyntaxNode, ctx: GdToTsContext): string | null {
  if (node.type === SyntaxType.Call && /^range\s*\(/.test(node.text))
    return 'int';
  // `dictionary.keys()` / `.values()`
  const [owner, call, ...rest] = syntaxChildren(node);
  const listed =
    node.type === SyntaxType.Attribute &&
    rest.length === 0 &&
    owner &&
    /^(keys|values)\s*\(\s*\)$/.exec(call?.text ?? '')?.[1];
  const type = inferExprType(listed ? owner : node, ctx);
  if (!type) return null;
  if (type === 'int' || type === 'String') return listed ? null : type;
  const base = baseTypeName(type);
  const args = splitTypeArguments(type);
  if (base === 'Dictionary') return args[listed === 'values' ? 1 : 0] ?? null;
  return base === 'Array' && !listed ? (args[0] ?? null) : null;
}

/**
 * The declared type of `for x: T in …`, and whether it changes the elements:
 * a builtin type converts (`for i: float in [1, 2]` gives `1.0`), unless they
 * are known to be of that type already.
 */
function loopVariableType(
  node: SyntaxNode,
  iterable: SyntaxNode | null,
  ctx: GdToTsContext,
): { type: string | null; converts: boolean } {
  const typeNode = node.childForFieldName('type');
  const element = iterable ? elementType(iterable, ctx) : null;
  const type = typeNode && extractGdTypeName(typeNode);
  if (!type) return { type: element, converts: false };
  const converts =
    element !== type &&
    ctx.registry.isConstructor(baseTypeName(type)) &&
    // Containers are handed on as they are.
    !/^(Array|Dictionary)\b/.test(type);
  return { type, converts };
}

function emitWhileStatement(
  node: SyntaxNode,
  ctx: GdToTsContext,
  depth: number,
): string {
  const indent = '  '.repeat(depth);
  const outerLines = ctx.linesBefore;
  ctx.linesBefore = null;
  const condition = emitCondition(node, ctx);
  ctx.linesBefore = outerLines;
  return `${indent}while (${condition}) ${emitBlock(node, ctx, depth)}`;
}

// ─── Assignment ───────────────────────────────────────────────

/**
 * The value of an expression statement. An assignment is a GDScript
 * statement, not an expression, so `emitExpr` has no case for it; every
 * place that emits a statement's value (a body, a one-line lambda) goes
 * through here.
 */
export function emitStatementExpression(
  expr: SyntaxNode,
  ctx: GdToTsContext,
): string {
  if (expr.type === SyntaxType.Assignment) return emitAssignment(expr, ctx);
  if (expr.type === SyntaxType.AugmentedAssignment)
    return emitAugmentedAssignment(expr, ctx);
  return emitExpr(expr, ctx);
}

export function emitAssignment(node: SyntaxNode, ctx: GdToTsContext): string {
  const left = node.childForFieldName('left');
  const right = node.childForFieldName('right');
  const leftStr = left ? emitExpr(left, ctx) : '';
  const rightStr = right ? emitExpr(right, ctx) : '';
  return `${leftStr} = ${rightStr}`;
}

export function emitAugmentedAssignment(
  node: SyntaxNode,
  ctx: GdToTsContext,
): string {
  const left = node.childForFieldName('left');
  const right = node.childForFieldName('right');
  const opNode = node.childForFieldName('op');
  const op = opNode?.text ?? '+=';
  const leftStr = left ? emitExpr(left, ctx) : '';
  const rightStr = right ? emitExpr(right, ctx) : '';
  return `${leftStr} ${op} ${rightStr}`;
}
