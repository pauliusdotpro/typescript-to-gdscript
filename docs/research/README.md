# TypeScript that tstogd doesn't support, and how to add it

Overview of eight studies of commit 52460e2 on Godot 4.8 (2026-12-25). Sizes are for one experienced developer: S under
a day, M days, L weeks.

The studies describe the converter as it was then. Step 1 below has been done since, and from step 2 `?.`, `??`, `||`
values and `??=`; most of the rest has not. What works now, feature by feature, is on the generated page
[Supported TypeScript](../../site/src/content/docs/reference/typescript-support.md).

The studies name folders of the machine they were made on. What was worth keeping of them is in `prototypes/`.

| Study                                 | About                                                     | Prototype                                           |
| ------------------------------------- | --------------------------------------------------------- | --------------------------------------------------- |
| [expressions](expressions.md)         | `?.`, `??`, assignment as a value, evaluation order       | converter, `prototypes/expressions/prototype.patch` |
| [data](data.md)                       | destructuring, spread, iteration, `undefined`             | converter, `prototypes/data/prototype.patch`        |
| [control-flow](control-flow.md)       | exceptions, loops, `switch`, generators, nested functions | hand-written GDScript                               |
| [async-closures](async-closures.md)   | promises, timers, captured variables                      | converter for captures; GDScript for promises       |
| [classes-modules](classes-modules.md) | enums, `#private`, modules, inheritance                   | hand-written GDScript                               |
| [stdlib-npm](stdlib-npm.md)           | JavaScript library, npm, embedded engines                 | converter for library names                         |
| [types-traps](types-traps.md)         | operators on engine types, silent traps                   | TypeScript patch, output fixes                      |
| [v8](v8.md)                           | A JavaScript engine inside Godot instead                  | published extensions, measured                      |

## Order

1. **Wrong results without an error.** Captured locals (boxing), evaluation order (with the "prelude" facility), whole
   number cases on floats, `Vector2 | null` in conditions, child initializers before the parent's constructor,
   `gd.json<T>()`, and reports for lost writes and int division.
2. **Everyday syntax**, on the prelude: `?.`, `??`, `||` values, `??=`, destructuring, spread, `do...while`, `break` in
   `switch`, labels, string enums, `#private`, parameter properties, nested functions, callbacks with fewer arguments.
3. **Structure:** code and extra classes beside the main class, default imports, overriding accessors.
4. **Needs a runtime `.gd` file in the game:** stored promises and `Promise.all`, timers, generators, `using`.
5. **Opt-in, only if wanted:** `throw` / `try`, JavaScript library names, `v + w` through a patched compiler.

## Decisions for the owner

- May tstogd add a runtime `.gd` file to a project that uses such a feature? (control-flow, async-closures)
- Should `if (list)` follow JavaScript, where an empty array is true? It changes existing projects. (expressions)
- Read required fields as `p.x` rather than `p.get("x")`? A missing key then stops with an error. (data)
- Maintain a patched TypeScript for `v + w`, or add `a.add(b)`? (types-traps)

## Overlaps to settle when implementing

- `control-flow` and `async-closures` both need the runtime file, one generator class and the `throw` design.
- `types-traps` only documents the JSON number trap, `stdlib-npm` proposes `gd.json<T>()`. The second is better, as it
  fixes `has()` and dictionary keys too.
- `expressions/prototype.patch` and `data/proto` were made separately from the same commit and have to be merged.
