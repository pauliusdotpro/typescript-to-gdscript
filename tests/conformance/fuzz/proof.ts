import { compare, type Comparison } from './compare.ts';
import { writeProgram, type Program } from './program.ts';
import type { TrapName } from './traps.ts';

/** How many programs with a bug may not get to it before it counts as unseen. */
const TRIES = 5;
const ROUNDS = 6;

/**
 * A program for each known bug that gives another result with it, and the same
 * one without it: the bug is what makes the difference.
 */
export async function proofOf(
  names: readonly TrapName[],
  seed: number,
): Promise<Map<TrapName, { program: Program; result: Comparison }>> {
  const found = new Map<TrapName, { program: Program; result: Comparison }>();
  const next = new Map(names.map((name) => [name, seed]));
  for (let round = 0; round < ROUNDS && found.size < names.length; round++) {
    const tried: {
      name: TrapName;
      id: string;
      program: Program;
      source: Program['source'];
    }[] = [];
    for (const name of names) {
      if (found.has(name)) continue;
      for (let i = 0; i < TRIES; i++) {
        const program = programWith(name, next.get(name)!);
        next.set(name, Number(program.id.slice(3)) + 1);
        const id = `${program.id}_${name.toLowerCase()}`;
        tried.push({ name, id, program, source: renamed(program, id) });
      }
    }
    const results = await compare(tried);
    const clean = await compare(
      [
        ...new Set(
          tried
            .filter(({ id }) => isWrong(results.get(id)!))
            .map(({ program }) => program.id),
        ),
      ].map((id) => writeProgram(Number(id.slice(3)))),
    );
    for (const { name, id, program } of tried) {
      const result = results.get(id)!;
      if (found.has(name) || !isWrong(result)) continue;
      if (clean.get(program.id)?.kind === 'same')
        found.set(name, { program, result });
    }
  }
  return found;
}

/** It runs, and not as in JavaScript. */
export function isWrong({ kind }: Comparison): boolean {
  return kind === 'different' || kind === 'stopped';
}

function programWith(name: TrapName, from: number): Program {
  const only = new Set([name]);
  for (let seed = from; ; seed++) {
    const program = writeProgram(seed, only);
    if (program.traps.length > 0) return program;
  }
}

/** The same seed may be there once for each bug. */
export function renamed(
  { id, source }: Program,
  to: string,
): Program['source'] {
  const { file, files } = source;
  return {
    file: file!.replaceAll(id, to),
    files: Object.fromEntries(
      Object.entries(files ?? {}).map(([name, text]) => [
        name.replace(id, to),
        text.replaceAll(id, to),
      ]),
    ),
  };
}
