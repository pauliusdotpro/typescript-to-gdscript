import * as ts from '../../typescript/index.ts';
import { GD_OPERATOR_BY_HELPER } from '../common/gd-ops.ts';
import type { TransformerDelegate } from './transformer-types.ts';
import { emitOperand } from './gd-cast.ts';
import { opaque, type GdExpr } from './precedence.ts';
import { sanitizeFunctionName } from '../../typings/class-generator.ts';

/**
 * Handle a global whose GDScript name TypeScript cannot spell:
 * `gd.typeof(value)` -> `typeof(value)`.
 *
 * Keyed on the same predicate the typings generator uses to decide a
 * global gets no declaration of its own (`sanitizeFunctionName` changes
 * it), so the two cannot drift: every global `gd` has to carry is one
 * this rewrites back, under any Godot version. `typeof` is the only
 * one today. Returns null if this is not such a call.
 */
export function tryEmitGdUnspellableGlobal(
  t: TransformerDelegate,
  node: ts.CallExpression,
  obj: ts.Expression,
  method: string,
): string | null {
  if (!ts.isIdentifier(obj) || obj.text !== 'gd') return null;
  if (
    !t.ctx.registry?.isGlobalFunction(method) ||
    sanitizeFunctionName(method) === method
  ) {
    return null;
  }
  const args = node.arguments.map((a) => t.emitExpression(a)).join(', ');
  return `${method}(${args})`;
}

// ---- gd.dict() ----

/**
 * Handle `gd.dict([[key, value], ...])` -> `{key: value, ...}`.
 * Returns null if this is not a gd.dict call.
 */
export function tryEmitGdDict(
  t: TransformerDelegate,
  node: ts.CallExpression,
  obj: ts.Expression,
  method: string,
): string | null {
  if (!ts.isIdentifier(obj) || obj.text !== 'gd' || method !== 'dict')
    return null;
  return emitGdDict(t, node);
}

function emitGdDict(t: TransformerDelegate, node: ts.CallExpression): string {
  if (node.arguments.length !== 1) {
    t.addDiagnostic(
      node,
      'error',
      'gd.dict() requires exactly one argument (array of [key, value] pairs)',
    );
    return '{}';
  }

  const arg = node.arguments[0]!;
  if (!ts.isArrayLiteralExpression(arg)) {
    t.addDiagnostic(
      node,
      'error',
      'gd.dict() argument must be an array literal of [key, value] pairs',
    );
    return '{}';
  }

  const entries: string[] = [];
  for (const element of arg.elements) {
    if (
      !ts.isArrayLiteralExpression(element) ||
      element.elements.length !== 2
    ) {
      t.addDiagnostic(
        element,
        'error',
        'gd.dict() entries must be [key, value] tuples',
      );
      continue;
    }

    const keyNode = element.elements[0]!;
    const valueNode = element.elements[1]!;

    let key: string;
    if (
      ts.isStringLiteral(keyNode) ||
      ts.isNumericLiteral(keyNode) ||
      ts.isIdentifier(keyNode) ||
      ts.isPropertyAccessExpression(keyNode)
    ) {
      key = t.emitExpression(keyNode);
    } else {
      t.addDiagnostic(
        keyNode,
        'error',
        'gd.dict() keys must be identifiers, property accesses, or string/number literals, not expressions',
      );
      key = keyNode.getText();
    }

    const value = t.emitExpression(valueNode);
    entries.push(`${key}: ${value}`);
  }

  if (entries.length === 0) {
    return '{}';
  }

  return t.emitMultiLineDict(entries);
}

// ---- gd.ops.* ----

/**
 * Handle `gd.ops.add(a, b)` etc. -> `(a + b)`.
 * Returns null if this is not a gd.ops.* call.
 */
export function tryEmitGdOps(
  t: TransformerDelegate,
  node: ts.CallExpression,
  outerObj: ts.Expression,
  method: string,
): string | null {
  if (!ts.isPropertyAccessExpression(outerObj)) return null;
  const gdObj = outerObj.expression;
  const opsNs = outerObj.name.text;
  if (!ts.isIdentifier(gdObj) || gdObj.text !== 'gd' || opsNs !== 'ops')
    return null;
  return emitOpsHelper(t, method, node.arguments);
}

function emitOpsHelper(
  t: TransformerDelegate,
  method: string,
  args: ts.NodeArray<ts.Expression>,
): string {
  const operands = args.map((a) => emitOperand(t, a));

  const operator = GD_OPERATOR_BY_HELPER.get(method);
  if (operator) {
    const unary = operator.startsWith('unary');
    // Group unary results too, so a receiver such as (-v).length() stays intact.
    if (unary && operands.length === 1) {
      return `(${operator.slice('unary'.length)}${operands[0]})`;
    }
    if (!unary && operands.length === 2) {
      return `(${operands[0]} ${operator} ${operands[1]})`;
    }
  }
  return `${operands.join(', ')}`;
}

// ---- gd.eval() ----

export function isGdEvalCall(node: ts.Expression): boolean {
  if (!ts.isCallExpression(node)) return false;
  if (!ts.isPropertyAccessExpression(node.expression)) return false;
  const obj = node.expression.expression;
  return (
    ts.isIdentifier(obj) &&
    obj.text === 'gd' &&
    node.expression.name.text === 'eval'
  );
}

/**
 * Process a gd.eval() call and return the GDScript lines (with relative indentation).
 * Each line is prefixed with tabs for its depth relative to the first non-empty line.
 * Returns null if the content cannot be extracted or is empty.
 */
export function processGdEval(
  t: TransformerDelegate,
  node: ts.CallExpression,
): string[] | null {
  if (node.arguments.length < 1) return null;
  const arg = node.arguments[0]!;

  // Extract the string content
  let content: string;
  if (ts.isStringLiteral(arg)) {
    content = arg.text;
  } else if (ts.isNoSubstitutionTemplateLiteral(arg)) {
    content = arg.text;
  } else if (ts.isTemplateExpression(arg)) {
    t.addDiagnostic(
      node,
      'error',
      'gd.eval with template expressions is not supported',
    );
    return null;
  } else {
    t.addDiagnostic(node, 'error', 'gd.eval argument must be a string literal');
    return null;
  }

  // Strip leading newline if present
  const body = content.startsWith('\n') ? content.slice(1) : content;
  const rawLines = body.split('\n');

  // Strip trailing empty lines
  while (rawLines.length > 0 && rawLines[rawLines.length - 1]!.trim() === '') {
    rawLines.pop();
  }
  const nonEmpty = rawLines.filter((l) => l.trim() !== '');
  if (nonEmpty.length === 0) return null;

  // Single non-empty line: return trimmed
  if (nonEmpty.length === 1) {
    return [nonEmpty[0]!.trim()];
  }

  // Detect indentation style: tabs vs spaces
  const hasTabs = nonEmpty.some((l) => l.startsWith('\t'));
  const hasSpaces = nonEmpty.some((l) => /^ /.test(l));

  if (hasTabs && hasSpaces) {
    t.addDiagnostic(
      node,
      'error',
      'gd.eval: mixed tabs and spaces indentation is not supported',
    );
    return null;
  }

  const out: string[] = [];
  if (hasTabs) {
    // Tab indentation: strip common tab prefix, emit as-is
    const minTabs = nonEmpty.reduce((min, l) => {
      const leading = l.match(/^(\t*)/)?.[1]?.length ?? 0;
      return Math.min(min, leading);
    }, Infinity);
    for (const line of rawLines) {
      if (line.trim() === '') continue;
      out.push(line.slice(minTabs));
    }
  } else {
    // Space indentation: convert indent levels to tabs
    const spaceToDepth = new Map<number, number>();
    let prevSpaces = nonEmpty[0]!.match(/^( *)/)?.[1]?.length ?? 0;
    let depth = 0;
    spaceToDepth.set(prevSpaces, 0);

    for (const line of rawLines) {
      if (line.trim() === '') continue;
      const spaces = line.match(/^( *)/)?.[1]?.length ?? 0;
      const lineContent = line.trimStart();

      if (spaces > prevSpaces) {
        depth++;
      } else if (spaces < prevSpaces) {
        const mapped = spaceToDepth.get(spaces);
        if (mapped !== undefined) {
          depth = mapped;
        } else {
          depth = Math.max(0, depth - 1);
        }
      }

      spaceToDepth.set(spaces, depth);
      prevSpaces = spaces;
      out.push('\t'.repeat(depth) + lineContent);
    }
  }
  return out;
}

/**
 * `gd.eval('code')` used as a value: one line of GDScript, in the place of the
 * call. Its operators are unknown, so it is grouped next to any other.
 */
export function tryEmitGdEvalValue(
  t: TransformerDelegate,
  node: ts.CallExpression,
): GdExpr | string | null {
  if (!isGdEvalCall(node)) return null;
  const lines = processGdEval(t, node);
  if (lines?.length === 1) return opaque(lines[0]!);
  const [arg] = node.arguments;
  // Anything but a plain string is reported by `processGdEval`.
  if (lines || !arg || (ts.isStringLiteralLikeNode(arg) && !arg.text.trim())) {
    t.addDiagnostic(
      node,
      'error',
      'gd.eval in the middle of an expression takes one line of GDScript. ' +
        'Put several lines in a statement or a variable initializer.',
    );
  }
  return 'null';
}

/**
 * Emit gd.eval('gdscript code') as a standalone statement (raw GDScript lines).
 */
export function emitGdEval(
  t: TransformerDelegate,
  node: ts.CallExpression,
  pos: { line: number; col: number },
): void {
  const lines = processGdEval(t, node);
  if (!lines) return;
  for (const line of lines) {
    t.emitter.writeLine(line, pos.line, pos.col);
  }
}
