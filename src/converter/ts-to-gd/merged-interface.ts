/**
 * `interface Foo { extra: int }` beside `class Foo`: TypeScript merges the two, and
 * an object of the class can have the field once it is stored. In GDScript a
 * field must be declared, so it becomes a variable that starts at `null`.
 */
import * as ts from '../../typescript/index.ts';
import { isAmbient, resolvedDeclarations } from '../common/gd-names.ts';
import { heritageOf } from './class-chain.ts';
import type { TransformerDelegate } from './transformer-types.ts';

export function emitMergedFields(
  t: TransformerDelegate,
  cls: ts.ClassDeclaration,
): void {
  if (!cls.name) return;
  const { checker } = t.ctx;
  const isMerged = resolvedDeclarations(checker, cls.name).some(
    (d) => ts.isInterfaceDeclaration(d) && !isAmbient(d),
  );
  if (!isMerged) return;
  const heritage = heritageOf(cls);
  const base = heritage && checker.getTypeAtLocation(heritage);
  for (const member of checker.getPropertiesOfType(
    checker.getTypeAtLocation(cls),
  )) {
    const declarations = ts.getDeclarations(member);
    if (
      declarations.length === 0 ||
      base?.getProperty(member.name) ||
      !declarations.every(
        (d) => ts.isInterfaceDeclaration(d.parent) && !isAmbient(d),
      )
    ) {
      continue;
    }
    const [d] = declarations;
    if (ts.isMethodSignatureDeclaration(d!)) {
      t.addDiagnostic(
        cls.name,
        'error',
        `\`${member.name}()\` is only declared in the interface ` +
          `\`${cls.name.text}\`. Write the method in the class.`,
      );
      continue;
    }
    const pos = t.getLineAndCol(
      d!.getSourceFile() === t.ctx.sourceFile ? d! : cls,
    );
    t.emitter.writeLine(`var ${member.name} = null`, pos.line, pos.col);
  }
}
