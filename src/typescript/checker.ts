import {
  SyntaxKind,
  isCallExpression,
  isClassLikeDeclaration,
  isExpression,
  isExpressionWithTypeArguments,
  isIdentifier,
  isPropertyAccessExpression,
  isTypeNode,
  isTypeReferenceNode,
  type EnumMember,
  type Expression,
  type Node,
  type SourceFile,
  type TypeNode,
} from 'typescript/ast';
import {
  TypeFlags,
  all,
  type Checker,
  type IndexInfo,
  type IndexKind,
  type InterfaceType,
  type Program,
  type Signature,
  type Symbol,
  type SymbolFlags,
  type Type,
  type TypeFormatFlags,
  type TypeReference,
} from 'typescript/sync';
import { getTypeScript } from './api.ts';
import { TypeScriptStopped } from './process.ts';

/** Remembers `ask(key)`, also when the answer is `undefined`. */
function memo<K extends object, V>(
  ask: (key: K) => V,
  known = new Map<K, V>(),
): (key: K) => V {
  return (key) => {
    const value = known.get(key);
    if (value !== undefined || known.has(key)) return value as V;
    const answer = ask(key);
    known.set(key, answer);
    return answer;
  };
}

/** The same for questions about a pair. */
function memo2<K extends object, L, V>(
  ask: (key: K, other: L) => V,
): (key: K, other: L) => V {
  const known = new Map<K, Map<L, V>>();
  return (key, other) => {
    let answers = known.get(key);
    if (!answers) known.set(key, (answers = new Map()));
    const value = answers.get(other);
    if (value !== undefined || answers.has(other)) return value as V;
    const answer = ask(key, other);
    answers.set(other, answer);
    return answer;
  };
}

function remember<K, V>(
  known: Map<K, V>,
  keys: readonly K[],
  answers: readonly V[],
): void {
  keys.forEach((key, i) => known.set(key, answers[i]!));
}

/** The expressions whose place matters often enough to ask for all of them. */
const PLACED: ReadonlySet<SyntaxKind> = new Set([
  SyntaxKind.ArrowFunction,
  SyntaxKind.CallExpression,
  SyntaxKind.ElementAccessExpression,
  SyntaxKind.Identifier,
  SyntaxKind.ObjectLiteralExpression,
  SyntaxKind.PropertyAccessExpression,
]);

/** `x` in `a.x`, `let x`, `{ x: 1 }`: no expression of its own. */
function isName(node: Node): boolean {
  return (node.parent as { name?: Node }).name === node;
}

/**
 * The type checker of one program, with its answers remembered: a question to
 * TypeScript is a round trip to its process, and the converter asks the same
 * ones many times over. A program never changes, so neither do the answers.
 */
export class TypeChecker {
  readonly getTypeAtLocation: (node: Node) => Type;
  readonly getSymbolAtLocation: (node: Node) => Symbol | undefined;
  readonly getTypeFromTypeNode: (node: TypeNode) => Type;
  readonly getContextualType: (node: Node) => Type | undefined;
  readonly getResolvedSignature: (node: Node) => Signature;
  readonly getSignatureFromDeclaration: (node: Node) => Signature;
  readonly getShorthandAssignmentValueSymbol: (
    node: Node,
  ) => Symbol | undefined;

  readonly getConstantValue: (node: EnumMember) => string | number | undefined;

  readonly getNonNullableType: (type: Type) => Type;
  readonly getBaseTypeOfLiteralType: (type: Type) => Type;
  readonly getAwaitedType: (type: Type) => Type | undefined;
  readonly getTypeArguments: (type: TypeReference) => readonly Type[];
  readonly getPropertiesOfType: (type: Type) => readonly Symbol[];
  readonly getIndexInfosOfType: (type: Type) => readonly IndexInfo[];
  readonly isArrayType: (type: Type) => boolean;
  readonly getPropertyOfType: (type: Type, name: string) => Symbol | undefined;
  readonly getIndexInfoOfType: (
    type: Type,
    kind: IndexKind,
  ) => IndexInfo | undefined;
  readonly isTypeAssignableTo: (source: Type, target: Type) => boolean;

  readonly getTypeOfSymbol: (symbol: Symbol) => Type;
  readonly getTypeOfSymbolAtLocation: (symbol: Symbol, node: Node) => Type;
  readonly getAliasedSymbol: (symbol: Symbol) => Symbol;
  readonly getExportsOfModule: (symbol: Symbol) => readonly Symbol[];

  private readonly checker: Checker;
  // The answers `prefetch` gets ahead of the questions.
  private readonly types = new Map<Node, Type>();
  private readonly symbols = new Map<Node, Symbol | undefined>();
  private readonly contextualTypes = new Map<Node, Type | undefined>();
  private readonly signatures = new Map<Node, Signature>();
  private readonly writtenTypes = new Map<TypeNode, Type>();

  constructor(checker: Checker) {
    this.checker = checker;
    this.getTypeAtLocation = memo(
      (node) => checker.getTypeAtLocation(node),
      this.types,
    );
    this.getSymbolAtLocation = memo(
      (node) => checker.getSymbolAtLocation(node),
      this.symbols,
    );
    this.getTypeFromTypeNode = memo(
      (node) => checker.getTypeFromTypeNode(node),
      this.writtenTypes,
    );
    this.getContextualType = memo(
      (node) => checker.getContextualType(node as Expression),
      this.contextualTypes,
    );
    this.getResolvedSignature = memo(
      (node) => checker.getResolvedSignature(node),
      this.signatures,
    );
    this.getSignatureFromDeclaration = memo((node) =>
      checker.getSignatureFromDeclaration(node),
    );
    this.getShorthandAssignmentValueSymbol = memo((node) =>
      checker.getShorthandAssignmentValueSymbol(node),
    );
    const nonNullable = memo((type: Type) => checker.getNonNullableType(type));
    this.getConstantValue = memo((node) => checker.getConstantValue(node));
    this.getNonNullableType = (type) =>
      type.flags & TypeFlags.DefinitelyNonNullable ? type : nonNullable(type);
    this.getBaseTypeOfLiteralType = memo((type) =>
      checker.getBaseTypeOfLiteralType(type),
    );
    this.getAwaitedType = memo((type) => checker.getAwaitedType(type));
    this.getTypeArguments = memo((type) => checker.getTypeArguments(type));
    const isArray = memo((type: TypeReference) => checker.isArrayType(type));
    this.isArrayType = (type) => type.isTypeReference() && isArray(type);
    // These two are remembered by the type itself.
    this.getPropertiesOfType = (type) => type.getProperties();
    this.getIndexInfosOfType = (type) => type.getIndexInfos();
    this.getPropertyOfType = memo2((type, name) =>
      checker.getPropertyOfType(type, name),
    );
    this.getIndexInfoOfType = memo2((type, kind) =>
      checker.getIndexInfoOfType(type, kind),
    );
    this.isTypeAssignableTo = memo2((source, target) =>
      checker.isTypeAssignableTo(source, target),
    );
    this.getTypeOfSymbol = memo((symbol) => checker.getTypeOfSymbol(symbol));
    this.getTypeOfSymbolAtLocation = memo2((symbol, node) =>
      checker.getTypeOfSymbolAtLocation(symbol, node),
    );
    this.getAliasedSymbol = memo((symbol) => checker.getAliasedSymbol(symbol));
    this.getExportsOfModule = memo((symbol) =>
      checker.getExportsOfModule(symbol),
    );
  }

  /**
   * Ask in one go for what the conversion of `file` is going to need, which
   * takes a fraction of the time of thousands of round trips. It doesn't have
   * to be exact: a question that is missing here is asked when it comes up.
   */
  prefetch(file: SourceFile): void {
    const typed: Node[] = [];
    const named: Node[] = [];
    const placed: Expression[] = [];
    const calls: Node[] = [];
    const written: TypeNode[] = [];
    const visit = (node: Node): void => {
      if (isTypeNode(node)) written.push(node);
      if (isTypeReferenceNode(node)) {
        named.push(node.typeName);
      } else if (isExpressionWithTypeArguments(node)) {
        named.push(node.expression);
      } else if (!isTypeNode(node) && isExpression(node)) {
        if (isIdentifier(node)) named.push(node);
        if (isIdentifier(node) && isName(node)) return;
        typed.push(node);
        if (isCallExpression(node)) calls.push(node);
        if (isCallExpression(node) || isPropertyAccessExpression(node)) {
          if (!isIdentifier(node.expression)) named.push(node.expression);
        }
        if (PLACED.has(node.kind)) placed.push(node);
      } else if (isClassLikeDeclaration(node)) {
        typed.push(node);
      }
      node.forEachChild(visit);
    };
    file.forEachChild(visit);

    const { checker } = this;
    const api = getTypeScript();
    let answers;
    try {
      answers = api.batch(
        checker.getTypeAtLocation.gen(typed),
        checker.getSymbolAtLocation.gen(named),
        all(...calls.map((node) => checker.getResolvedSignature.gen(node))),
        all(...placed.map((node) => checker.getContextualType.gen(node))),
        all(...written.map((node) => checker.getTypeFromTypeNode.gen(node))),
      );
      // The type itself remembers these.
      const objects = new Set(answers[0].filter((type) => type.isObjectType()));
      api.batch(
        all(...[...objects].map((type) => type.getCallSignatures.gen())),
      );
    } catch (error) {
      if (error instanceof TypeScriptStopped) throw error;
      return; // the question it fails on may never come up
    }
    remember(this.types, typed, answers[0]);
    remember(this.symbols, named, answers[1]);
    remember(this.signatures, calls, answers[2]);
    remember(this.contextualTypes, placed, answers[3]);
    remember(this.writtenTypes, written, answers[4]);
  }

  /** The same for the symbols of some names in any files. */
  prefetchSymbols(names: readonly Node[]): void {
    const asked = names.filter((name) => !this.symbols.has(name));
    if (asked.length > 1) {
      remember(this.symbols, asked, this.checker.getSymbolAtLocation(asked));
    }
  }

  isTupleType(type: Type): boolean {
    return type.isTupleType();
  }

  getReturnTypeOfSignature(signature: Signature): Type {
    return this.checker.getReturnTypeOfSignature(signature);
  }

  getBaseTypes(type: InterfaceType): readonly Type[] {
    return this.checker.getBaseTypes(type);
  }

  resolveName(
    name: string,
    location: Node | undefined,
    meaning: SymbolFlags,
    excludeGlobals: boolean,
  ): Symbol | undefined {
    return this.checker.resolveName(name, meaning, location, excludeGlobals);
  }

  typeToString(
    type: Type,
    enclosingDeclaration?: Node,
    flags?: TypeFormatFlags,
  ): string {
    return this.checker.typeToString(type, enclosingDeclaration, flags);
  }
}

/** What can't be called has none: no need to ask. */
export function getCallSignatures(type: Type): readonly Signature[] {
  return type.flags & NEVER_CALLABLE ? [] : type.getCallSignatures();
}

export function getConstructSignatures(type: Type): readonly Signature[] {
  return type.flags & NEVER_CALLABLE ? [] : type.getConstructSignatures();
}

const NEVER_CALLABLE =
  TypeFlags.Primitive | TypeFlags.AnyOrUnknown | TypeFlags.Never;

const checkers = new WeakMap<Program, TypeChecker>();

export function getTypeChecker(program: Program): TypeChecker {
  let checker = checkers.get(program);
  if (!checker) {
    checker = new TypeChecker(program.getProject().checker);
    checkers.set(program, checker);
  }
  return checker;
}
