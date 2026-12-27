import * as ts from '../../typescript/index.ts';

/** What to write instead of a statement that GDScript has nothing for. */
const INSTEAD = new Map<ts.SyntaxKind, string>([
  [
    ts.SyntaxKind.TryStatement,
    'GDScript has no exceptions. Check before the call that can go wrong ' +
      '(`is_instance_valid(x)`, `FileAccess.file_exists(path)`), or let the ' +
      'function return `null` or an `Error` and look at that.',
  ],
  [
    ts.SyntaxKind.ThrowStatement,
    'GDScript has no exceptions. Report it with `push_error(...)` and ' +
      '`return`, with `null` or an `Error` where the caller has to know.',
  ],
  [
    ts.SyntaxKind.DoStatement,
    'GDScript has no `do...while`. Write `while (true) { ...; if (!again) ' +
      'break; }`.',
  ],
  [
    ts.SyntaxKind.FunctionDeclaration,
    'GDScript has no named function in a function. Write ' +
      '`const name = (...) => { ... }` above its first use, or make it a method.',
  ],
  [
    ts.SyntaxKind.ClassDeclaration,
    'GDScript has no class in a function. Move it to a file of its own, or ' +
      'into the `export namespace` of the class.',
  ],
  [
    ts.SyntaxKind.EnumDeclaration,
    'GDScript has no enum in a function. Move it into the `export namespace` ' +
      'of the class.',
  ],
  [ts.SyntaxKind.WithStatement, 'Name the object in front of each property.'],
]);

export function unsupportedStatement(node: ts.Statement): string {
  const advice = INSTEAD.get(node.kind);
  const name = ts.SyntaxKind[node.kind];
  return `Unsupported statement: ${name}${advice ? `. ${advice}` : ''}`;
}
