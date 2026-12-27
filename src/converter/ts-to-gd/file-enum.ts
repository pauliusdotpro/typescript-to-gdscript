/**
 * `enum X { A, B = 4 }` → `enum X { A, B = 4 }`, in the class or module it
 * belongs to.
 *
 * A value goes out as it is written where GDScript computes the same from it,
 * and as the number TypeScript comes to everywhere else: `1 << 31` is negative
 * there, `7 / 2` no whole number, and a constant of another file has another name.
 */
import * as ts from '../../typescript/index.ts';
import { emitInnerComments } from './inline-comments.ts';
import {
  emitDeclarationComments,
  emitTrailingComments,
} from './member-comments.ts';
import type { TransformerDelegate } from './transformer-types.ts';

/** The GDScript of a member's value, null for one that counts on. */
function memberValue(
  t: TransformerDelegate,
  member: ts.EnumMember,
  known: ReadonlyMap<string, bigint>,
): string | null {
  const init = member.initializer;
  if (!init) return null;
  const name = member.name.getText();
  const value = t.ctx.checker.getConstantValue(member);
  if (typeof value === 'string') {
    t.addDiagnostic(
      init,
      'error',
      `Enum member "${name}" has a string value. GDScript enums only support integer values — remove the initializer or use a numeric one.`,
    );
    // The name alone still gives GDScript that parses.
    return null;
  }
  // It is computed when the game runs, which Godot refuses.
  if (typeof value !== 'number') return init.getText();
  if (!Number.isSafeInteger(value)) {
    t.addDiagnostic(
      init,
      'error',
      `Enum member "${name}" is ${value}, and GDScript enums only hold whole ` +
        'numbers. Use a constant.',
    );
    return null;
  }
  const same = inGdScript(init, known);
  return same?.value === BigInt(value) ? same.text : String(value);
}

/** What GDScript computes from `node`, with its text; null when it may refuse. */
function inGdScript(
  node: ts.Expression,
  known: ReadonlyMap<string, bigint>,
): { value: bigint; text: string } | null {
  if (ts.isParenthesizedExpression(node)) {
    const inner = inGdScript(node.expression, known);
    return inner && { value: inner.value, text: `(${inner.text})` };
  }
  if (ts.isIdentifier(node)) {
    const value = known.get(node.text);
    return value === undefined ? null : { value, text: node.text };
  }
  if (ts.isNumericLiteral(node)) {
    const text = node.getText();
    const isWhole = /^(0|[1-9][\d_]*|0x[\da-f_]+|0b[01_]+)$/i.test(text);
    return isWhole ? { value: BigInt(text.replaceAll('_', '')), text } : null;
  }
  if (ts.isPrefixUnaryExpression(node)) {
    const operand = inGdScript(node.operand, known);
    if (!operand) return null;
    if (node.operator === ts.SyntaxKind.MinusToken) {
      return { value: -operand.value, text: `-${operand.text}` };
    }
    if (node.operator === ts.SyntaxKind.TildeToken) {
      return { value: ~operand.value, text: `~${operand.text}` };
    }
    return null;
  }
  if (!ts.isBinaryExpression(node)) return null;
  const left = inGdScript(node.left, known);
  const right = inGdScript(node.right, known);
  const operator = node.operatorToken.getText();
  const compute = OPERATORS[operator];
  if (!left || !right || !compute) return null;
  if (operator === '<<' && (right.value < 0n || right.value > 63n)) return null;
  return {
    value: BigInt.asIntN(64, compute(left.value, right.value)),
    text: `${left.text} ${operator} ${right.text}`,
  };
}

const OPERATORS: Readonly<Record<string, (a: bigint, b: bigint) => bigint>> = {
  '+': (a, b) => a + b,
  '-': (a, b) => a - b,
  '*': (a, b) => a * b,
  '|': (a, b) => a | b,
  '&': (a, b) => a & b,
  '^': (a, b) => a ^ b,
  '<<': (a, b) => a << b,
};

export function emitFileScopeEnum(
  node: ts.EnumDeclaration,
  t: TransformerDelegate,
  opts?: { leadingBlank?: boolean },
): void {
  const leadingBlank = opts?.leadingBlank ?? true;
  const pos = t.getLineAndCol(node);
  const name = node.name.text;

  const members: { text: string; node: ts.EnumMember }[] = [];
  const add = (text: string, member: ts.EnumMember) =>
    members.push({ text, node: member });
  const known = new Map<string, bigint>();
  for (const member of node.members) {
    const value = memberValue(t, member, known);
    add(member.name.getText() + (value === null ? '' : ` = ${value}`), member);
    const number = t.ctx.checker.getConstantValue(member);
    if (typeof number === 'number' && Number.isSafeInteger(number)) {
      known.set(member.name.getText(), BigInt(number));
    }
  }

  // Same blank-line policy as file-scope const — one blank before
  // each top-level emission keeps mixed source readable. Suppressed
  // inside a class body (`leadingBlank: false`).
  if (leadingBlank) t.emitter.writeEmptyLine();
  emitDeclarationComments(t, node);
  const closeBrace = node.getLastToken(t.ctx.sourceFile)!;
  if (hasComment(t, node.members.pos, closeBrace.getStart())) {
    // One value per line, so that each comment stays with its value.
    t.emitter.writeLine(`enum ${name} {`, pos.line, pos.col);
    t.emitter.indent();
    members.forEach((member, i) => {
      const at = t.getLineAndCol(member.node);
      emitDeclarationComments(t, member.node, {
        first: i === 0,
      });
      if (member.node.initializer) emitInnerComments(t, member.node);
      t.emitter.writeLine(`${member.text},`, at.line, at.col);
      emitTrailingComments(t, member.node);
      const next = node.members[i + 1]?.pos ?? node.members.end;
      if (next > member.node.end) {
        emitTrailingComments(t, member.node, { end: next });
      }
    });
    t.emitLeadingComments(closeBrace);
    t.emitter.dedent();
    t.emitter.writeLine('}', pos.line, pos.col);
  } else {
    const values = members.map((m) => m.text).join(', ');
    t.emitter.writeLine(`enum ${name} { ${values} }`, pos.line, pos.col);
  }
  emitTrailingComments(t, node);
}

/** True when there is a comment between two positions of the source. */
function hasComment(
  t: TransformerDelegate,
  start: number,
  end: number,
): boolean {
  const scanner = ts.createScanner(/* skipTrivia */ false);
  scanner.setText(t.ctx.sourceFile.text, start, end - start);
  for (
    let token = scanner.scan();
    token !== ts.SyntaxKind.EndOfFile;
    token = scanner.scan()
  ) {
    if (
      token === ts.SyntaxKind.SingleLineCommentTrivia ||
      token === ts.SyntaxKind.MultiLineCommentTrivia
    ) {
      return true;
    }
  }
  return false;
}
