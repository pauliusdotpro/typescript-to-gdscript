export namespace MemberComments {
  /** What it does. */
  export enum State {
    // the first one
    /** Doing nothing. */
    IDLE, // trailing
    /**
     * Moving.
     * Fast.
     */
    RUN = 4,
    JUMP /** Up. */,
    // the last one
  }

  export enum Plain {
    A,
    B,
  }

  /** The limit. */
  export const LIMIT = 3; // three
  export const SIZE = 4; /** four */

  /** One row. */
  @warning_ignore('unused_signal')
  export class Row extends RefCounted { /** Its index. */ index: int = 1; /** Its size. */ size: int = 2; }
}

export class MemberComments extends Node { // opening
  /** Sent on change. */
  changed = gd.signal<[to: int]>(); // trailing signal
  speed: float = 1; /** In metres. */
  health: int = 3 /* no semicolon */
  on_hit = () => {
    print('hit');
  }; // after a lambda

  run() {
    print('run');
  } // after a method
  /** Not about `run`. */
  jump() {
    print('jump');
  }
  // closing
}
