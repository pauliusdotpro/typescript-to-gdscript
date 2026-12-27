/**
 * What `engine-api.test.ts` checks, for the docs. The test fails when a number
 * changes, for example with another version of Godot.
 */
export const ENGINE_API_NUMBERS = {
  /** Used from TypeScript, converted, and accepted by Godot. */
  compiled: {
    'engine classes': 1069,
    'value types': 37,
    methods: 16753,
    'virtual methods': 1390,
    properties: 4332,
    signals: 518,
    constants: 383,
    enums: 806,
    'enum values': 5715,
    operators: 469,
    constructors: 154,
    'global functions': 114,
  },
  /** Called in Godot, and the type of the result compared. */
  run: {
    'methods and functions': 1125,
    calls: 2104,
    'properties of new objects': 3753,
  },
};
