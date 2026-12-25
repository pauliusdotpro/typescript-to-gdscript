export namespace InheritedStatics {
  export const LOCAL = 3;
  // An inner class reads the constants of the class around it.
  export namespace Helper {
    export const TWICE = LOCAL * 2;
  }
  export class Helper extends RefCounted {
    read(): int {
      return LOCAL + Helper.TWICE + InheritedStatics.LOCAL;
    }
  }
}

export class InheritedStatics extends InheritedStaticsBase {
  f(state: InheritedStaticsBase.State, part: InheritedStaticsBase.Part | null, kind: InheritedStaticsBase.Part.Kind): int {
    if (state === InheritedStaticsBase.State.RUN) {
      return InheritedStaticsBase.LIMIT + InheritedStaticsBase.FIRST + InheritedStaticsBase.shared + InheritedStaticsBase.make();
    }
    print(part, kind);
    return InheritedStatics.LOCAL;
  }
}
