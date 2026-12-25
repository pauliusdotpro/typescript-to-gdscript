/**
 * Decides which generated files move, which go, and which have to stay
 * although their script is somewhere else now.
 */

import { existsSync, readFileSync } from 'fs';
import { isReallyInside, pathKey } from '../utils/path-key.ts';
import { isGone } from './adopt.ts';
import { hashText, type OutputManifest } from './manifest.ts';
import type { KnownOutput, MatchResult } from './match-sources.ts';
import type { OutputMove } from './moves.ts';
import type { ReconcileOptions } from './reconcile.ts';

export interface Output extends KnownOutput {
  /** The one that lists it: of `gdDir`, or of an earlier output folder. */
  manifest: OutputManifest;
}

/** Why an output stays. */
type Obstacle = 'edited' | 'link' | 'occupied' | 'recent' | 'partial';

export interface MovePlan {
  moves: Map<Output, OutputMove>;
  removals: Output[];
  /** Listed, but not on disk any more. */
  missing: Output[];
  /** Left to the user. */
  released: Array<{ output: Output; isLink: boolean }>;
  /** See `ReconcileResult`. */
  held: Map<string, string | null>;
  waiting: boolean;
}

interface PlanContext {
  options: ReconcileOptions;
  gdPath(tsPath: string): string;
  show(path: string): string;
}

export function isIntact({ gdPath, manifest }: Output): boolean {
  return manifest.wrote(gdPath, readFileSync(gdPath, 'utf-8'));
}

/**
 * An output can't take the place of another that has to stay, and a source at
 * the place of one that stays must not be converted over it.
 */
export function planMoves(
  outputs: Output[],
  match: MatchResult<Output>,
  context: PlanContext,
): MovePlan {
  const { options, gdPath } = context;
  const { matched } = match;
  const moves = new Map<Output, OutputMove>();
  const removals = new Set<Output>();
  const missing: Output[] = [];
  const obstacles = new Map<Output, Obstacle>();

  for (const output of outputs) {
    const target = matched.get(output);
    const to = target && gdPath(target);
    if (to === output.gdPath) continue;
    if (!existsSync(output.gdPath)) {
      missing.push(output);
      continue;
    }
    if (target && to) moves.set(output, toMove(output, target, to));
    else removals.add(output);
    const isGuess = match.guessed.has(output);
    const obstacle = ownObstacle(output, isGuess, target, options);
    if (obstacle) obstacles.set(output, obstacle);
  }

  const byPath = new Map(outputs.map((o) => [pathKey(o.gdPath), o]));
  for (let isDone = false; !isDone;) {
    isDone = true;
    for (const [output, { to }] of moves) {
      if (obstacles.has(output) || !existsSync(to)) continue;
      const occupant = byPath.get(pathKey(to));
      if (occupant === output) continue;
      const isLeaving =
        occupant && (moves.has(occupant) || removals.has(occupant));
      const isFree = isLeaving
        ? !obstacles.has(occupant)
        : // Converted there already, or a file of the user's. The conversion
          // reports that one.
          options.manifest.wrote(to, readFileSync(to, 'utf-8'));
      if (isFree) continue;
      obstacles.set(
        output,
        (occupant && obstacles.get(occupant)) ?? 'occupied',
      );
      isDone = false;
    }
  }

  const held = new Map<string, string | null>();
  const released: MovePlan['released'] = [];
  const converted = new Map(
    options.sources.map((path) => [pathKey(gdPath(path)), path]),
  );
  for (const [output, obstacle] of obstacles) {
    moves.delete(output);
    removals.delete(output);
    const target = matched.get(output);
    if (obstacle === 'recent' && target !== undefined) held.set(target, null);
    const source = converted.get(pathKey(output.gdPath));
    if (source !== undefined && source !== target) {
      held.set(source, whyHeld(output, obstacle, target, context));
    } else if (obstacle === 'edited' || obstacle === 'link') {
      released.push({ output, isLink: obstacle === 'link' });
    }
  }
  // Half of what may turn out to be a swap.
  for (const path of [
    ...match.copies,
    ...match.unclear.map(({ tsPath }) => tsPath),
  ]) {
    if (options.isRecent?.(path)) held.set(path, null);
  }
  const waiting =
    [...obstacles.values()].includes('recent') ||
    [...held.values()].includes(null);
  return { moves, removals: [...removals], missing, released, held, waiting };
}

/** What keeps the output in its place, whoever wants to take it. */
function ownObstacle(
  output: Output,
  isGuess: boolean,
  target: string | undefined,
  { isRecent, partial }: ReconcileOptions,
): Obstacle | undefined {
  const { gdPath, entry, manifest } = output;
  if (!isReallyInside(gdPath, manifest.gdDir)) return 'link';
  if (!isIntact(output)) return 'edited';
  // Better evidence may still turn up, as may the script itself.
  if ((isGuess || target === undefined) && isRecent?.(entry.tsPath)) {
    return 'recent';
  }
  if (target !== undefined) return undefined;
  return partial && isGone(entry.tsPath) ? 'partial' : undefined;
}

function toMove(output: Output, tsPath: string, to: string): OutputMove {
  const { gdPath, entry, manifest } = output;
  const code = readFileSync(gdPath, 'utf-8');
  return {
    from: gdPath,
    to,
    entry: {
      ...entry,
      tsPath,
      // A killed run got no further than announcing what `tsHash` gives.
      ...(manifest.isCurrent(gdPath, code) ? {} : { tsHash: '' }),
      gdHash: hashText(code),
    },
  };
}

function whyHeld(
  output: Output,
  obstacle: Obstacle,
  target: string | undefined,
  { gdPath, show }: PlanContext,
): string | null {
  if (obstacle === 'recent') return null;
  const gd = show(output.gdPath);
  const why = {
    edited: `it was edited after tstogd generated it. Undo that edit or delete the file, then convert again.`,
    link: `it is reached through a link and lies outside the output folder.`,
    occupied: `another file is at ${target ? show(gdPath(target)) : 'its new place'}.`,
    partial: `only some files are being converted. Run "tstogd convert" without file names.`,
  }[obstacle];
  return (
    `Not converted, because ${gd} still belongs to another script` +
    (target ? `, which is ${show(target)} now` : '') +
    `, and scenes that use it would run this one instead. It can't be moved away: ${why}`
  );
}
