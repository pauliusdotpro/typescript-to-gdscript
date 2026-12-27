/**
 * Places where the engine has a `StringName` and the typings say `string`, which
 * is what a script passes and compares. GDScript converts one into the other in
 * a call or an assignment, but neither in the signature of an override nor
 * inside an array.
 */

import * as ts from '../../typescript/index.ts';
import { gdClassSpelling, isAmbient } from '../common/gd-names.ts';
import type { TransformerDelegate } from './transformer-types.ts';

/** The first class of the engine that `node` extends, by its Godot name. */
export function engineBaseOf(
  t: TransformerDelegate,
  node: ts.ClassLikeDeclaration,
): string | null {
  const { checker, registry } = t.ctx;
  let type = checker.getTypeAtLocation(node) as ts.InterfaceType | undefined;
  for (let depth = 0; type && depth < 50; depth++) {
    const symbol = type.getSymbol();
    const declarations = ts.getDeclarations(symbol);
    if (symbol && declarations.length > 0 && declarations.every(isAmbient)) {
      const name = gdClassSpelling(symbol.name, declarations);
      if (registry?.hasClass(name)) return name;
    }
    type = checker.getBaseTypes(type)[0] as ts.InterfaceType | undefined;
  }
  return null;
}

/** `StringName` for the `String` of an override, any other type as it is. */
export function overrideType(
  t: TransformerDelegate,
  node: ts.Node,
  place: 'returns' | ts.ParameterDeclaration,
  gdType: string | null,
): string | null {
  if (gdType !== 'String' && gdType !== 'Array[String]') return gdType;
  if (!ts.isMethodDeclaration(node) || !ts.isClassLikeDeclaration(node.parent))
    return gdType;
  const name = node.name.getText();
  if (!name.startsWith('_')) return gdType;
  const base = engineBaseOf(t, node.parent);
  const places = base && t.ctx.registry?.getNamePlaces(base, name);
  if (!places) return gdType;
  const isName =
    place === 'returns'
      ? places.returns
      : places.parameters?.includes(ts.indexInList(node.parameters, place));
  return isName ? gdType.replace('String', 'StringName') : gdType;
}

/**
 * The element type a list of names has to be converted to: `InputMap.get_actions()`
 * in a `string[]`, or a `string[]` that the engine takes as names.
 */
export function namesConversion(
  t: TransformerDelegate,
  node: ts.Expression,
  wanted: string,
): 'TYPE_STRING' | 'TYPE_STRING_NAME' | null {
  if (wanted !== 'Array[String]' || ts.isArrayLiteralExpression(node)) {
    return null;
  }
  if (ts.isCallExpression(node) && placesOf(t, node)?.returns) {
    return isNamesArgument(t, node) ? null : 'TYPE_STRING';
  }
  return isNamesArgument(t, node) ? 'TYPE_STRING_NAME' : null;
}

function isNamesArgument(t: TransformerDelegate, node: ts.Expression): boolean {
  const { parent } = node;
  if (!ts.isCallExpression(parent)) return false;
  const index = ts.indexInList(parent.arguments, node);
  return index >= 0 && !!placesOf(t, parent)?.parameters?.includes(index);
}

function placesOf(t: TransformerDelegate, call: ts.CallExpression) {
  if (!ts.isPropertyAccessExpression(call.expression)) return undefined;
  const method = ts.getSignatureDeclaration(
    t.ctx.checker.getResolvedSignature(call),
  );
  const owner = method?.parent;
  if (!owner || !isAmbient(method)) return undefined;
  if (!ts.isClassDeclaration(owner) && !ts.isInterfaceDeclaration(owner)) {
    return undefined;
  }
  if (!owner.name) return undefined;
  const name = gdClassSpelling(owner.name.text, [owner]);
  return t.ctx.registry?.getNamePlaces(name, call.expression.name.text);
}
