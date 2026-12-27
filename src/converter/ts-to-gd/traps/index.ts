/**
 * Code that converts to a program Godot runs without a word, and that does
 * something else than its author can have meant. Each check has its shape first
 * and asks the type checker last, as this sees every node of a file.
 *
 * An `error` is for what can't be right, a `warning` for what may be. Both have
 * to be silent about ordinary code: measure a new one on converted projects.
 */

import * as ts from '../../../typescript/index.ts';
import type { TransformerDelegate } from '../transformer-types.ts';
import { checkAssert } from './assert.ts';
import { checkArrayCallback } from './callbacks.ts';
import { checkLostWrite, checkUnreadCopy } from './copies.ts';
import { checkSinglePrecision } from './equality.ts';
import { checkUseAfterFree } from './freed.ts';
import { checkLifetime } from '../lifetime.ts';
import {
  checkFunctionThis,
  checkMethodEquality,
  checkThisObject,
} from './function-this.ts';
import { checkStringified } from './json.ts';
import { checkSharedMethod, checkThisArgument } from './library.ts';
import { checkCallbackName, checkNewObject, checkPrototype } from './names.ts';
import { checkSignOfText } from './numbers.ts';
import { checkUntypedCall, checkUntypedLength } from './untyped.ts';
import { checkMethodValue, checkUnusedResult } from './unused.ts';

const CHECKS: readonly ((t: TransformerDelegate, node: ts.Node) => void)[] = [
  checkLostWrite,
  checkUnreadCopy,
  checkUnusedResult,
  checkMethodValue,
  checkCallbackName,
  checkPrototype,
  checkNewObject,
  checkAssert,
  checkUseAfterFree,
  checkSinglePrecision,
  checkSignOfText,
  checkSharedMethod,
  checkThisArgument,
  checkStringified,
  checkUntypedCall,
  checkUntypedLength,
  checkFunctionThis,
  checkThisObject,
  checkMethodEquality,
  checkArrayCallback,
  checkLifetime,
];

export function checkTraps(t: TransformerDelegate): void {
  const visit = (node: ts.Node): void => {
    // Types leave nothing in the output.
    if (ts.isTypeNode(node) || ts.isInterfaceDeclaration(node)) return;
    for (const check of CHECKS) check(t, node);
    node.forEachChild(visit);
  };
  visit(t.ctx.sourceFile);
}
