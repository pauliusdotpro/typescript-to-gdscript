/**
 * Operator precedence for GD→TS, as Godot parses it.
 *
 * tree-sitter-gdscript's precedence table is not GDScript's: it reads
 * `pos - box.rect.position` as `(pos - box.rect).position`, `flags & 1 == 1`
 * as `flags & (1 == 1)`, `7.9 * 2 as int` as `7.9 * (2 as int)` and
 * `not a == b` as `(not a) == b`. What it does get right is the order of the
 * operands and operators, so {@link reassociate} flattens an expression back
 * into that sequence and parses it again with the rules of Godot's own
 * Pratt parser (`GDScriptParser::parse_precedence` and its rule table).
 *
 * The result is made of {@link VirtualNode}s, which answer the same questions
 * a tree-sitter node does, so every emitter reads it like any other tree.
 */
import { SyntaxType, type SyntaxNode } from '../../parser/gdscript/types.ts';
import { syntaxChildren } from './syntax-children.ts';

/** `GDScriptParser::Precedence`, lowest first. */
const PREC = {
  none: 0,
  cast: 1,
  ternary: 2,
  or: 3,
  and: 4,
  not: 5,
  contentTest: 6,
  comparison: 7,
  bitOr: 8,
  bitXor: 9,
  bitAnd: 10,
  shift: 11,
  additive: 12,
  factor: 13,
  sign: 14,
  bitNot: 15,
  power: 16,
  typeTest: 17,
  await: 18,
  postfix: 19,
} as const;

/** Binary operators, all left-associative in GDScript (`**` included). */
const BINARY_PREC: Readonly<Record<string, number>> = {
  as: PREC.cast,
  or: PREC.or,
  '||': PREC.or,
  and: PREC.and,
  '&&': PREC.and,
  in: PREC.contentTest,
  'not in': PREC.contentTest,
  '==': PREC.comparison,
  '!=': PREC.comparison,
  '<': PREC.comparison,
  '>': PREC.comparison,
  '<=': PREC.comparison,
  '>=': PREC.comparison,
  '|': PREC.bitOr,
  '^': PREC.bitXor,
  '&': PREC.bitAnd,
  '<<': PREC.shift,
  '>>': PREC.shift,
  '+': PREC.additive,
  '-': PREC.additive,
  '*': PREC.factor,
  '/': PREC.factor,
  '%': PREC.factor,
  '**': PREC.power,
  is: PREC.typeTest,
  'is not': PREC.typeTest,
};

const UNARY_PREC: Readonly<Record<string, number>> = {
  not: PREC.not,
  '!': PREC.not,
  '-': PREC.sign,
  '+': PREC.sign,
  '~': PREC.bitNot,
};

type Token =
  | { kind: 'atom'; node: SyntaxNode }
  | { kind: 'unary'; op: string; nodes: SyntaxNode[] }
  | { kind: 'binary'; op: string; nodes: SyntaxNode[] }
  | { kind: 'if' | 'else' | 'await'; nodes: SyntaxNode[] }
  /** `.name`, `.name(…)`, `.name[…]`, with its dot. */
  | { kind: 'member'; nodes: SyntaxNode[] }
  /** `(…)` or `[…]` applied to what precedes it. */
  | { kind: 'suffix'; type: SyntaxType; node: SyntaxNode };

const OPERATOR_NODES: ReadonlySet<string> = new Set([
  SyntaxType.BinaryOperator,
  SyntaxType.UnaryOperator,
  SyntaxType.ConditionalExpression,
  SyntaxType.AwaitExpression,
]);
const POSTFIX_NODES: ReadonlySet<string> = new Set([
  SyntaxType.Attribute,
  SyntaxType.Subscript,
  SyntaxType.Call,
]);

/** The named and anonymous children that are syntax, extras left out. */
function tokens(node: SyntaxNode): SyntaxNode[] {
  return node.children.filter((c) => !c.isExtra);
}

/** True for an operator, also one under the head of a member / call chain. */
function holdsOperator(node: SyntaxNode): boolean {
  let head: SyntaxNode | undefined = node;
  while (head && POSTFIX_NODES.has(head.type)) head = syntaxChildren(head)[0];
  return !!head && OPERATOR_NODES.has(head.type);
}

function flatten(node: SyntaxNode, out: Token[]): void {
  const parts = tokens(node);
  switch (node.type as string) {
    case SyntaxType.BinaryOperator: {
      const ops = parts.slice(1, -1);
      flatten(parts[0]!, out);
      const op = ops.map((o) => o.type).join(' ');
      out.push({ kind: 'binary', op, nodes: ops });
      const right = parts[parts.length - 1]!;
      // The right side of a type operator is a type: one piece, unless the
      // grammar put a cast in there (`a is int as bool`).
      if (isTypeOperator(op) && !holdsOperator(right)) {
        out.push({ kind: 'atom', node: right });
      } else flatten(right, out);
      return;
    }
    case SyntaxType.UnaryOperator:
      out.push({ kind: 'unary', op: parts[0]!.type, nodes: [parts[0]!] });
      flatten(parts[1]!, out);
      return;
    case SyntaxType.ConditionalExpression:
      flatten(parts[0]!, out);
      out.push({ kind: 'if', nodes: [parts[1]!] });
      flatten(parts[2]!, out);
      out.push({ kind: 'else', nodes: [parts[3]!] });
      flatten(parts[4]!, out);
      return;
    case SyntaxType.AwaitExpression:
      out.push({ kind: 'await', nodes: [parts[0]!] });
      flatten(parts[1]!, out);
      return;
    case SyntaxType.Attribute:
      flatten(parts[0]!, out);
      for (let i = 1; i + 1 < parts.length; i += 2) {
        out.push({ kind: 'member', nodes: [parts[i]!, parts[i + 1]!] });
      }
      return;
    case SyntaxType.Subscript:
    case SyntaxType.Call:
      flatten(parts[0]!, out);
      out.push({
        kind: 'suffix',
        type: node.type as SyntaxType,
        node: parts[1]!,
      });
      return;
    default:
      out.push({ kind: 'atom', node });
  }
}

function isTypeOperator(op: string): boolean {
  return op === 'as' || op === 'is' || op === 'is not';
}

/**
 * Undo what the grammar splits although Godot's tokenizer or parser reads one
 * piece: a node path that goes on after a quoted part (`%"A"/B`), and a sign
 * written directly on a number, which belongs to the literal wherever an
 * operand is expected (`-2 ** 2` is `4`).
 */
function mergeAtoms(list: Token[], root: Root): Token[] {
  const out: Token[] = [];
  for (let i = 0; i < list.length; i++) {
    const token = list[i]!;
    const prev = out[out.length - 1];
    const next = list[i + 1];
    if (
      token.kind === 'binary' &&
      token.op === '/' &&
      prev?.kind === 'atom' &&
      prev.node.type === SyntaxType.GetNode &&
      next?.kind === 'atom' &&
      isPathPart(next.node)
    ) {
      const parts = [prev.node, ...token.nodes, next.node];
      out[out.length - 1] = {
        kind: 'atom',
        node: virtual(SyntaxType.GetNode, parts, {}, root),
      };
      i++;
      continue;
    }
    if (
      token.kind === 'unary' &&
      (token.op === '-' || token.op === '+') &&
      next?.kind === 'atom' &&
      (next.node.type === SyntaxType.Integer ||
        next.node.type === SyntaxType.Float) &&
      token.nodes[0]!.endIndex === next.node.startIndex
    ) {
      const parts = [token.nodes[0]!, next.node];
      out.push({
        kind: 'atom',
        node: virtual(SyntaxType.UnaryOperator, parts, {}, root),
      });
      i++;
      continue;
    }
    out.push(token);
  }
  return out;
}

function isPathPart(node: SyntaxNode): boolean {
  return (
    node.type === SyntaxType.Identifier ||
    node.type === SyntaxType.String ||
    (node.type === SyntaxType.GetNode && node.text.startsWith('%'))
  );
}

interface Root {
  node: SyntaxNode;
  text: string;
}

/**
 * A node of a re-associated expression. Implements the part of tree-sitter's
 * node interface the emitters use; positions and text come from the source.
 */
class VirtualNode {
  readonly isNamed = true;
  readonly isExtra = false;
  /** `parent` of the outermost node is the original one's. */
  parent: SyntaxNode | null = null;
  id: number;
  readonly startIndex: number;
  readonly endIndex: number;
  readonly type: SyntaxType;
  readonly children: SyntaxNode[];
  private readonly fields: Readonly<Record<string, SyntaxNode>>;
  private readonly root: Root;

  constructor(
    type: SyntaxType,
    children: SyntaxNode[],
    fields: Readonly<Record<string, SyntaxNode>>,
    root: Root,
  ) {
    this.type = type;
    this.children = children;
    this.fields = fields;
    this.root = root;
    this.startIndex = children[0]!.startIndex;
    this.endIndex = children[children.length - 1]!.endIndex;
    // Negative, so it can't be mistaken for a real node's.
    this.id = -1 - this.startIndex;
    for (const child of children) {
      if (child instanceof VirtualNode) child.parent = asNode(this);
    }
  }

  get namedChildren(): SyntaxNode[] {
    return this.children.filter((c) => c.isNamed);
  }
  get text(): string {
    const base = this.root.node.startIndex;
    return this.root.text.slice(this.startIndex - base, this.endIndex - base);
  }
  get startPosition(): SyntaxNode['startPosition'] {
    return this.children[0]!.startPosition;
  }
  get endPosition(): SyntaxNode['endPosition'] {
    return this.children[this.children.length - 1]!.endPosition;
  }
  childForFieldName(name: string): SyntaxNode | null {
    return this.fields[name] ?? null;
  }
}

function asNode(node: VirtualNode): SyntaxNode {
  return node as unknown as SyntaxNode;
}

function virtual(
  type: SyntaxType,
  children: SyntaxNode[],
  fields: Record<string, SyntaxNode>,
  root: Root,
): SyntaxNode {
  return asNode(new VirtualNode(type, children, fields, root));
}

class PrattParser {
  private pos = 0;
  private readonly tokens: Token[];
  private readonly root: Root;

  constructor(tokens: Token[], root: Root) {
    this.tokens = tokens;
    this.root = root;
  }

  parse(minPrec: number): SyntaxNode {
    let left = this.parsePrefix();
    for (;;) {
      const token = this.tokens[this.pos];
      if (!token) return left;
      if (token.kind === 'member') {
        left = this.parseMembers(left);
      } else if (token.kind === 'suffix') {
        this.pos++;
        const fields = { arguments: token.node };
        left = virtual(token.type, [left, token.node], fields, this.root);
      } else if (token.kind === 'if') {
        if (minPrec > PREC.ternary) return left;
        left = this.parseTernary(left, token.nodes);
      } else if (token.kind === 'binary') {
        const prec = BINARY_PREC[token.op];
        if (prec === undefined || minPrec > prec) return left;
        this.pos++;
        const right = isTypeOperator(token.op)
          ? this.parseType()
          : this.parse(prec + 1);
        left = virtual(
          SyntaxType.BinaryOperator,
          [left, ...token.nodes, right],
          { left, op: token.nodes[0]!, right },
          this.root,
        );
      } else {
        return left;
      }
    }
  }

  private parsePrefix(): SyntaxNode {
    const token = this.tokens[this.pos++];
    if (token?.kind === 'atom') return token.node;
    if (token?.kind === 'unary') {
      const operand = this.parse(UNARY_PREC[token.op] ?? PREC.sign);
      const parts = [...token.nodes, operand];
      return virtual(SyntaxType.UnaryOperator, parts, {}, this.root);
    }
    if (token?.kind === 'await') {
      const parts = [...token.nodes, this.parse(PREC.await)];
      return virtual(SyntaxType.AwaitExpression, parts, {}, this.root);
    }
    throw new Error('Operand expected in a GDScript expression');
  }

  private parseTernary(left: SyntaxNode, ifNodes: SyntaxNode[]): SyntaxNode {
    this.pos++;
    const condition = this.parse(PREC.ternary);
    const elseToken = this.tokens[this.pos++];
    if (elseToken?.kind !== 'else') {
      throw new Error('`else` expected in a GDScript ternary');
    }
    const right = this.parse(PREC.ternary);
    return virtual(
      SyntaxType.ConditionalExpression,
      [left, ...ifNodes, condition, ...elseToken.nodes, right],
      { left, condition, right },
      this.root,
    );
  }

  /** A type takes the `.Name` parts the grammar split off it. */
  private parseType(): SyntaxNode {
    const token = this.tokens[this.pos++];
    if (token?.kind !== 'atom') throw new Error('GDScript type expected');
    return this.tokens[this.pos]?.kind === 'member'
      ? this.parseMembers(token.node)
      : token.node;
  }

  /** Consecutive `.name` parts make one flat attribute node. */
  private parseMembers(head: SyntaxNode): SyntaxNode {
    const children = head.type === SyntaxType.Attribute ? tokens(head) : [head];
    for (;;) {
      const token = this.tokens[this.pos];
      if (token?.kind !== 'member') break;
      children.push(...token.nodes);
      this.pos++;
    }
    return virtual(SyntaxType.Attribute, children, {}, this.root);
  }
}

/**
 * `node` as Godot parses it: the same node when it holds no operator (or is
 * the product of an earlier call), a re-associated tree otherwise. Operands in
 * brackets of their own — `(…)`, call arguments, collection literals — are
 * left as they are; they come through here when they are emitted.
 */
export function reassociate(node: SyntaxNode): SyntaxNode {
  if ((node as unknown) instanceof VirtualNode) return node;
  if (!holdsOperator(node)) return node;
  // A broken expression is reported by the caller; nothing to re-associate.
  if (node.hasError) return node;
  const root: Root = { node, text: node.text };
  const flat: Token[] = [];
  flatten(node, flat);
  const result = new PrattParser(mergeAtoms(flat, root), root).parse(PREC.none);
  if ((result as unknown) instanceof VirtualNode) {
    const top = result as unknown as VirtualNode;
    top.parent = node.parent;
    top.id = node.id;
  }
  return result;
}

/** The operator of a binary or unary node, `not in` / `is not` in full. */
export function operatorText(node: SyntaxNode): string {
  return node.children
    .filter((c) => !c.isNamed && !c.isExtra)
    .map((c) => c.type)
    .join(' ');
}
