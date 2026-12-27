/** The types a program uses, as they are written in it. */
export type Type =
  | 'int'
  | 'float'
  | 'string'
  | 'bool'
  | 'int[]'
  | 'float[]'
  | 'string[]'
  | 'int[][]'
  | '$C.A[]'
  | 'Record<string, int>'
  | 'Record<string, int[]>'
  | 'Dictionary<int, string>'
  | '[int, string]'
  | 'Shape'
  | '$C.A'
  | '$C.E'
  | 'int | null'
  | '$C.A | null'
  | 'int[] | null'
  | '((a: int) => int)'
  /** The rest parameter, which has no element type in Godot. */
  | 'rest';

/** For a local, a field or a parameter: the ordinary ones more often. */
export const TYPES: readonly Type[] = [
  'int',
  'int',
  'int',
  'int',
  'float',
  'float',
  'string',
  'string',
  'bool',
  'bool',
  'int[]',
  'int[]',
  'float[]',
  'string[]',
  'int[][]',
  '$C.A[]',
  'Record<string, int>',
  'Record<string, int>',
  'Record<string, int[]>',
  'Dictionary<int, string>',
  '[int, string]',
  'Shape',
  'Shape',
  '$C.A',
  '$C.A',
  '$C.E',
  'int | null',
  '$C.A | null',
  'int[] | null',
  '((a: int) => int)',
];

/** Something with a value: a local, a field, a constant, an element. */
export interface Place {
  text: string;
  type: Type;
  writable: boolean;
  /** Nothing gives it another value, also not the rest of an expression. */
  stable: boolean;
  /** Reading or writing it goes into the trace. */
  traced?: boolean;
}

/** Something to call. */
export interface Func {
  text: string;
  params: readonly Type[];
  /** How many of them have a default. */
  optional: number;
  /** Takes any number of ints after them. */
  rest: boolean;
  returns: Type;
  /** It changes what others read. */
  effects: boolean;
  async: boolean;
  /** About how many statements it runs. */
  cost: number;
}

/**
 * `reads`: may read anything, but changes nothing except the trace.
 * `acts`: may also change anything, everywhere in it.
 */
export type Mode = 'reads' | 'acts';
