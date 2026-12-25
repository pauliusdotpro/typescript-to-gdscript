import {
  SyntaxKind,
  canHaveDecorators,
  isDecorator,
  isJSDocSignature,
  isTypeReferenceNode,
  type Declaration,
  type Decorator,
  type EntityName,
  type Expression,
  type HeritageClauseElement,
  type ImportClause,
  type JSDocSignature,
  type Node,
  type PropertyDeclaration,
  type PropertySignatureDeclaration,
  type SignatureDeclaration,
  type TypeNode,
} from 'typescript/ast';
import type { Diagnostic, Signature, Symbol } from 'typescript/sync';

const declarations = new WeakMap<Symbol, readonly Declaration[]>();
const NONE: readonly Declaration[] = [];

/**
 * Where a symbol is declared. A symbol only has handles for that; the nodes
 * come with the files they are in, which this fetches when it has to. For the
 * file or the kind alone, `symbol.declarations` has them for free.
 */
export function getDeclarations(
  symbol: Symbol | undefined,
): readonly Declaration[] {
  if (!symbol) return NONE;
  let known = declarations.get(symbol);
  if (!known) {
    known = symbol.declarations.flatMap((handle) => handle.resolve() ?? []);
    declarations.set(symbol, known);
  }
  return known;
}

/** The declaration that gives a symbol its value. */
export function getValueDeclaration(
  symbol: Symbol | undefined,
): Declaration | undefined {
  return symbol?.valueDeclaration?.resolve();
}

export function getSignatureDeclaration(
  signature: Signature | undefined,
): SignatureDeclaration | undefined {
  return signature?.declaration?.resolve() as SignatureDeclaration | undefined;
}

export function getDecorators(node: Node): readonly Decorator[] | undefined {
  if (!canHaveDecorators(node)) return undefined;
  const decorators = node.modifiers?.filter(isDecorator);
  return decorators?.length ? decorators : undefined;
}

type Property = PropertyDeclaration | PropertySignatureDeclaration;

/** `x?: T` */
export function isOptionalProperty(node: Property): boolean {
  return node.postfixToken?.kind === SyntaxKind.QuestionToken;
}

/** `x!: T` */
export function isDefiniteProperty(node: Property): boolean {
  return node.postfixToken?.kind === SyntaxKind.ExclamationToken;
}

/** The message and those it is explained with, one after the other. */
export function diagnosticMessages(
  diagnostic: Pick<Diagnostic, 'text' | 'messageChain'>,
): string[] {
  return [
    diagnostic.text,
    ...(diagnostic.messageChain ?? []).flatMap(diagnosticMessages),
  ];
}

/** `import type { … } from` */
export function isTypeOnlyClause(clause: ImportClause | undefined): boolean {
  return clause?.phaseModifier === SyntaxKind.TypeKeyword;
}

/** What `extends` or `implements` names; in some places that is a type. */
export function getHeritageBase(
  element: HeritageClauseElement,
): Expression | EntityName {
  return isTypeReferenceNode(element) ? element.typeName : element.expression;
}

/** The return type a function was written with. */
export function getReturnTypeNode(
  fn: SignatureDeclaration | JSDocSignature,
): TypeNode | undefined {
  return isJSDocSignature(fn) ? undefined : fn.type;
}

const positions = new WeakMap<readonly Node[], Map<Node, number>>();

/**
 * `list.indexOf(node)` for a list of nodes. Such a list makes each element when
 * it is asked for it, so `indexOf` costs a walk along the list; asking for the
 * place of every element, or `at(-1)` in a loop, takes minutes for a level
 * with 100,000 tiles.
 */
export function indexInList(
  list: readonly Node[] | undefined,
  node: Node,
): number {
  if (!list) return -1;
  let known = positions.get(list);
  if (!known) {
    known = new Map();
    for (const element of list) known.set(element, known.size);
    positions.set(list, known);
  }
  return known.get(node) ?? -1;
}
