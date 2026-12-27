# types-traps: operators on value types, and silent traps

Everything was tested with TypeScript 7.1.2, Bun 1.5.0 and Godot 4.8 stable, unless a line says "not run".
Files are in `research/types-traps/` (short: `TT/`). REPO is unchanged.

## Summary

| Feature                                                                              | Today                                       | Verdict                                                                            | Effort                                        | Tested in Godot                   |
| ------------------------------------------------------------------------------------ | ------------------------------------------- | ---------------------------------------------------------------------------------- | --------------------------------------------- | --------------------------------- |
| `a + b`, `a * 2`, `+=` on value types and arrays, in `.ts`                           | TS error; the `.gd` output is already right | **do it, opt-in, with a patched compiler** (owner has to accept a TypeScript fork) | M to build and publish, then S per TS release | yes, end to end                   |
| The same in a `.gts` file through a TS 7.1 content mapper                            | n/a                                         | possible without a fork, but costs the `.ts` extension                             | L                                             | no (type check and editor tested) |
| The same by filtering TS2362/2363/2365                                               | n/a                                         | not worth it, breaks the types after the operator                                  |                                               | n/a                               |
| The same by typings only                                                             | n/a                                         | impossible: the checker hard-codes the result type                                 |                                               | n/a                               |
| Methods `a.add(b)`                                                                   | TS error                                    | do it if the fork is refused                                                       | S                                             | no                                |
| Tagged template                                                                      | n/a                                         | not worth it, cannot be typed                                                      |                                               | n/a                               |
| `switch` on a `number` / JSON int                                                    | **silently wrong**                          | do it (emit `1, 1.0:`)                                                             | S                                             | yes                               |
| `if (x)` with `x: T[] \| null`, `Vector2 \| null`, shape `\| null`                   | **silently wrong**                          | do it (emit `x != null`)                                                           | S                                             | yes                               |
| `int / int` that goes to a float                                                     | **silently wrong**                          | do it as a warning; the fix also works                                             | S                                             | yes                               |
| Other `int / int`                                                                    | documented                                  | keep documented                                                                    |                                               | yes                               |
| `10 ** -2` on ints                                                                   | **silently wrong**                          | do it as an error                                                                  | S                                             | yes                               |
| Writes to a copy that are lost (4 shapes)                                            | **silently wrong**, one of them documented  | do it as an error                                                                  | S-M                                           | yes                               |
| `this.points.append(v)`, `this.points[0] = v` on engine properties                   | **silently wrong, not listed**              | do it as an error                                                                  | S                                             | yes                               |
| `v.normalized();`, `s.to_upper();` without using the result                          | **silently does nothing, not listed**       | do it as an error                                                                  | S                                             | yes                               |
| `x as int` on a float                                                                | **silently wrong, badly documented**        | do it as an error                                                                  | S                                             | yes                               |
| `_enterTree()`, `_Ready()`                                                           | **silently never called, not listed**       | do it as a warning                                                                 | S                                             | yes                               |
| Missing `super()` with a parent constructor                                          | silently skipped, documented                | do it: stop hiding TS2377 there                                                    | S                                             | yes                               |
| `${n}` of a float gives `3.0`                                                        | **surprise, not listed**                    | owner's choice: `.trim_suffix(".0")`                                               | S                                             | yes                               |
| JSON numbers in an `int` shape                                                       | **silently wrong, not listed**              | document; the `switch` fix covers part                                             |                                               | yes                               |
| `assert(f())` with side effects                                                      | **gone in release builds, not listed**      | do it as a warning                                                                 | S                                             | debug only                        |
| Method without `()` in text                                                          | documented                                  | do it as an error for text                                                         | S                                             | yes                               |
| `position.x === 0.7`                                                                 | **always false, not listed**                | do it as a warning                                                                 | S                                             | yes                               |
| `await` of a function that doesn't suspend                                           | **other order than JS, not listed**         | document                                                                           |                                               | yes                               |
| int-key order, content equality, 64-bit shifts, NaN, static inheritance, fallthrough | differs                                     | document                                                                           |                                               | yes                               |

The diagnostics were run as a prototype over 440 converted scripts, 73,375 lines (30 Godot demos, open-rpg,
Pixelorama). All proposed errors and warnings together raised **1 finding** there (a constructor that really skips
its parent's). That corpus is migrated GDScript by experienced authors, so it measures false alarms, not usefulness.

---

# Part 1: operators

## What happens today (`TT/p1/types.ts`)

The converter already emits the right GDScript for `v + w`. Only TypeScript objects, and it also decides the type
of the result (`checkBinaryLikeExpression`, tsc/internal/checker/checker.go):

| Expression                                  | Error         | Type of the result                                     |
| ------------------------------------------- | ------------- | ------------------------------------------------------ |
| `v + w`, `a + b` (arrays)                   | TS2365        | `any`                                                  |
| `v - w`, `v * 2`, `2 * v`, `t * v`, `c * f` | TS2362 / 2363 | `number`                                               |
| `-v`, `~v`                                  | none          | `number` (so `-v` is mistyped today, without an error) |
| `v < w`, `a < b`, `v == w`                  | none          | `boolean`, fine already                                |
| `'x' + n`, `'x' + v`                        | none          | `string`; Godot refuses it                             |
| `v++`                                       | TS2356        |                                                        |

## Option A: filter the diagnostics. Not worth it

The result stays `number` or `any`:

- `(v - w).length()`, `(v * 2).x` give TS2339 "does not exist on type 'number'".
- `v = v * 2` gives TS2322 "number is not assignable to Vector2".
- After `+` everything is `any`, so `(v + w).lenght()` has no error of its own.

Hiding those as well would hide real mistakes. Hover shows `number` and completion after `(v * 2).` offers nothing
useful. The VS Code middleware could hide the errors there; every other editor would still show them.

## Option B: typings. Impossible

The result is one of `number`, `bigint`, `string` or `any`, whatever the operands are. `Vector2 = number & {...}`
would remove the error and return `number`. (From reading the checker source; the intersection itself was not run.)

## Option C: methods, `a.add(b).mul(2)`. The fallback

- roblox-ts has `.add .sub .mul .div` as macros (https://roblox-ts.com/docs/guides/datatype-math).
- TypeScriptToLua has `LuaAdditionMethod<...>` and plain function forms
  (https://typescripttolua.github.io/docs/advanced/language-extensions).
- No name clash: none of the 34 Godot types with operators has a method `add`, `sub`, `mul`, `div`, `mod`, `rem`,
  `neg` or `minus`.
- Works in every editor. Reads left to right, not by precedence: `a.add(b.mul(2))`. `2 * v` becomes `v.mul(2)`.
- Where: `src/typings/class-generator.ts` (emit the methods beside `__ops_*`), `tryEmitGdOps` in `gd-helpers.ts`
  (match the declaration, not the name, so a user's own `add` is untouched). Not prototyped.

## Option D: tagged template. Not worth it

``gd.op`${a} + ${b} * 2` `` : the tag gets a `TemplateStringsArray`; the text is not in the type (tested, TS2322),
so the result can't be computed. No completion inside, either.

## Option E: content mapper, new in TypeScript 7.1. Works, but not for `.ts`

7.1 can run a program that turns a file into virtual TypeScript with a position map (`contentMappers` in
tsconfig.json; Vue, Astro and Svelte mappers exist). A 90-line prototype (`TT/mapper`) turns `a + b` into
`__gdop.add(a, b)` by syntax alone; the typings compute the result.

Tested: `tsc --runExternalCode` and `tsc --lsp`. All valid lines pass, each of 7 mistakes gives one error at the right
place, hover shows `Vector2`, completion works. It even catches `'hp ' + this.hp`, which Godot rejects.

Costs:

- **`.ts` is refused**: TS18066 "cannot be registered because it ends in a built-in extension". Files would be
  `.gts` (also Ember's extension) or similar, and `import './player'` needs `'./player.gts'` (tested).
- It runs a program, so `tsc` needs `--runExternalCode`, and editors `initializationOptions.runExternalCode: true`.
  VS Code's TypeScript 7 extension sets that itself in a trusted workspace (from its source).
- The whole of tstogd assumes `.ts`: file mapping, watch, manifest, moves, source maps, docs. That makes it L.
- The converter would convert the virtual text and needs positions mapped back. Not prototyped.
- Every `+` on numbers becomes a generic call. 20 files with 20,000 operator statements: 0.36 s, patched compiler 0.23 s.

## Option F: a patched TypeScript 7. Best result

`TT/patched/operator-overload.patch`, 38 added lines in one file. When an operand is an object, the checker asks a
global type for the result; `never`, or no such type, leaves everything as it was:

```ts
type OperatorOverload<Op extends string, L, R> = ... // from the existing __ops_* typings, TT/patchproj/src/op.d.ts
```

Tested:

- Correct types for all operators, compound assignment, unary minus, arrays, packed arrays, lambdas and conditionals.
  `const v: Vector2i = cell * n` picks `Vector2i` from the context.
- Wrong operands still give the normal TS2365. `'hp ' + this.hp` stays accepted by TypeScript, and Godot reports it.
- REPO's converter, unchanged, through `tsserverPath`: 0 errors, the emitted `.gd` ran in Godot with the expected
  values (`TT/traps/ops.ts`). `a() + b()` runs each side once.
- Editor server (`tsc --lsp`): hover, completion and errors are right.
- 3d__voxel and 3d__platformer give the same number of errors as stock (115 and 86). Speed is the same.

How it reaches the user:

- Publish it under an npm scope, one binary (43 MB unpacked here) per platform. Stock has 21; win32, darwin and linux
  on x64 and arm64 are enough (6). Go cross-compiles them. My build took 2 minutes.
- tstogd passes `tsserverPath`. The editor has to use the same compiler:

| Editor                                                        | Patched compiler                                                                        | Stock compiler                               |
| ------------------------------------------------------------- | --------------------------------------------------------------------------------------- | -------------------------------------------- |
| VS Code + TypeScript 7 extension                              | fine after `js/ts.tsdk.path` and a one-time consent (setting read from source, not run) | errors, unless our extension filters them    |
| Editors that start `tsc --lsp` (Neovim, Zed, ...)             | fine once pointed at it (server tested, editors not)                                    | errors                                       |
| VS Code's built-in tsserver, others with their own TypeScript | errors                                                                                  | errors                                       |
| CI with plain `tsc`                                           | errors                                                                                  | errors; `tstogd convert` is the check to run |

Risks: every TypeScript release needs a rebase. 7.0 to 7.1 took five months, and the patched function is old and
stable. Users who refuse a fork keep `gd.ops`, so both forms must stay valid. It also bends the project's rule of
using TypeScript as it is.

GD -> TS: the migration could emit `a + b` when the option is on. The corpus has about 1,600 `gd.ops` calls.

## Will TypeScript or JavaScript add it?

No.

- TC39 withdrew operator overloading in November 2023: "implementation cost and complexity outweighed the expected
  benefit" (https://github.com/tc39/proposals/blob/main/inactive-proposals.md). The repository is archived.
- TypeScript closed a working fork as not planned (https://github.com/microsoft/TypeScript/issues/62584): "not in scope
  for TS". https://github.com/microsoft/TypeScript/issues/42218 is open, "Awaiting More Feedback".
- Their objection is type-directed emit. tstogd doesn't have that problem: GDScript resolves the operator.

## Recommendation

F as an opt-in, C if the owner doesn't want to ship a compiler. Start with S: put `OperatorOverload` into the typings
(stock TypeScript ignores it) and add a config field for the compiler path. That lets one project try it for weeks
before anything is published.

---

# Part 2: silent traps

## Fix in the converter

Prototype: `TT/conv/src/converter/ts-to-gd/traps.ts`, plus small changes in `expressions.ts`, `switch.ts`, `template.ts`.
REPO's own runtime tests and fuzzer pass with the first two fixes, except `sw_number_float`, which fails because it
expects the documented wrong result.

### 1. `switch` on a number

```ts
f(n: number) { switch (n) { case 1: return 'one'; default: return 'other'; } }   // f(1): TS 'one', Godot 'other'
```

```gdscript
match n:
	1, 1.0: return "one"
```

- Exact in both directions: `1.5` doesn't match, `-1, -1.0` works.
- Only for number literals, and only when the subject isn't provably an int: a variable or parameter with an `int` hint
  keeps `1:`. This also repairs `switch (floor(x))`, `switch (s.lvl)` and JSON.
- Corpus: 8 lines change, all in one file where the subject is untyped.
- Named constants and enum labels stay as they are. An enum value read from JSON is a float and still doesn't match.

### 2. Truthiness of something that may be null

```ts
target: Vector2 | null = null;
if (this.target) { ... }        // skipped in Godot when the target is (0, 0)
if (!this.save) this.load();    // runs again when the save is {} or []
```

- Emit `x != null` when the type is null or a value that JavaScript always finds true: array, dictionary, shape, packed
  array, value type. TypeScript narrows by that rule, so its types are wrong today as well.
- Leave alone: a type without null (`if (list)` keeps meaning "not empty"), numbers, strings, and nodes. A freed node
  equals `null` in 4.8, so both forms agree.
- Corpus: 0 lines change; 18 conditions are of the kept "not empty" kind.
- `expressions` needs the same test for `a || b` as a value. Use one helper.

### 3. `int / int` that goes to a float

```ts
const p: float = done / total; // 0
bar.value = clampf(hp / max_hp, 0, 1); // 0
angle = (i / n) * TAU; // 0
```

- `computedKind` / `operandKind` in `float-slot.ts` already know both sides are ints. Report when the result is
  combined with a float or goes to a place written as `float` / `number`.
- Text: "drops the fraction; write `float(a) / b`, or `floor(a / b)` if that is meant".
- Not reported: `int(...)`, `floor(...)`, `floori(...)`, and lines with `@warning_ignore("integer_division")`.
- Corpus: 0 warnings of about 415 divisions. Emitting `float(a) / b` directly also works (tested), but would change 2
  lines whose authors marked the division as intended. `Vector2(i % cols, i / cols)` is a known idiom, too. So: warn.
- Warning on every int division would hit 16 more places, all intended. Not worth it.
- Gap: `const pct = done / total; bar.value = pct * 100` is not found.

**Unannotated numbers are the bigger source, and the docs don't say so.** They say `number` is a float, but
`speed = 10` holds an int: `this.speed / 4` is 2, and so is `width() { return 5; }` / 2. SYNTAX.md should say "a whole
number without a written type is an int".

## Report as an error

Each of these can't be right, and none occurs in the corpus.

| Code                                                                        | What happens                             | Rule                                                                                        |
| --------------------------------------------------------------------------- | ---------------------------------------- | ------------------------------------------------------------------------------------------- |
| `let p = this.position; p.x = 1`                                            | the copy changes                         | a value-type local, parameter or `for...of` variable that is written to and never read      |
| `d.get('a')!.x = 5`, `list.front()!.x = 5`, `this.get_pos().x = 5`          | lost                                     | the write goes through a value-type call result                                             |
| `this.p.x = 5` with only a getter `p`                                       | lost                                     | the same for a getter without a setter                                                      |
| `this.points.append(v)`, `this.points[0] = v`, `gradient.offsets.append(x)` | lost: engine getters return a copy       | mutation of an engine property of a packed type. Your own packed fields are shared and fine |
| `v.normalized();`, `s.to_upper();`                                          | nothing                                  | the result of a value-type or string method is not used                                     |
| `x as int`, `x: float`                                                      | stays 7.9. In GDScript `as int` converts | cast from a float to `int`; suggest `int(x)`                                                |
| `n ** -1`, `10 ** -2`                                                       | 0                                        | int base, negative literal exponent; suggest `10.0 ** -2`                                   |
| `` `n ${list.size}` ``, `str(s.length)`                                     | prints `Array::size`                     | a method in text. TypeScript already reports `if (a.size)`, `a.size > 0`, `s.length == 3`   |

These writes do work, no report: `list[0]!.x = 5`, `shape.pos.x = 5`, `d['a']!.x = 5`, a pair of accessors, `gd.getset`.

## Report as a warning

- **Missing `super()`**: `NOISE_CODES` hides TS2377 everywhere. Hide it only when no base class of the user has a
  constructor. `super._init(...)`, which the migration emits, has to count. Corpus: 1 finding, a constructor that
  really skips its parent's (the prototype prints 3; the other 2 are `super._init`, which it doesn't know yet). The VS Code extension has its own copy of the list; the server already decides per error.
- **`_enterTree`, `_Ready`**: a method that equals an engine virtual except for case and underscores. 0 in the corpus.
- **`assert(this.load())`**: Godot leaves `assert` out of release builds (its docs), so the call never happens on a
  phone. Report when the called method writes something. 0 in the corpus; 1 false alarm with the simpler rule "calls
  one of your methods". I confirmed the debug side only; no release export was made.
- **`position.x === 0.7`**: vectors hold 32-bit floats, so this is always false. Report for literals that 32 bits can't
  hold. 0 in the corpus.

## Owner's choice: numbers in text

`` `Level ${n}` `` with `n: number` gives `Level 3.0`, and `` `res://level_${id}.tscn` `` a path that doesn't exist.
`str(n).trim_suffix(".0")` gives what TypeScript gives for normal numbers (3, 100, 0.5, -2, 1.05 tested).
`String.num(n)` doesn't help, it prints `3.0` as well. Restrict it to template literals and to values that aren't
provably ints; `str(n)` stays Godot's. It makes the output less tidy. At least document it.

## Keep documented (new ones marked)

- **new: JSON numbers are floats.** `JSON.parse_string(t) as { lvl: int }` type-checks, but: `switch (d.lvl)` misses
  (fixed by 1), `${d.lvl}` is `1.0`, `d.ids.has(2)` is false, an untyped dictionary doesn't find the key. Assign to a typed
  variable first: `const lvl: int = d.lvl`. For mobile saves this is the most likely trap of all.
- **new:** `[1].has(1.0)` and `[1] == [1.0]` are false in untyped arrays.
- **new:** `await` of an async method that doesn't suspend goes on at once. `this.a(); log('after')` logs
  `a1 b a2 after`; JavaScript logs `a1 b after a2`.
- **new:** a base constructor that calls an overridden method: field initializers of the child have run already
  (JavaScript: not yet), so its writes survive.
- **new:** `Child.count = 5` with an inherited static changes the parent's. JavaScript gives the child its own.
- **new:** dictionaries with number keys keep insertion order; JavaScript sorts them.
- **new:** the parts of a `Vector2i` drop fractions, `PackedByteArray` wraps at 256.
- **new:** NaN is true in a condition. `NAN == NAN` is false in both.
- **new:** `int('12abc')` is 12, `float('abc')` is 0; JavaScript gives NaN.
- **new:** `null` in text is `<null>`, an array `[1, 2]`.
- Int overflow and shifts have 64 bits (`h = (h << 5) + h` hashes differ), content equality, copies of value types.
- A `case` with a body and no `break` doesn't fall through. This is by design, but it is silent. If `control-flow`
  makes `break` legal, a body without one could become an error.
- Runtime errors end only the current function; the caller goes on. TypeScript authors expect an exception.

## The hunt

- About 350 hand-written cases: `TT/traps/a.ts` to `h.ts`; `bash TT/run.sh a.ts` compares Bun and Godot.
- `TT/traps/gen.ts` writes random programs with nested loops, `switch`, shadowing, accessors, lambdas, strings, bit
  operations and shapes. Of 3,000, 1,879 ran in both and **none differed**; the rest was refused with an error. It leaves
  out the traps above, captured writes and evaluation order. The control-flow side of the converter is solid.

## Where it goes

- One new file in `ts-to-gd/` for the checks (the prototype is about 300 lines, below the 500 limit), called per file.
  Export `writtenKind`, `computedKind`, `operandKind`, `hintedKind` from `float-slot.ts`.
- Reports from `addDiagnostic` reach the CLI, the language server and every editor. No source-map changes.
- `needsFloatCast` turns `{ r: a / b }` into `float(a / b)`, which looks careful and has lost the fraction. The division
  check has to come first.
- GD -> TS: migrated code keeps its meaning. `10 ** -2` and `x as int` don't occur in it.
- Whole package: M (3 to 5 days with tests and docs). Runtime cost: none.

## Not verified

- No release export (`assert`), no real editor window: I spoke to the language server directly.
- Option C and converting content-mapped files were not run.
- False alarms in code written as TypeScript from the start. There is no such corpus here.

## Rebuilding the patched compiler

Go 1.27, `git clone --depth 1 -b v7.1.2` of microsoft/TypeScript, apply the patch, then in `tsc/`:
`GOWORK=off go build -o tsc.exe ./cmd/tsc`, and put the package's `lib.*.d.ts` next to it.
