import * as ts from '../../src/typescript/index.ts';

/**
 * Every kind of syntax TypeScript knows, from its own table. What no case uses
 * is a gap in the list of features, unless it is one of these.
 */
const NOT_A_FEATURE: readonly [RegExp, string][] = [
  [
    /^(Unknown|EndOfFile|Count|SyntaxList|SourceFile|MissingDeclaration)$/,
    'no syntax',
  ],
  [/Trivia$/, 'comments and white space, which are cases of their own'],
  [/^(JSDoc|JSTypeAlias|JSImport)/, 'types in JavaScript files'],
  [/^(Synthetic|NotEmitted|PartiallyEmitted)/, 'made by the compiler'],
  [
    /^(Jsx|LessThanSlashToken)/,
    'JSX needs a `.tsx` file, which tstogd does not read',
  ],
  [
    /^(OpenBrace|CloseBrace|OpenParen|CloseParen|OpenBracket|CloseBracket|Dot|Semicolon|Colon|At|Backtick|Hash)Token$/,
    'part of other syntax, and no node of its own',
  ],
  [
    /^(Break|Case|Catch|Class|Continue|Debugger|Delete|Do|Else|Enum|Extends|Finally|For|Function|If|Import|New|Return|Switch|Throw|Try|TypeOf|Var|Void|While|With|Implements|Interface|Let|Package|Yield|As|Assert|Constructor|Get|Infer|Is|Module|Namespace|Require|Satisfies|Set|Type|Using|From|Global|Of)Keyword$/,
    'part of a statement or expression that is counted',
  ],
];

/** Names by number, without the aliases such as `FirstStatement`. */
const NAMES = new Map(
  Object.entries(ts.SyntaxKind)
    .filter(
      ([name, kind]) => typeof kind === 'number' && !/^(First|Last)/.test(name),
    )
    .map(([name, kind]) => [kind as number, name]),
);

/** The kinds in the table that a case should use. */
export function kindsToCover(): string[] {
  return [...NAMES.values()].filter(
    (name) => !NOT_A_FEATURE.some(([pattern]) => pattern.test(name)),
  );
}

/** The kinds that appear in the source. */
export function kindsIn(sourceFile: ts.SourceFile): Set<string> {
  const kinds = new Set<string>();
  const visit = (node: ts.Node): void => {
    kinds.add(NAMES.get(node.kind)!);
    if (ts.isPrefixUnaryExpression(node) || ts.isPostfixUnaryExpression(node)) {
      kinds.add(NAMES.get(node.operator)!);
    }
    if (ts.isImportClause(node) && node.phaseModifier !== undefined) {
      kinds.add(NAMES.get(node.phaseModifier)!);
    }
    if (ts.isTypeOperatorNode(node)) kinds.add(NAMES.get(node.operator)!);
    node.forEachChild((child) => {
      visit(child);
      return undefined;
    });
  };
  visit(sourceFile);
  return kinds;
}
