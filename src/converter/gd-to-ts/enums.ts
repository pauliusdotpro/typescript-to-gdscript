/**
 * GDScript enums → the paired `namespace`: a named one as a TypeScript
 * `enum`, an anonymous one as the constants its enumerators are.
 */
import { SyntaxType, type SyntaxNode } from '../../parser/gdscript/types.ts';
import type { GdToTsContext } from './context.ts';
import {
  mergeLeadingComments,
  takeCommentLines,
  takeTrailingComment,
} from './comments.ts';
import { emitExpr } from './expressions.ts';

interface Enumerator {
  name: string;
  /** The value as written, or null for one more than the enumerator before. */
  value: string | null;
  /** What `value` stands for: always spelled out, computed where possible. */
  explicit: string;
  comments: string[];
}

function readEnumerators(
  body: SyntaxNode,
  ctx: GdToTsContext,
  indent: string,
): Enumerator[] {
  const out: Enumerator[] = [];
  let leading: string[] = [];
  let previous: { name: string; literal: number | null } | null = null;
  // `A, ## doc`: the comma sits between, so the row decides, not the sibling.
  const children = body.namedChildren;
  for (const [i, child] of children.entries()) {
    if (child.type === SyntaxType.Comment) {
      leading.push(
        ...takeCommentLines(child.startIndex, child.endIndex, ctx, indent),
      );
      continue;
    }
    if (child.type !== SyntaxType.Enumerator) continue;
    const name = child.childForFieldName('left')?.text ?? '';
    const valueNode = child.childForFieldName('right');
    const value = valueNode ? emitExpr(valueNode, ctx) : null;
    let explicit: string;
    let literal: number | null = null;
    if (value !== null) {
      explicit = value;
      const isLiteral = /^-?\d+$/.test(value) && Number.isSafeInteger(+value);
      literal = isLiteral ? Number(value) : null;
    } else if (!previous) {
      literal = 0;
      explicit = '0';
    } else if (previous.literal !== null) {
      literal = previous.literal + 1;
      explicit = String(literal);
    } else {
      explicit = `${previous.name} + 1`;
    }
    out.push({
      name,
      value,
      explicit,
      comments: mergeLeadingComments(leading, [
        ...takeCommentLines(child.startIndex, child.endIndex, ctx, indent),
        ...takeTrailingComment(child, children[i + 1], ctx, indent),
      ]),
    });
    leading = [];
    previous = { name, literal };
  }
  return out;
}

/**
 * Lines for an enum inside the paired namespace, unindented. TypeScript counts
 * on from a member only when it knows that member's value, so one that follows
 * an expression is written out.
 */
export function emitEnumDeclaration(
  node: SyntaxNode,
  ctx: GdToTsContext,
): string[] {
  const name = node.childForFieldName('name')?.text;
  const body = node.childForFieldName('body');
  if (!body) return [];

  if (!name) {
    // GDScript puts an anonymous enum's enumerators into the class as
    // constants, usable wherever a constant is (match patterns, defaults).
    return readEnumerators(body, ctx, '').flatMap((e) => [
      ...e.comments,
      `export const ${e.name}: int = ${e.explicit};`,
    ]);
  }

  const members = readEnumerators(body, ctx, '  ').map((e) => {
    const isCounted = e.value === null && /^-?\d+$/.test(e.explicit);
    return {
      comments: e.comments,
      text: isCounted ? e.name : `${e.name} = ${e.explicit}`,
    };
  });
  if (members.every((m) => m.comments.length === 0)) {
    return [`export enum ${name} { ${members.map((m) => m.text).join(', ')} }`];
  }
  return [
    `export enum ${name} {`,
    ...members.flatMap((m) => [...m.comments, `  ${m.text},`]),
    '}',
  ];
}
