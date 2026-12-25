import type { CaseSource } from '../case.ts';

export const imports: Record<string, CaseSource> = {
  im_named: {
    run: 'return new $C_X().v;',
    top: "import { $C_X } from './im_x';",
    files: {
      im_x: `
export class $C_X extends RefCounted {
  v: int = 1;
}
`,
    },
    js: false,
    expect: 1,
  },
  im_renamed: {
    run: 'return new Zed().v + Zed.K;',
    top: "import { $C_Y as Zed } from './im_y';",
    files: {
      im_y: `
export namespace $C_Y {
  export const K = 5;
}
export class $C_Y extends RefCounted {
  v: int = 1;
}
`,
    },
    js: false,
    expect: 6,
  },
  im_cycle: {
    run: `
let a = new $C_A(); let b = new $C_B(); a.b = b; b.a = a;
return [a.go(), b instanceof $C_B];`,
    top: `
import { $C_A } from './im_ca';
import { $C_B } from './im_cb';`,
    files: {
      im_ca: `
import { $C_B } from './im_cb';
export class $C_A extends RefCounted {
  b: $C_B | null = null;
  go(): string {
    return 'a' + this.b!.go();
  }
}
`,
      im_cb: `
import { $C_A } from './im_ca';
export class $C_B extends RefCounted {
  a: $C_A | null = null;
  go(): string {
    return this.a !== null ? 'b' : '?';
  }
}
`,
    },
    js: false,
    expect: ['ab', true],
  },
  im_anon_cycle: {
    run: `
let a = new _ImAa(); let b = new _ImAb();
return [a.mk(), b.mk()];`,
    top: `
import { _ImAa } from './im_aa';
import { _ImAb } from './im_ab';`,
    files: {
      im_aa: `
import { _ImAb } from './im_ab';
export class _ImAa extends RefCounted {
  who(): string {
    return 'a';
  }
  mk(): string {
    return new _ImAb().who();
  }
}
`,
      im_ab: `
import { _ImAa } from './im_aa';
export class _ImAb extends RefCounted {
  who(): string {
    return 'b';
  }
  mk(): string {
    return new _ImAa().who();
  }
}
`,
    },
    js: false,
    expect: ['b', 'a'],
  },
  im_extends_anon: {
    run: 'return new $C_E().hi();',
    top: "import { $C_E } from './im_ext';",
    files: {
      im_ext: `
import { _ImBase } from './im_base';
export class $C_E extends _ImBase {
  hi(): string {
    return super.hi() + '!';
  }
}
`,
      im_base: `
export class _ImBase extends RefCounted {
  hi(): string {
    return 'base';
  }
}
`,
    },
    js: false,
    expect: 'base!',
  },
  im_enum: {
    run: 'return $C_En.E.B;',
    top: "import { $C_En } from './im_en';",
    files: {
      im_en: `
export namespace $C_En {
  export enum E { A, B }
}
export class $C_En extends RefCounted {}
`,
    },
    js: false,
    expect: 1,
  },
  im_type: {
    run: `
let t: T = { a: 1 };
return t.a;`,
    top: "import type { T } from './im_t';",
    files: {
      im_t: `
export type T = { a: int };
`,
    },
    js: false,
    expect: 1,
  },
  im_default: {
    run: 'return 1;',
    top: "import Foo from './im_d';",
    files: {
      im_d: `
export class $C_D extends RefCounted {}
`,
    },
    reported: 'converter',
  },
  im_star: {
    run: 'return new ns.$C_S().v;',
    top: "import * as ns from './im_s';",
    files: {
      im_s: `
export class $C_S extends RefCounted {
  v: int = 1;
}
`,
    },
    reported: 'converter',
  },
  im_renamed_shadow: {
    run: `
let Zed: int = 3;
return Zed;`,
    top: "import { $C_Q as Zed } from './im_q';",
    files: {
      im_q: `
export class $C_Q extends RefCounted {}
`,
    },
    js: false,
    expect: 3,
  },
};
