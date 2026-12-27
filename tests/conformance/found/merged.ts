import type { FeatureCase } from '../feature.ts';

const BAG =
  'export class $C extends RefCounted {\n  [key: string]: any;\n  run(): unknown {\n';

/** Cases of features that were listed twice, where the other row had no such one. */
export const found: { feature: string; name: string; case: FeatureCase }[] = [
  {
    feature: 'ty_index_signature',
    name: 'class_new_key',
    case: {
      status: 'refused',
      by: 'converter',
      says: '`C_ty_index_signature_class_new_key` declares no `hp`, and an index',
      file: `${BAG}this['hp'] = 3;\nreturn this['hp'];\n  }\n}\n`,
    },
  },
  {
    feature: 'ty_index_signature',
    name: 'class_declared_fields',
    case: {
      file: `export class $C extends RefCounted {
  [key: string]: any;
  a: int = 1;
  b: int = 2;
  run(): unknown {
    const out: int[] = [];
    for (const k of ['a', 'b'] as const) {
      this[k] += 5;
      out.append(this[k]);
    }
    return [out, this['a'], this.b];
  }
}
`,
    },
  },
  {
    feature: 'ty_index_signature',
    name: 'class_key_in_a_variable',
    case: {
      status: 'warned',
      says: 'GDScript only writes members by name that the class declares',
      file: `${BAG}const key: string = 'late';\nthis[key] = 3;\nreturn this[key];\n  }\n}\n`,
    },
  },
  {
    feature: 'ty_index_signature',
    name: 'class_missing_key',
    case: {
      status: 'refused',
      by: 'converter',
      says: '`C_ty_index_signature_class_missing_key` declares no `hp`, and an',
      file: `${BAG}return this['hp'] == null;\n  }\n}\n`,
    },
  },
];
