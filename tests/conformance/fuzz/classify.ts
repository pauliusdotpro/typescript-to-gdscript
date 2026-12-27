import { compare } from './compare.ts';
import { writeProgram, type Program } from './program.ts';
import { isWrong, renamed } from './proof.ts';
import type { TrapName } from './traps.ts';

/**
 * Which known bugs make each program go wrong: those with which it still does
 * when they are the only ones in it. None of them means that the bug is new.
 */
export async function causesOf(
  programs: readonly Program[],
): Promise<Map<string, TrapName[]>> {
  const single = programs.flatMap(({ id, traps }) =>
    traps.map((trap) => {
      const program = writeProgram(Number(id.slice(3)), new Set([trap]));
      const own = `${id}_${trap.toLowerCase()}`;
      return { of: id, trap, id: own, source: renamed(program, own) };
    }),
  );
  const results = await compare(single);
  const causes = new Map<string, TrapName[]>(programs.map((p) => [p.id, []]));
  for (const { of, trap, id } of single) {
    if (isWrong(results.get(id)!)) causes.get(of)!.push(trap);
  }
  return causes;
}
