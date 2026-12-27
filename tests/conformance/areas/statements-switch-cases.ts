import type { FeatureCase } from '../feature.ts';

const LOG = `
  log: string[] = [];
  n(x: int): int {
    this.log.append(str(x));
    return x;
  }
  ok(x: int, yes: boolean): boolean {
    this.log.append(str(x));
    return yes;
  }`;

/** What it switches on. */
export const switchSubjects: Record<string, FeatureCase> = {
  whole_number_in_a_float: {
    run: `
const x: number = 1;
switch (x) {
  case 1:
    return 'one';
  default:
    return 'other';
}`,
  },
  result_of_a_division: {
    run: `
const x: float = 6;
switch (x / 2) {
  case 3:
    return 'three';
  default:
    return 'other';
}`,
  },
  int_from_json: {
    js: false,
    expect: 'one',
    run: `
const d = JSON.parse_string('{"kind": 1}') as { kind: int };
switch (d.kind) {
  case 1:
    return 'one';
  default:
    return 'other';
}`,
  },
  enum_from_json: {
    js: false,
    expect: 'run',
    namespace: `
  export enum Mode {
    IDLE,
    RUN,
  }`,
    run: `
const d = JSON.parse_string('{"mode": 1}') as { mode: $C.Mode };
switch (d.mode) {
  case $C.Mode.IDLE:
    return 'idle';
  case $C.Mode.RUN:
    return 'run';
}
return 'none';`,
  },
  fraction: {
    run: `
const x: float = 0.5;
switch (x * 3) {
  case 0.5:
    return 'half';
  case 1.5:
    return 'one and a half';
}
return 'none';`,
  },
  whole_number_written_as_a_fraction: {
    run: `
const x: int = 1;
switch (x) {
  case 1.0:
    return 'one';
}
return 'none';`,
  },
  any_with_mixed_types: {
    run: "return [1, '1', true, null, 'x'].map((x) => this.f(x));",
    members: `
  f(x: any): string {
    switch (x) {
      case 1:
        return 'int';
      case '1':
        return 'text';
      case true:
        return 'bool';
      case null:
        return 'null';
    }
    return 'none';
  }`,
  },
  boolean: {
    run: 'return [this.f(true), this.f(false)];',
    members: `
  f(x: boolean): string {
    switch (x) {
      case false:
        return 'no';
      case true:
        return 'yes';
    }
  }`,
  },
  negative: {
    run: `
const x: int = -2;
switch (x) {
  case 2:
    return 'pos';
  case -2:
    return 'neg';
}
return 'none';`,
  },
  same_object: {
    run: `
const a = new RefCounted(), b = new RefCounted();
switch (b) {
  case a:
    return 'a';
  case b:
    return 'b';
}
return 'none';`,
  },
  equal_object: {
    run: `
const a = { x: 1 }, b = { x: 1 };
switch (a) {
  case b:
    return 'b';
}
return 'none';`,
  },
  equal_array: {
    run: `
const a: int[] = [1], b: int[] = [1];
switch (a) {
  case b:
    return 'b';
  case a:
    return 'a';
}
return 'none';`,
  },
  kind_of_a_union: {
    run: `
type Shape = { kind: 'circle'; r: int } | { kind: 'square'; w: int };
const size = (s: Shape): int => {
  switch (s.kind) {
    case 'circle':
      return s.r * 3;
    case 'square':
      return s.w * s.w;
  }
};
return [size({ kind: 'circle', r: 2 }), size({ kind: 'square', w: 3 })];`,
  },
  int_kept_as_a_number: {
    run: `
const list: number[] = [1], o: { kind: number } = { kind: 1 };
return [this.f(this.one()), this.f(list[0]!), this.f(o.kind)];`,
    members: `
  one(): int {
    return 1;
  }
  f(x: number): string {
    switch (x) {
      case 1:
        return 'one';
    }
    return 'other';
  }`,
  },
  whole_number_in_any: {
    run: `
const x: any = 3 / 1.0;
switch (x) {
  case 3:
    return 'three';
}
return 'other';`,
  },
  beyond_32_bits: {
    run: `
const x: int = 4294967297;
switch (x) {
  case 1:
    return 'one';
  case 4294967297:
    return 'big';
}
return 'none';`,
  },
  not_a_number: {
    run: `
const zero: number = 0;
const x: number = zero / zero, y: number = x;
switch (x) {
  case y:
    return 'same';
}
return 'other';`,
  },
  missing_key: {
    run: `
const o: { a?: string } = {};
switch (o.a) {
  case 'x':
    return 'x';
  default:
    return 'other';
}`,
  },
  text_with_an_emoji: {
    run: `
switch ('a😀') {
  case 'a😀':
    return 1;
}
return 0;`,
  },
};

/** What stands after `case`. */
export const switchPatterns: Record<string, FeatureCase> = {
  local_as_case: {
    run: `
const low: int = 1;
let high: int = 2;
high += 1;
switch (3 as int) {
  case low:
    return 'low';
  case high:
    return 'high';
}
return 'none';`,
  },
  field_as_case: {
    run: `
switch (3 as int) {
  case this.low:
    return 'low';
  case this.high:
    return 'high';
}
return 'none';`,
    members: `
  low: int = 1;
  high: int = 3;`,
  },
  operator_as_case: {
    run: `
const low: int = 1;
switch (3 as int) {
  case low + 1:
    return 'two';
  case low + 2:
    return 'three';
}
return 'none';`,
  },
  call_as_case: {
    run: `
switch (2 as int) {
  case this.n(1):
    return 'one';
  case this.n(2):
    return this.log;
  case this.n(3):
    return 'three';
}
return 'none';`,
    members: LOG,
  },
  element_as_case: {
    run: `
const list: int[] = [4, 5];
switch (5 as int) {
  case list[0]:
    return 'first';
  case list[1]:
    return 'second';
}
return 'none';`,
  },
  on_true: {
    run: 'return [2, 5, 20].map((x) => this.f(x));',
    members: `
  f(hp: int): string {
    switch (true) {
      case hp > 10:
        return 'high';
      case hp > 3:
        return 'mid';
      default:
        return 'low';
    }
  }`,
  },
  case_named_underscore: {
    run: `
const _: int = 3;
switch (4 as int) {
  case _:
    return 'three';
}
return 'none';`,
  },
  property_as_case: {
    run: `
const o: { low: int } = { low: 4 };
switch (4 as int) {
  case o.low:
    return 'low';
}
return 'none';`,
  },
  undefined_as_case: {
    status: 'refused',
    by: 'converter',
    says: '`undefined` is restricted',
    run: `
const o: { a?: int } = {};
switch (o.a) {
  case undefined:
    return 'nothing';
}
return 'some';`,
  },
  constant_of_type_number: {
    run: `
const limit: number = 2;
switch (2 as int) {
  case limit:
    return 'limit';
}
return 'none';`,
  },
  array_as_case: {
    status: 'refused',
    by: 'converter',
    says: 'A new array or object is never equal to anything',
    run: `
switch ([1] as any) {
  case [1] as any:
    return 'same';
}
return 'none';`,
  },
};
