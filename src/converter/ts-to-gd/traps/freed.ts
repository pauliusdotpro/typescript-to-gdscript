/** `node.free(); node.name`: the object is gone, and using it ends the game. */

import * as ts from '../../../typescript/index.ts';
import { withoutOuterWrappers } from '../operator-tokens.ts';
import type { TransformerDelegate } from '../transformer-types.ts';
import { calledDeclaration, declarationsOf } from '../value-type.ts';
import { isAmbient } from '../../common/gd-names.ts';
import { methodCall } from './values.ts';

export function checkUseAfterFree(t: TransformerDelegate, node: ts.Node): void {
  if (!ts.isExpressionStatement(node)) return;
  const made = methodCall(withoutOuterWrappers(node.expression));
  if (made?.method !== 'free' || !ts.isIdentifier(made.base)) return;
  if (!ts.isBlock(node.parent)) return;
  const called = calledDeclaration(t, made.call);
  if (!called || !isAmbient(called)) return;
  const [variable] = declarationsOf(t, made.base);
  const { statements } = node.parent;
  const { text } = made.base;
  for (
    let i = ts.indexInList(statements, node) + 1;
    i < statements.length;
    i++
  ) {
    const use = firstUse(statements[i]!, text);
    if (use === 'mentioned') return;
    if (!use || declarationsOf(t, use)[0] !== variable) continue;
    t.addDiagnostic(
      use,
      'error',
      `\`${text}\` was freed above, and using it here ends a released game. ` +
        'Free it after its last use.',
    );
    return;
  }
}

/**
 * Where a member of the variable is used. Any other mention ends the search: it
 * may get a new value, or be asked with `is_instance_valid` whether it is gone.
 */
function firstUse(
  statement: ts.Node,
  name: string,
): ts.Identifier | 'mentioned' | null {
  let found: ts.Identifier | 'mentioned' | null = null;
  const visit = (at: ts.Node): void => {
    if (found) return;
    if (ts.isIdentifier(at) && at.text === name) {
      found = 'mentioned';
      return;
    }
    // It may run at another time, or not at all.
    if (ts.isFunctionLike(at)) return;
    if (ts.isPropertyAccessExpression(at)) {
      const owner = withoutOuterWrappers(at.expression);
      if (ts.isIdentifier(owner) && owner.text === name) found = owner;
    }
    if (!found) at.forEachChild(visit);
  };
  visit(statement);
  return found;
}
