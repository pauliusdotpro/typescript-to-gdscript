/**
 * Fields that a method uses before they have their value: it runs in the
 * constructor of a parent, or for a field further up. TypeScript has
 * `undefined` there, Godot the empty value of the type (`0`), and what the
 * method stores is replaced afterwards.
 */

import * as ts from '../../typescript/index.ts';
import {
  classesAbove,
  constructorOf,
  isScriptClass,
  type Program,
} from './class-chain.ts';
import {
  canMove,
  firstValue,
  isInitializedField,
  type Field,
} from './field-order.ts';
import { EffectScan } from './run-effects.ts';
import type { TransformerDelegate } from './transformer-types.ts';

/** Something that runs while an object is made, in this order. */
interface Step {
  readonly cls: ts.ClassLikeDeclaration;
  /** Null for the constructor. */
  readonly field: Field | null;
}

function stepsOf(at: Program, cls: ts.ClassLikeDeclaration): Step[] {
  return [cls, ...classesAbove(at, cls)]
    .filter(isScriptClass)
    .reverse()
    .flatMap((c): Step[] => [
      ...c.members
        .filter(isInitializedField)
        .filter(firstValue)
        .map((field) => ({ cls: c, field })),
      ...(constructorOf(c) ? [{ cls: c, field: null }] : []),
    ]);
}

const nameOf = (field: Field) => field.name.getText();

export function reportEarlyFields(
  t: TransformerDelegate,
  cls: ts.ClassLikeDeclaration,
): void {
  // Only the functions of a class can use its fields too early.
  if (!cls.members.some((m) => ts.isMethodDeclaration(m) && m.body)) return;
  const steps = stepsOf(t.ctx, cls);
  const reported = new Set<string>();
  steps.forEach((step, i) => {
    const later = new Map(
      steps
        .slice(i + 1)
        .flatMap(({ field }) =>
          field && canMove(field) ? [[nameOf(field), field]] : [],
        ),
    );
    if (later.size === 0) return;
    const run = new EffectScan(t.ctx, cls);
    if (step.field) run.scan(firstValue(step.field)!);
    else run.scanConstructor(step.cls);
    for (const [name, node] of run.effects.touched) {
      if (!later.has(name) || reported.has(name)) continue;
      const method = ts.findAncestor(node, ts.isMethodDeclaration);
      // What is written right there is TypeScript's to report.
      if (method?.parent !== cls) continue;
      reported.add(name);
      const when = step.field
        ? `for the first value of \`${nameOf(step.field)}\``
        : `in the constructor of \`${step.cls.name?.text ?? 'a parent'}\``;
      const effect = run.effects.written.has(name)
        ? 'what is stored here is replaced by it'
        : 'in Godot it is empty here (`0`, `""`, `null`), in JavaScript ' +
          '`undefined`';
      t.addDiagnostic(
        node,
        'warning',
        `\`${method.name.getText()}()\` runs ${when}, and \`${name}\` gets ` +
          `its own only after that: ${effect}. ` +
          (step.field
            ? `Declare \`${name}\` above \`${nameOf(step.field)}\`.`
            : 'Call the method after `new`, or in a constructor of this ' +
              'class.'),
      );
    }
  });
}
