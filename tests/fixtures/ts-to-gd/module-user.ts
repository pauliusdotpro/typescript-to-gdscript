import {
  MAX_HITS,
  Stance,
  heal as heal_by,
  history,
  leader,
  next_round,
  pause,
  rounds,
  twice,
  type Hit,
  type Name,
} from './module-combat';
import * as Combat from './module-combat';
import { Pose, START, even, is_odd } from './module-barrel';
import * as All from './module-barrel';

export class ModuleUser extends Node {
  @export_range(0, MAX_HITS) hits: int = MAX_HITS;
  @exports stance: Stance = Stance.LOW;
  other: Combat.Stance = Combat.Stance.HIGH;
  pose: Pose = Pose.LOW;
  names: Dictionary<Stance, string> = { [Stance.LOW]: 'low' };

  // Its own name is another function's.
  twice(n: int): int {
    return twice(n) + 1;
  }

  title(): string {
    return 'champ';
  }

  label(hit: Hit, name: Name): string {
    return hit.by + name;
  }

  async test() {
    next_round();
    const before = rounds;
    Combat.next_round();
    // A local hides an import, here and in GDScript.
    let is_even = 5;
    const all = { MAX_HITS, twice };
    let matched = false;
    switch (3) {
      case MAX_HITS:
        matched = true;
    }
    return [
      [before, rounds, history],
      [this.twice(2), heal_by('abc'), START, is_even, leader],
      [[1, 2].map(twice), [3, 4].map(Combat.is_even)],
      [even(3), is_odd(3), All.even(4), all.MAX_HITS, all.twice(4)],
      [matched, Combat.describe(this), await pause(this)],
    ];
  }
}
