import type { Difference } from './engine-api-diff.ts';

interface Explained {
  /** Matches `<kind>: <member>`. */
  matches: RegExp;
  why: string;
}

/**
 * Where the typings differ from what Godot reports, and should. Each has to
 * match something, else it is out of date.
 */
export const EXPLAINED: readonly Explained[] = [
  {
    matches:
      /^method (result|argument type|optional arguments): (Array|Dictionary|Signal|Tween|PropertyTweener|WeakRef|SceneTree|ClassDB|PackedScene)\./,
    why: 'has type parameters, or names the arguments of a callback, where the engine says `Variant` or `Callable`',
  },
  {
    matches:
      /^method (result|argument type): (Node\.(get_parent|duplicate)|Resource\.duplicate|Object\.(get_meta|callv|emit_signal)|Callable\.(callv|bindv))\b/,
    why: 'has a more exact type than the engine tells',
  },
  {
    matches:
      /^function (result|argument type): (floor|ceil|round|abs|sign|snapped|lerp|wrap|clamp|max|min|weakref)\b/,
    why: 'the engine says `Variant`; the typings have an overload for numbers and one for vectors',
  },
  {
    matches:
      /^function argument count: (max|min|str|print\w*|push_error|push_warning)$/,
    why: 'has one rest parameter for all arguments',
  },
  {
    matches: /^function missing: typeof$/,
    why: 'is `gd.typeof`, as `typeof` is an operator of TypeScript',
  },
  {
    matches:
      /^property type: (GPUParticles3D\.draw_pass_|ParticleProcessMaterial\.)/,
    why: 'the engine lists the classes the inspector offers; any class of the declared type fits',
  },
  {
    matches: /^property type: Viewport\.positional_shadow_atlas_quad_/,
    why: 'the engine calls it an `int`, the typings name the enum',
  },
  {
    matches: /^member extra: \w+\.[\w -]*\/.*$/,
    why: 'a property that only some objects have; written as `o["a/b"]`',
  },
  {
    matches: /^member extra: ResourceImporter\w+\./,
    why: 'an import option from the docs',
  },
  {
    matches: /^member extra: Object\.(_\w+|free)$/,
    why: 'a method for scripts to override, or `free`, which the engine does not report',
  },
  {
    matches:
      /^member extra: (Control|Image|LimitAngularVelocityModifier3D|MultiMesh|OptionButton)\._\w+$/,
    why: 'a hidden method behind a property',
  },
  {
    matches: /^member extra: StringName\./,
    why: '`StringName` and `String` share their declaration',
  },
  {
    matches:
      /^(class|enum) extra: (CSharpScript|TextServerFallback|VisionOSXRInterface)\b/,
    why: 'only in other builds of Godot',
  },
  {
    matches:
      /^class extra: (Function|CallableFunction|NewableFunction|Object|_NotGodotObject|UntypedDictionary|Variant|Number|Promise)$/,
    why: 'a type that TypeScript itself needs',
  },
  {
    matches:
      /^function extra: (Signal|Color8|assert|char|convert|dict_to_inst|get_stack|inst_to_dict|is_instance_of|len|load|ord|preload|print_debug|print_stack|range|type_exists)$/,
    why: 'a function of GDScript, not of the engine',
  },
  {
    matches:
      /^function extra: (abstract|exports|export_\w+|icon|onready|rpc|static_unload|tool|warning_ignore\w*)$/,
    why: 'an annotation of GDScript',
  },
  {
    matches: /^function extra: (int|float|bool|String|StringName)$/,
    why: 'converts a value',
  },
  {
    matches: /^constant extra: (PI|TAU|INF|NAN)$/,
    why: 'a constant of GDScript, not of the engine',
  },
  {
    matches: /^constant extra: (__\w+|gd|Object)$/,
    why: 'a name of the typings',
  },
];

/** Mistakes in the typings. Take one out when it is fixed. */
export const WRONG_TYPINGS: Record<string, string> = {
  'method argument type: EditorContextMenuPlugin._get_menu_options(data)':
    'is a `Dictionary[StringName, Variant]`, and declared as `Dictionary`',
};

const listed = (why: string, places: string) =>
  Object.fromEntries(
    places
      .trim()
      .split(/\s+/)
      .map((place) => [place, why]),
  );

/** Code the typings allow, and TypeScript or Godot refuses. Take one out when it is fixed. */
export const REFUSED: Record<string, string> = {
  ...listed(
    '`gd.ops` does not take a `bool`: use the operators',
    'bool.op_eq_bool bool.op_ne_bool bool.op_lt_bool bool.op_lte_bool bool.op_gt_bool bool.op_gte_bool',
  ),
  ...listed(
    "the converter wants the separator written out, as `split()` means something else in JavaScript: write `split('')`",
    'String.m_split StringName.m_split',
  ),
  'Quaternion.index':
    'the typings allow `q[0]`, and Godot does not: write `q.x`',
};

const KEEPS_INT =
  'gives an `int` for ints, and is declared as `float`, so `abs(5) / 2` is 2';

/** Calls that give another type than the typings say, by method. */
export const WRONG_RESULTS: Record<string, string> = {
  ...listed(KEEPS_INT, 'abs ceil clamp floor max min round sign snapped wrap'),
};

export const labelOf = ({ kind, what }: Difference): string =>
  `${kind}: ${what}`;
