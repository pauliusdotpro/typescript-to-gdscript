import ts from 'typescript-6';

/** Where a top-level name of a test lives in the adapted script. */
export type Place = 'local' | 'static' | 'method' | 'inner' | 'top';

export interface Scopes {
  /** The names of the top level that move. The others stay as they are. */
  places: Map<ts.Symbol, Place>;
  /** `var`s that `let` in the same place would not mean the same. */
  hoisted: Map<ts.Node, ts.Symbol[]>;
  isHoisted(symbol: ts.Symbol | undefined): boolean;
  symbolOf(name: ts.Node): ts.Symbol | undefined;
}

export const isFunction = (node: ts.Node): node is ts.FunctionLikeDeclaration =>
  ts.isFunctionLike(node) && 'body' in node;

/** The function whose `var`s are declared here, or the file. */
export function functionAround(node: ts.Node): ts.Node {
  let up = node.parent;
  while (up.parent && !isFunction(up) && !ts.isClassStaticBlockDeclaration(up))
    up = up.parent;
  return up;
}

/** Uses `this`, `arguments` or `new.target` of its own. */
export function usesOwnThis(root: ts.Node): boolean {
  let found = false;
  const visit = (node: ts.Node): void => {
    if (found) return;
    if (
      node.kind === ts.SyntaxKind.ThisKeyword ||
      node.kind === ts.SyntaxKind.SuperKeyword ||
      ts.isMetaProperty(node) ||
      (ts.isIdentifier(node) && node.text === 'arguments')
    ) {
      found = true;
    } else if (ts.isClassLike(node)) {
      for (const member of node.members) {
        if (member.name && ts.isComputedPropertyName(member.name))
          visit(member.name);
      }
      node.heritageClauses?.forEach(visit);
    } else if (!isFunction(node) || ts.isArrowFunction(node)) {
      ts.forEachChild(node, visit);
    } else {
      node.parameters.forEach(visit);
    }
  };
  ts.forEachChild(root, visit);
  return found;
}

export function scopesOf(file: ts.SourceFile, checker: ts.TypeChecker): Scopes {
  const symbolOf = (name: ts.Node): ts.Symbol | undefined => {
    if (
      ts.isShorthandPropertyAssignment(name.parent) &&
      name.parent.name === name
    ) {
      return checker.getShorthandAssignmentValueSymbol(name.parent);
    }
    if (ts.isExportSpecifier(name.parent))
      return checker.getExportSpecifierLocalTargetSymbol(name.parent);
    return checker.getSymbolAtLocation(name);
  };

  const uses = new Map<ts.Symbol, ts.Identifier[]>();
  const visit = (node: ts.Node): void => {
    if (ts.isIdentifier(node)) {
      const symbol = symbolOf(node);
      if (symbol?.declarations?.some((d) => d.getSourceFile() === file)) {
        uses.set(symbol, [...(uses.get(symbol) ?? []), node]);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(file);

  const places = new Map<ts.Symbol, Place>();
  for (const [symbol, names] of uses) {
    const declarations = symbol.declarations!;
    if (!declarations.every((d) => isTopLevel(d, file))) continue;
    const place = placeOf(declarations);
    places.set(
      symbol,
      place === 'local' && needsField(symbol, names, file) ? 'static' : place,
    );
  }

  const hoisted = new Map<ts.Node, ts.Symbol[]>();
  const isHoisted = new Set<ts.Symbol>();
  for (const [symbol, names] of uses) {
    if (places.get(symbol) === 'static' || !symbol.declarations!.some(isVar))
      continue;
    if (letIsTheSame(symbol, names)) continue;
    isHoisted.add(symbol);
    if (
      symbol.declarations!.some(
        (d) => ts.isParameter(d) || ts.isFunctionDeclaration(d),
      )
    )
      continue;
    const around = functionAround(symbol.declarations![0]!);
    hoisted.set(around, [...(hoisted.get(around) ?? []), symbol]);
  }
  return {
    places,
    hoisted,
    isHoisted: (s) => !!s && isHoisted.has(s),
    symbolOf,
  };
}

function isTopLevel(declaration: ts.Declaration, file: ts.SourceFile): boolean {
  if (isVar(declaration)) return functionAround(declaration) === file;
  if (
    ts.isVariableDeclaration(declaration) ||
    ts.isBindingElement(declaration)
  ) {
    let up: ts.Node = declaration;
    while (!ts.isVariableStatement(up)) {
      if (!up.parent || ts.isBlock(up) || isFunction(up)) return false;
      up = up.parent;
    }
    return up.parent === file;
  }
  return declaration.parent === file;
}

function placeOf(declarations: readonly ts.Declaration[]): Place {
  if (
    declarations.some(
      (d) => ts.isModuleDeclaration(d) || ts.isImportDeclaration(d),
    )
  )
    return 'top';
  if (declarations.some((d) => isAmbient(d))) return 'top';
  if (
    declarations.some(
      (d) => ts.isClassDeclaration(d) || ts.isEnumDeclaration(d),
    )
  )
    return 'inner';
  if (declarations.every(ts.isFunctionDeclaration)) {
    const last = declarations.at(-1) as ts.FunctionDeclaration;
    return usesOwnThis(last) ? 'local' : 'method';
  }
  if (
    declarations.every(
      (d) => ts.isInterfaceDeclaration(d) || ts.isTypeAliasDeclaration(d),
    )
  )
    return 'top';
  return 'local';
}

export function isAmbient(node: ts.Node): boolean {
  let up: ts.Node | undefined = ts.isVariableDeclaration(node)
    ? node.parent.parent
    : node;
  if (!up || !ts.canHaveModifiers(up)) up = node;
  return (
    ts.canHaveModifiers(up) &&
    !!ts.getModifiers(up)?.some((m) => m.kind === ts.SyntaxKind.DeclareKeyword)
  );
}

export function isVar(d: ts.Node): boolean {
  let up = d;
  while (ts.isBindingElement(up) || ts.isBindingName(up)) up = up.parent;
  return (
    ts.isVariableDeclaration(up) &&
    ts.isVariableDeclarationList(up.parent) &&
    (up.parent.flags & ts.NodeFlags.BlockScoped) === 0
  );
}

/**
 * Functions, classes and types of the top level leave `run()`, so what they use
 * has to leave it too. A variable that a lambda shares does as well: that a
 * lambda copies it is documented, and has cases of its own.
 */
function needsField(
  symbol: ts.Symbol,
  names: readonly ts.Identifier[],
  file: ts.SourceFile,
): boolean {
  if (
    !symbol.declarations!.every(
      (d) => ts.isVariableDeclaration(d) || ts.isBindingElement(d),
    )
  )
    return false;
  const shared = names.some(isWritten) || !letIsTheSame(symbol, names);
  return names.some((name) => {
    let inFunction = false;
    let up: ts.Node = name;
    while (up.parent !== file) {
      up = up.parent;
      inFunction ||= isFunction(up);
    }
    const leaves =
      ts.isClassDeclaration(up) ||
      ts.isInterfaceDeclaration(up) ||
      ts.isTypeAliasDeclaration(up) ||
      ts.isEnumDeclaration(up) ||
      (ts.isFunctionDeclaration(up) && !usesOwnThis(up));
    return leaves || (inFunction && shared);
  });
}

export function isWritten(name: ts.Node): boolean {
  const { parent } = name;
  if (ts.isBinaryExpression(parent) && parent.left === name) {
    return (
      parent.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
      parent.operatorToken.kind <= ts.SyntaxKind.LastAssignment
    );
  }
  if (
    ts.isPrefixUnaryExpression(parent) ||
    ts.isPostfixUnaryExpression(parent)
  ) {
    return (
      parent.operator === ts.SyntaxKind.PlusPlusToken ||
      parent.operator === ts.SyntaxKind.MinusMinusToken
    );
  }
  return (
    (ts.isForInStatement(parent) || ts.isForOfStatement(parent)) &&
    parent.initializer === name
  );
}

function letIsTheSame(
  symbol: ts.Symbol,
  names: readonly ts.Identifier[],
): boolean {
  if (symbol.declarations!.length !== 1) return false;
  const declaration = symbol.declarations![0]!;
  let list: ts.Node = declaration;
  while (!ts.isVariableDeclarationList(list)) list = list.parent;
  const statement = list.parent;
  const block = ts.isVariableStatement(statement)
    ? statement.parent
    : statement;
  const hasValue =
    !ts.isVariableDeclaration(declaration) ||
    !!declaration.initializer ||
    !ts.isVariableStatement(statement);
  // It keeps its value from one round of a loop to the next.
  if (!hasValue && inLoop(statement)) return false;
  const start = declaration.getStart();
  return names.every((name) => {
    if ((declaration as ts.VariableDeclaration).name === name) return true;
    if (name.getStart() < start || name.end > block.end) return false;
    const within =
      ts.isVariableDeclaration(declaration) && name.end <= declaration.end;
    return !within || functionAround(name) !== functionAround(declaration);
  });
}

function inLoop(node: ts.Node): boolean {
  for (let up = node.parent; up && !isFunction(up); up = up.parent) {
    if (ts.isIterationStatement(up, false)) return true;
  }
  return false;
}
