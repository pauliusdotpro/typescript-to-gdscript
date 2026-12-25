/**
 * Types that GDScript calls like a function (`Signal(object, name)`) or reads
 * statics from (`String.num(1.5)`), and that the typings can't declare as an
 * interface with a constructor beside it.
 */

import type { GodotClassXml } from './godot-registry.ts';
import {
  emitJsDoc,
  emitMethodSignature,
  sanitizeParamName,
} from './class-member-signatures.ts';
import { godotTypeToTs, type TypeContext } from './type-mapping.ts';

/**
 * The constructors of a value type that is a class in the typings, as
 * functions of the same name: TypeScript merges them with an ambient class.
 * `typeParameters` is the list of the class (`<T extends any[] = any[]>`).
 */
export function generateConstructorFunctions(
  cls: GodotClassXml,
  typeParameters: string,
  ctx: TypeContext,
): string {
  // `<T extends any[] = any[]>` declares what `<T>` uses.
  const names = [...typeParameters.matchAll(/(?:^<|,)\s*(\w+)/g)].map((m) => m[1]);
  const type = cls.name + (names.length > 0 ? `<${names.join(', ')}>` : '');
  return cls.constructors
    .flatMap((ctor) => {
      const params = ctor.parameters.map((p) => {
        const paramType = p.type === cls.name ? type : godotTypeToTs(p.type, ctx, p);
        return `${sanitizeParamName(p.name)}: ${paramType}`;
      });
      return [
        ...emitJsDoc(ctor.description, ''),
        `declare function ${cls.name}${typeParameters}(${params.join(', ')}): ${type};`,
      ];
    })
    .join('\n');
}

/**
 * The static methods of a class whose constructor is a plain function in the
 * typings (`declare function String()`), as a namespace that merges with it:
 * `String.num(3.14159, 2)`.
 */
export function generateStaticsNamespace(
  cls: GodotClassXml,
  name: string,
  ctx: TypeContext,
): string {
  const methods = cls.methods.filter((m) => m.isStatic);
  if (methods.length === 0) return '';
  const lines = [`declare namespace ${name} {`];
  for (const method of methods) {
    lines.push(
      ...emitMethodSignature(method, ctx, cls.name).map((l) =>
        l.replace('  static ', '  function '),
      ),
    );
  }
  lines.push('}');
  return lines.join('\n');
}
