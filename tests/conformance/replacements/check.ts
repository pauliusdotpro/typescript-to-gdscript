/** What a note tells to write, tried in Godot. */
export interface Check {
  /** The parameters of both functions. */
  given: string;
  /** What JavaScript does: an expression, or statements that return. */
  js?: string;
  godot: string;
  /** The arguments of each call, ordinary ones first. */
  values: readonly string[];
  /** Methods the code needs around it. */
  members?: string;
  /** Where Godot gives something else, by the arguments. The note has to tell. */
  differs: Record<string, unknown>;
  /** What Godot has to give, where JavaScript has nothing to compare with. */
  expect?: unknown;
}

/** The same as JavaScript, but for what `differs` says. */
export const same = (
  given: string,
  js: string,
  godot: string,
  values: readonly string[],
  differs: Record<string, unknown> = {},
): Check => ({ given, js, godot, values, differs });

/** Of Godot alone. */
export const gives = (
  expect: unknown,
  godot: string,
  members?: string,
): Check => ({
  given: '',
  godot,
  values: [''],
  differs: {},
  expect,
  ...(members && { members }),
});

export type Checks = Record<string, Check | readonly Check[]>;
