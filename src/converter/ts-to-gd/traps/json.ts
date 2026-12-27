/** Values that `JSON.stringify` writes as something no program reads back. */

import * as ts from '../../../typescript/index.ts';
import { isAmbient } from '../../common/gd-names.ts';
import type { TransformerDelegate } from '../transformer-types.ts';
import { isDictionaryType } from '../dictionary-keys.ts';
import { declarationsOf } from '../value-type.ts';
import { isUntyped, methodCall, partsOf, typeOf } from './values.ts';

interface Unwritable {
  /** What Godot does with it. */
  text: string;
  /** Not an engine value, whose text `str_to_var` reads, nor a possible `null`. */
  isCertain: boolean;
}

export function checkStringified(t: TransformerDelegate, node: ts.Node): void {
  const made = methodCall(node);
  if (made?.method !== 'stringify' || !made.args[0]) return;
  if (!ts.isIdentifier(made.base) || made.base.text !== 'JSON') return;
  if (!declarationsOf(t, made.base).every(isAmbient)) return;
  const found = findIn(t, initialType(t, made.args[0]), 0);
  if (!found) return;
  t.addDiagnostic(
    made.args[0],
    found.isCertain ? 'error' : 'warning',
    `Godot's \`JSON.stringify\` ${found.text}`,
  );
}

/** Of a constant with the type `any`, the type of its value. */
function initialType(t: TransformerDelegate, node: ts.Expression): ts.Type {
  const type = typeOf(t, node);
  if (!isUntyped(type) || !ts.isIdentifier(node)) return type;
  const [d] = declarationsOf(t, node);
  const isConst =
    d && ts.isVariableDeclaration(d) && !!(d.parent.flags & ts.NodeFlags.Const);
  return isConst && d.initializer ? typeOf(t, d.initializer) : type;
}

const PLAIN = ' Give it an object with only the values to save.';

function findIn(
  t: TransformerDelegate,
  type: ts.Type,
  depth: number,
): Unwritable | null {
  const { checker } = t.ctx;
  // `this`, or a `T`.
  if (type.isTypeParameter()) {
    const constraint = type.getConstraint();
    return constraint ? findIn(t, constraint, depth) : null;
  }
  if (depth > 4 || !(type.flags & ts.TypeFlags.StructuredType)) return null;
  if (type.isUnionType()) {
    const [only, ...others] = partsOf(type);
    if (!only || others.length > 0) return null;
    const found = findIn(t, only, depth);
    const isNullable = type
      .getTypes()
      .some((part) => !!(part.flags & ts.TypeFlags.Null));
    return found && { ...found, isCertain: found.isCertain && !isNullable };
  }
  if (ts.getCallSignatures(type).length > 0) {
    return {
      text: `writes the name of a function as text.${PLAIN}`,
      isCertain: true,
    };
  }
  if (checker.isArrayType(type) || type.isTupleType()) {
    const [element] = checker.getTypeArguments(type as ts.TypeReference);
    return element ? findIn(t, element, depth + 1) : null;
  }
  const symbol = type.getSymbol();
  const [d] = ts.getDeclarations(symbol);
  if (d && ts.isClassDeclaration(d)) {
    const number = `\`"<${symbol!.name}#123>"\``;
    return {
      text: `writes only the number of an object, ${number}.${PLAIN}`,
      isCertain: true,
    };
  }
  if (d && isAmbient(d) && !isDictionaryType(t, type)) {
    return engineValue(t, symbol!.name);
  }
  for (const { valueType } of checker.getIndexInfosOfType(type)) {
    const found = findIn(t, valueType, depth + 1);
    if (found) return found;
  }
  for (const member of checker.getPropertiesOfType(type)) {
    const [declared] = ts.getDeclarations(member);
    if (!declared || isAmbient(declared)) continue;
    if (member.name === 'toJSON') {
      return { text: `never calls \`toJSON\`.${PLAIN}`, isCertain: true };
    }
    const found = findIn(t, checker.getTypeOfSymbol(member), depth + 1);
    if (found) return found;
  }
  return null;
}

function engineValue(t: TransformerDelegate, name: string): Unwritable | null {
  const parts = t.ctx.registry?.isConstructor(name)
    ? t.ctx.registry.getClass(name)?.properties
    : undefined;
  if (!parts?.length) return null;
  const [first] = parts;
  return {
    text:
      `writes a \`${name}\` as a text, and \`parse_string\` gives that text ` +
      `back. Save its parts: \`[v.${first}, ...]\`.`,
    isCertain: false,
  };
}
