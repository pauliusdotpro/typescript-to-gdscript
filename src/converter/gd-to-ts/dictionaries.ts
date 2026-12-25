/**
 * GDScript dictionary literals → TypeScript. A plain `key: value` of an object
 * literal has a string key (`{0: "a"}` is `{"0": "a"}` in TypeScript), so it is
 * used for exactly those. Variables, numbers and constants go through
 * `gd.dict()`, which keeps their type. What `gd.dict()` takes no key of — an
 * expression put together on the spot — becomes a computed name (`[a + b]`),
 * which TS→GD reads as the expression it is.
 */
import { SyntaxType, type SyntaxNode } from '../../parser/gdscript/types.ts';
import type { GdToTsContext } from './context.ts';
import { emitCommentLine } from './comments.ts';
import { emitExpr } from './expressions.ts';
import { emitQuotedString } from './literals.ts';
import { reassociate } from './precedence.ts';
import { syntaxChildren } from './syntax-children.ts';

/**
 * A Lua-style pair (`{a = 1}`) NAMES its key: GDScript reads it as the
 * StringName `&"a"` (verified at runtime), never as the variable `a`,
 * so it goes out exactly as `{&"a": 1}` would.
 */
function isLuaPair(pair: SyntaxNode): boolean {
  return pair.children.some((c) => !c.isNamed && c.type === '=');
}

/** `name`: anything `gd.dict()` takes as a key but a plain string or a member. */
type KeyKind = 'string' | 'member' | 'name' | 'expression';

function keyKind(pair: SyntaxNode): KeyKind {
  const raw = pair.childForFieldName('left');
  if (!raw || isLuaPair(pair)) return 'expression';
  const key = reassociate(raw);
  switch (key.type) {
    case SyntaxType.String:
      return 'string';
    case SyntaxType.Identifier:
    case SyntaxType.Integer:
    case SyntaxType.Float:
      return 'name';
    case SyntaxType.Attribute:
      return syntaxChildren(key).every((c) => c.type === SyntaxType.Identifier)
        ? 'member'
        : 'expression';
    default:
      return 'expression';
  }
}

export function emitDictionary(node: SyntaxNode, ctx: GdToTsContext): string {
  const children = node.namedChildren.filter(
    (c) => c.type === SyntaxType.Pair || c.type === SyntaxType.Comment,
  );
  const kinds = new Map(
    children
      .filter((c) => c.type === SyntaxType.Pair)
      .map((pair) => [pair.id, keyKind(pair)]),
  );
  const used = new Set(kinds.values());
  const useGdDict = used.has('name') && !used.has('expression');

  const emitPair = (pair: SyntaxNode): string => {
    const key = pair.childForFieldName('left');
    const value = pair.childForFieldName('value');
    const valueText = value ? emitExpr(value, ctx) : '';
    const isString = kinds.get(pair.id) === 'string';
    const isPlain = isString && !useGdDict;
    let keyText = '';
    if (key && isLuaPair(pair)) keyText = `StringName('${key.text}')`;
    else if (key && isString) keyText = emitQuotedString(key.text, '"');
    else if (key) keyText = emitExpr(key, ctx);
    if (useGdDict) return `[${keyText}, ${valueText}]`;
    return isPlain ? `${keyText}: ${valueText}` : `[${keyText}]: ${valueText}`;
  };

  const isOneLine =
    children.length === kinds.size &&
    [...used].every((kind) => kind === 'string');
  if (isOneLine) return `{${children.map(emitPair).join(', ')}}`;

  const lines: string[] = [];
  let previous: SyntaxNode | undefined;
  for (const child of children) {
    if (child.type === SyntaxType.Pair) {
      lines.push(`      ${emitPair(child)},`);
    } else {
      const comment = emitCommentLine(child, ctx);
      const trails =
        previous?.endPosition.row === child.startPosition.row &&
        previous.type === SyntaxType.Pair;
      if (trails) lines[lines.length - 1] += ` ${comment}`;
      else lines.push(`      ${comment}`);
    }
    previous = child;
  }
  return useGdDict
    ? `gd.dict([\n${lines.join('\n')}\n    ])`
    : `{\n${lines.join('\n')}\n    }`;
}
