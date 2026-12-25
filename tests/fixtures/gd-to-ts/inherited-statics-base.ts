export namespace InheritedStaticsBase {
  export enum State { IDLE, RUN }
  export const FIRST: int = 1;
  export const LIMIT = 10;
  export namespace Part {
    export enum Kind { A, B }
  }
  export class Part extends RefCounted {
    kind = Part.Kind.A;
  }
}

export class InheritedStaticsBase extends Node {
  static shared: int = 1;

  static make(): int {
    return InheritedStaticsBase.shared;
  }
}
