/**
 * A file with inner classes. The namespace goes after the class, as JavaScript
 * can't merge a class into a namespace that is there already.
 */
export function inner(
  namespace: string,
  run: string,
  members = '',
): { file: string } {
  return {
    file: [
      'export class $C extends RefCounted {',
      members.trim() && `  ${members.trim()}`,
      '  run(): unknown {',
      `    ${run.trim()}`,
      '  }',
      '}',
      'export namespace $C {',
      `  ${namespace.trim()}`,
      '}',
      '',
    ]
      .filter((line) => line !== '')
      .join('\n'),
  };
}
