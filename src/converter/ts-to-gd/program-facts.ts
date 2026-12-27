import { tryResolveRegistry } from '../../config/index.ts';
import * as ts from '../../typescript/index.ts';
import { heritageOf, scriptClasses, type Program } from './class-chain.ts';
import { effectsAbove, movedFieldNames } from './field-order.ts';
import { heldValueFacts } from './held-values.ts';
import { jsonHolders } from './json-source.ts';
import { hasEffects, waits } from './module-effects.ts';
import { variableConstantNames } from './namespace-constants.ts';
import { describeEffects } from './places.ts';
import { staticsCalledThroughChildren } from './static-this.ts';

const nameOf = (node: ts.Node): string =>
  `${node.getSourceFile().fileName}\0${ts.getNameOfDeclaration(node as ts.Declaration)?.getText()}`;

/** What functions do that others ask about by looking into their bodies. */
function bodyFacts(at: Program): string[] {
  const found: string[] = [];
  for (const cls of scriptClasses(at.program)) {
    if (!heritageOf(cls)) continue;
    // `early-fields.ts`: what runs before the fields of a child are there.
    const { touched } = effectsAbove(at, cls);
    if (touched.size > 0) {
      found.push(`early ${nameOf(cls)} ${[...touched.keys()].sort().join()}`);
    }
  }
  for (const file of ts.getCodeFiles(at.program)) {
    if (file.isDeclarationFile) continue;
    // `import-constants.ts`: a file that has to be loaded for what it does.
    if (hasEffects(at, file)) found.push(`runs ${file.fileName}`);
    const visit = (node: ts.Node): void => {
      if (ts.isFunctionLike(node)) {
        const { body } = node as ts.FunctionLikeDeclaration;
        // `modules.ts`: a variable can't wait for its value.
        if (body && waits(at, body)) found.push(`waits ${nameOf(node)}`);
      } else if (
        // `traps/callbacks.ts`: a callback that changes the list it is called for.
        ts.isCallExpression(node) &&
        ts.isPropertyAccessExpression(node.expression) &&
        at.registry?.isConstMethod('Array', node.expression.name.text) === false
      ) {
        const fn = ts.findAncestor(node, ts.isFunctionLike);
        if (fn)
          found.push(`changes ${nameOf(fn)} ${node.expression.getText()}`);
      }
      node.forEachChild(visit);
    };
    visit(file);
  }
  return found;
}

/**
 * What the output of a file takes from function bodies in others. A cached
 * output holds only while these stay the same (`output/type-environment.ts`).
 */
export function programFacts(program: ts.Program): string[] {
  const at: Program = {
    program,
    checker: ts.getTypeChecker(program),
    registry: tryResolveRegistry(),
  };
  const finders: (() => string[])[] = [
    () => movedFieldNames(at),
    () => variableConstantNames(at),
    () => jsonHolders({ ctx: at }),
    () => heldValueFacts(at),
    () => staticsCalledThroughChildren(at),
    () => bodyFacts(at),
    () => [describeEffects(program, at.registry)],
  ];
  return finders.flatMap((find) => {
    try {
      return find();
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      // Nested too deep for the stack: then every edit counts.
      return ts.getCodeFiles(program).map((file) => file.text);
    }
  });
}
