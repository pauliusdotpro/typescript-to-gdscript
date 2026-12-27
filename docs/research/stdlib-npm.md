# JavaScript standard library and npm packages

Area `stdlib-npm`. Tested against tstogd 52460e2, Godot 4.8-stable, Node 24, on Windows x64 (editor build, headless). Web facts read on 2026-12-25.
Effort: S under a day, M days, L weeks. "Runtime" means the proposed GDScript ran in Godot and gave the same result as the JavaScript in Node. "Prototype" means it was also emitted by a changed copy of the converter.

## Summary

| Feature                                                                  | Today                                                | Verdict                                                              | Effort                 | Tested in Godot                |
| ------------------------------------------------------------------------ | ---------------------------------------------------- | -------------------------------------------------------------------- | ---------------------- | ------------------------------ |
| JSON numbers typed `int`                                                 | **silently wrong**, undocumented                     | **do it first**: `gd.json<T>()` plus a warning on the cast           | M                      | runtime                        |
| "Use `append` instead of `push`" hints                                   | only the bare TypeScript error                       | do it                                                                | S                      | no                             |
| JS names next to Godot's (`push`, `Math`, `console`, `includes`...)      | TS error                                             | **opt-in layer**, off by default                                     | M (1-2 weeks)          | prototype                      |
| `list.length`, `s.length`                                                | TS error; `print(s.length)` prints `String::length`  | part of the opt-in layer                                             | S                      | prototype                      |
| `Array.sort(compare)`, stable                                            | TS error; Godot's `sort_custom` is unstable          | opt-in runtime function; offer it to Godot-style code too            | S                      | runtime                        |
| `replace`, `split`, `slice`, `find`, `sort()`, `reverse`, `fill`, `JSON` | Godot's meaning, some **silently different** from JS | keep Godot's in game code; JS meaning only in strict packages        | -                      | runtime                        |
| `Map`, `Set`                                                             | TS error                                             | opt-in runtime class                                                 | S-M                    | runtime (`Map`); `Set` not run |
| `WeakMap`, `WeakSet`, `Symbol()`                                         | TS error                                             | not worth it                                                         | -                      | no                             |
| `Object.keys/values/entries/assign`                                      | TS error                                             | opt-in runtime functions                                             | S                      | runtime                        |
| `Number`, `parseInt`, `toFixed`, `String(x)`                             | TS error; `String(x)` is `str(x)`                    | opt-in runtime functions                                             | S                      | runtime                        |
| Regex literals, `RegExp`                                                 | converter error                                      | do it, opt-in: translate the pattern                                 | M                      | runtime: 27 of 29              |
| `Date`                                                                   | TS error                                             | UTC part opt-in; local time in other seasons **impossible**          | M                      | UTC parts only                 |
| Typed arrays                                                             | TS error                                             | strict packages only, on `Packed*Array`                              | M                      | prototype (basic)              |
| `setTimeout`                                                             | TS error                                             | opt-in; it follows frames, not the clock                             | S                      | runtime                        |
| `Intl`                                                                   | TS error                                             | not worth it                                                         | -                      | no                             |
| `[Symbol.iterator]` in a class                                           | converter silent, Godot refuses                      | see `control-flow.md`; `_iter_*` works today with a merged interface | S-M                    | yes                            |
| Strict-JS mode for whole packages                                        | -                                                    | only if you want shared logic or npm code                            | L (4-8 weeks)          | prototype (part)               |
| npm packages as GDScript                                                 | does not convert                                     | **small, typed, pure-logic TypeScript only**                         | after strict mode      | 2 packages                     |
| JavaScript engine in the game                                            | -                                                    | possible; keep it for one isolated job                               | S to try, ongoing risk | **not run**                    |

**Recommendation.** Keep Godot's API as the language of game code. Fix the JSON trap, add the hints, then add the opt-in layer for names that cannot be confused.
Don't build npm support as a goal: of the packages checked, the ones that convert are the ones Godot already replaces.

## 1. Silently wrong today

All of these pass `tstogd convert` with "no issues found". Repro: `stdlib-npm/today/src/silent.ts`.

### 1.1 Numbers from JSON are floats, whatever the type says

```ts
type Save = { hp: int; items: int[] };
const save = JSON.parse_string('{"hp": 5, "items": [1, 2]}') as Save;
switch (save.hp) {
  case 5:
    print('five');
  default:
    print('default');
} // prints "default"
save.items.has(1); // false
save.hp / 2; // 2.5; after `const hp: int = save.hp`, hp / 2 is 2
str(save.hp); // "5.0"
```

Loading a save game is the usual way to meet this. Neither SYNTAX.md nor the guide mentions it. `has`, `find` and dictionary keys compare types strictly, although `1 == 1.0` is true.

Proposed: `const save = gd.json<Save>(text)`. The converter turns the type into a schema, and one small runtime function applies it:

```gdscript
var save = _JS.coerce(JSON.parse_string(text), {"hp": TYPE_INT, "items": [TYPE_INT]})
```

Run in Godot (`rt/coerce.gd`): the `match` hits, `has(1)` is true and `items` is an `Array[int]`.
It converts, it does not validate. Checking missing or wrong fields could follow and would cover much of what a game needs zod for.
Until then, warn when a parse result is cast to a type that contains `int`. Integers above 2^53 are lost in the parser itself.

- Where: a new helper beside `gd-cast.ts`, called from `calls.ts`; the types come from `declared-type.ts`; typing in `gd-helpers.d.ts`. GD -> TS is unaffected.
- Risk: recursive types need a named schema; unions of objects can't be told apart and should be an error.

### 1.2 Smaller traps

| Code                                       | JavaScript       | Godot                                                              |
| ------------------------------------------ | ---------------- | ------------------------------------------------------------------ |
| 19 equal elements through `sort_custom`    | order kept       | **order reversed** (in the typings' doc comment, not in SYNTAX.md) |
| `JSON.stringify({ x: 0.1 + 0.2 })`         | full precision   | `{"x":0.3}`; pass `full_precision`                                 |
| `JSON.stringify({ z: 1, a: 2 })`           | `z` first        | `a` first: `sort_keys` defaults to true                            |
| `'a-b-c'.replace('-', '+')`                | `a+b-c`          | `a+b+c`                                                            |
| `'abc'.split()`                            | `['abc']`        | `['a','b','c']`                                                    |
| `'abc'.match('b')`                         | a match          | `false`: it is a glob over the whole string                        |
| `xs[-1]`                                   | `undefined`      | last element                                                       |
| `roundi(-2.5)`                             | `Math.round`: -2 | -3                                                                 |
| `'2024-02-29T12:00:00+02:00'` to Unix time | 1709200800       | 1709208000: the offset is ignored                                  |
| `[[1]].has([1])`                           | `false`          | `true`: compared by content                                        |

These follow Godot's own meaning, so they belong in a "coming from JavaScript" table in the docs. They are also why JS names must not be mapped blindly.

## 2. The standard library: three ways

**(a) Direct renaming.** Fast and readable, but right only where the meaning is the same. `push` -> `append` is. `Math.round` -> `roundi` is not.

**(b) Runtime library.** One `js.gd` of static functions (about 450 lines in the prototype, 80 more for `Map`), preloaded only by files that use it:

```gdscript
const _JS = preload("res://_tstogd/js.gd")
```

TypeScriptToLua does this with [lualib](https://typescripttolua.github.io/docs/configuration/); its default copies the full bundle if a file needs any of it.

**(c) Typings layer.** Without it, no JS name type-checks, because projects use `noLib`.

roblox-ts is the closest precedent. It also sets `noLib` and ships [its own types](https://github.com/roblox-ts/compiler-types/tree/master/types): JS names such as `push`, `includes` and `indexOf`, but `size()` instead of `length`, and `sort` with a boolean comparator. It does not promise JavaScript.

**Verdict: (a) where the meaning is equal, (b) for the rest, both behind (c) as an opt-in.**

### How both styles live together

The prototype accepted this and Godot ran it correctly (`alias/src/mix.ts`):

```ts
this.hits.push(4); // self.hits.append(4)
this.hits.append(5); // unchanged
const n: int = this.hits.length; // self.hits.size()
this.hits.includes(4); // _JS.includes(self.hits, 4)
this.hits.find(2); // unchanged: Godot's find, an index
for (const e of m) print(e[0], e[1]); // m is a JS Map
```

Rules that keep it safe:

1. **Only add names Godot does not have.** `find`, `sort`, `slice`, `split`, `replace`, `match`, `reverse`, `fill`, `map`, `filter`, `reduce` and `JSON` keep Godot's meaning.
2. `s.length` can be typed `int & (() => int)`, so `s.length` and `s.length()` both work and both emit `s.length()`. Tested.
3. `console.log(a, b)` becomes `prints(a, b)`: `print` puts no spaces between its arguments.
4. A division inside `Math.floor(...)` must become a float division. The prototype gets this wrong: `Math.floor(-3 / 2)` gave -1, JavaScript gives -2.
5. A callback with an index (`map((x, i) => ...)`) needs the runtime function, since Godot passes one argument.

Mixing does have a cost: two names for one thing, and `find` next to `findIndex` with different meanings. AI agents will also mix styles more. That is why it should be off by default and set per project.

### Exact lowerings

| TypeScript                                             | GDScript                                                                                                                                       |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `a.push(x)` as a statement / as a value                | `a.append(x)` / `_JS.push(a, x)`                                                                                                               |
| `a.pop()`, `a.shift()`, `a.some(f)`, `a.every(f)`      | `a.pop_back()`, `a.pop_front()`, `a.any(f)`, `a.all(f)`                                                                                        |
| `a.includes(x)`, `a.indexOf(x)`                        | `_JS.includes(a, x)`, `_JS.index_of(a, x)`; plain `a.has(x)`, `a.find(x)` when `a` is an `Array[int]` or `Array[String]` and `x` has that type |
| `a.splice(i, n, ...items)`, `a.join(s)`, `a.concat(b)` | `_JS.splice(a, i, n, [items])`, `_JS.join(a, s)`, `_JS.concat(a, [b])`                                                                         |
| `a.at(i)`                                              | `_JS.at(a, i)`                                                                                                                                 |
| `Math.floor/ceil/trunc/sqrt/random`                    | `floori`, `ceili`, `int`, `sqrt`, `randf`                                                                                                      |
| `Math.round`, `Math.max` with 3 or more                | `_JS.round_js(x)`, `_JS.max_js([...])`                                                                                                         |
| `Object.keys(o)`                                       | `_JS.keys(o)`                                                                                                                                  |
| `new Map([[k, v]])`, `m.get(k)`, `m.set(k, v)`         | `_JSMap.from([[k, v]])`, `m.get_(k)`, `m.set_(k, v)`                                                                                           |
| `parseInt(s)`, `x.toFixed(2)`, `Number(s)`             | `_JS.parse_int(s)`, `_JS.to_fixed(x, 2)`, `_JS.to_num(s)`                                                                                      |

Receivers and arguments appear once in each form, so side effects run once. Await works as in any GDScript call. In default parameters and field initializers these are ordinary expressions. I did not test await inside an argument.

### Semantic differences checked

45 comparisons, all equal to Node (`rt/cases.mjs`, `rt/got.txt`). The points that needed work:

- **Sort:** a stable merge sort. Without a comparator it sorts by text in UTF-16 order (`[10, 9, 1]` -> `[1, 10, 9]`). 2000 elements took 3.1 ms, `sort_custom` 1.7 ms.
- **Equality:** `indexOf` and `Map` compare arrays and dictionaries by identity, with `is_same`. NaN is found by `includes`, not by `indexOf`.
- **Dictionary keys:** a plain `Dictionary` treats `1` and `1.0` as two keys, compares array keys by content, and loses such a key once the array changes. `Map` normalizes numbers and keeps array keys in a list, so lookups with array or object-literal keys are linear.
- **Key order:** `Object.keys` puts whole-number keys first, in ascending order.
- **Numbers as text:** `5.0` -> `"5"`, `1e21` -> `"1e+21"`, `0.1 + 0.2` in full.
- **Holes and out of range:** Godot has no holes. `a[a.length] = x` is a runtime error, so it must be reported or become an append. `a.length = 0` needs `a.clear()`; not prototyped.
- **UTF-16:** Godot strings are code points: an emoji has length 1, in JavaScript 2. The layer keeps code points. `char()` refuses half a surrogate pair, so exact UTF-16 strings are **impossible** without storing text as numbers.

### Speed (Windows desktop, microseconds per call)

| Inline                 |       | Runtime function   |      |
| ---------------------- | ----- | ------------------ | ---- |
| `Array.find` on 8 ints | 0.03  | `_JS.index_of`     | 0.92 |
| `Dictionary` write     | 0.02  | `Map.set`          | 0.39 |
| `i & 255`              | 0.005 | `_JS.i32(i) & 255` | 0.10 |

So `Math` and `push` can be used anywhere, while `Map` and `includes` don't belong in hot loops. Phones were not measured.

### Regular expressions

Godot's `RegEx` is PCRE2, close to JavaScript but not equal. The converter can translate a literal while converting and report what it can't. Differences found and handled (`rt/re_translate.mjs`):

- `$` also matches before a final newline -> `\z`
- `.` matches `\r` -> an explicit class
- `\uXXXX`, `[^]` and `[[:alpha:]]` are read differently or refused
- `\s` misses the no-break space
- `a{,3}` is a quantifier in PCRE2
- a backreference to an unmatched group fails -> `(?(1)\1)`

27 of 29 patterns match Node. The other two:

- `/é/i` does not match `É`. Adding `(*UCP)` made the match work in a separate test, but `\w`, `\d` and `\b` then need rewriting.
- `/(?:(a)|b)*/` keeps the group from an earlier round. That is PCRE2's behaviour and can't be changed.

An unbounded lookbehind (`(?<=a+)`) is refused by Godot and must be an error. Positions count code points. `replace` with a callback, `matchAll` and `lastIndex` need a runtime class that I did not write.

### Date, timers, typed arrays

- **Date:** `Date.now()`, `Date.UTC` and `toISOString` work on whole milliseconds; four cases, with overflow and dates before 1970, equal Node. `Time.get_time_zone_from_system()` gives only today's offset. Local time for a date in the other half of the year is therefore wrong by an hour in places with daylight saving. That is an engine limit. iOS and Android plugins could supply it.
- **setTimeout:** `create_timer(ms / 1000.0).timeout.connect(f)`. It counts frame time: a 50 ms timer started during loading fired early. It also follows `Engine.time_scale` unless told not to.
- **Typed arrays:** `Packed*Array` values are shared like in JavaScript, also through arguments and fields, and bytes wrap the same way (300 -> 44). There is no `subarray` view on shared memory and no unsigned 16- or 32-bit type.

### Where it goes

- Typings: `typings/js/*.d.ts`, added when `converterOptions.jsLib` is on. `String.length` needs a generated variant of `String.d.ts`.
- Converter: a table by owner and member, asked first in `emitNode` (`expressions.ts`). The prototype is `proto/src/converter/ts-to-gd/js-lib.ts` (100 lines) plus two hooks; see `proto.diff`.
- The call must be found by its declaration, not its name, so a user's own `push` stays untouched.
- `callback-arity.ts` and `promises.ts` keep working on the TypeScript side. `runtime-type.ts` must learn that `_JS.splice` and similar return untyped arrays. The one typed case I ran assigned without an error.
- Output: write `_tstogd/js.gd` through the manifest and remove it when unused. Shared packages need the one copy of the game, or `Map` values from two copies won't pass `is`.
- Source maps: errors inside `js.gd` have no TypeScript line; the next stack frame does.
- GD -> TS: unaffected, it keeps producing Godot's names.

## 3. npm packages

### What stops them

1. **Types.** The converter needs types to choose between `.size()` and `.length()` or an operator. Most packages publish JavaScript plus `.d.ts` files, and those describe only the outside. Of the ones checked, only zod, immer and simplex-noise contain TypeScript source; mitt has it inside its source map.
2. **Number semantics.** Godot refuses `float & int`, and `float % int`; `int / int` truncates. A strict mode must rewrite them (`_JS.i32(x) & 255`, `fmod`, `float(a) / b`).
3. **Truthiness.** An empty array is false in GDScript and true in JavaScript. Every `if (list)` needs care.
4. **Language.** Nested functions, `??`, `?.`, destructuring, spread, `throw`, captured variables and `undefined`. Other reports cover them.
5. **Impossible in GDScript:** `Proxy` on arrays and dictionaries, `new Function` / `eval` of JavaScript, functions with properties, `arguments`, `prototype` changes, and a `this` chosen by the caller.

### Thirteen packages, real published source

Counted with a syntax scan over each entry file and its relative imports (`tools/scan.cjs`).

| Package             | Size                                 | Needs                                               | As GDScript                                   |
| ------------------- | ------------------------------------ | --------------------------------------------------- | --------------------------------------------- |
| simplex-noise 4.0.3 | 500 lines TS                         | `Math`, typed arrays, `x \| 0`, `~~x`               | **converted, unmodified**                     |
| mitt 3.0.1          | 124 lines TS                         | `Map`, `splice`, object methods, `\|\|`             | **converted after about 10 edits**            |
| nanoid 6.0.2        | 129 lines                            | captured variables, `crypto`, `Buffer`, `throw`     | rewrite in 10 lines; `non-secure` is feasible |
| pure-rand 8.4.2     | 81 lines for one generator           | classes, 32-bit math, `>>>`                         | feasible in strict mode, needs types          |
| rbush 4.0.1         | 513 lines JS + quickselect           | `Math`, spread, untyped nodes                       | feasible after adding types by hand           |
| seedrandom 3.0.5    | 115 lines (alea)                     | constructor functions, functions with properties    | no; port the algorithm                        |
| eventemitter3 5.0.4 | 337 lines                            | `prototype`, `arguments`, `this`                    | no                                            |
| date-fns 4.4.0      | `addDays` 4 files, `format` 37 files | `Date`, `Symbol.for`; `format` has 77 regexes       | single UTC functions at best                  |
| bitecs 0.4.0        | 1,132 lines                          | `Symbol` properties, `Set`, buffers; MPL-2.0        | no                                            |
| immer 11.2.26       | 3,838 lines TS                       | `Proxy`, `Reflect`, `WeakMap`; 168 converter errors | **impossible**                                |
| xstate 5.33.5       | 5,382 lines                          | `this`, 19 `try`, 98 spreads, `WeakMap`             | no                                            |
| valibot 1.6.0       | 7,637 lines                          | 422 uses of `this` in object methods                | no                                            |
| zod 4.6.7           | 95 files, 28,754 lines TS            | `defineProperty`, `Proxy`, promises, 119 regexes    | no                                            |

### The two conversions

**simplex-noise:** the published `simplex-noise.ts`, not edited, went through the prototype with "no issues found". 4,500 values in 2D, 3D and 4D equal Node to 12 decimals. One call costs 1.25 µs; Godot's own `FastNoiseLite` costs 0.07 µs, so the package is not worth using.

**mitt:** edits were the default export, `||`, three object methods, `| undefined`, and `slice()` without arguments. The converter still reported two callback-arity type errors, which come from mitt's union of handler types. A sequence with a handler removed during `emit` gave the same log as Node. Godot signals do the same job.

### Verdict

Don't promise "npm support". If strict mode is built, offer it as "shared TypeScript logic": your own rules, math or level code, compiled for the game and used by a Node server. The existing shared-package mechanism (`lib: true`) is the natural place, with a per-package `"semantics": "js"` setting, so game code never changes meaning.

## 4. A JavaScript engine in Godot

### Current state

| Project                                                                  | Engine                                  | Godot 4.8                                                                                              | State                                                                                                                           |
| ------------------------------------------------------------------------ | --------------------------------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| [GodotJS](https://github.com/godotjs/GodotJS)                            | V8, QuickJS-ng, JavaScriptCore, browser | no release: latest is [1.1.0-beta1 for 4.6.1](https://github.com/godotjs/GodotJS/releases), 2026-04-21 | last commit 2026-06-10; on [2026-12-22](https://github.com/godotjs/GodotJS/issues/236) a member said there will be new releases |
| [wszgrcy/GodotJS](https://github.com/wszgrcy/GodotJS/releases/tag/1.5.1) | Node with V8                            | yes, 1.5.1, 2026-12-16                                                                                 | a fork with custom engine builds                                                                                                |
| [godot-js-runtime](https://github.com/portwatcher/vue-godot/releases)    | QuickJS-ng                              | yes, 0.4.0, 2026-12-23                                                                                 | GDExtension for the official Godot; four releases since 2026-12-15 under this name                                              |
| [godot-quickjs](https://github.com/sttts/godot-quickjs)                  | QuickJS                                 | not stated                                                                                             | minimal: `eval` and `load_file` from GDScript                                                                                   |

GodotJS is an engine module, so it needs its own editor and export templates. Its [docs](https://godotjs.github.io/) mark iOS as not tested for every engine and Android arm64 as tested with V8 only.
An open report from 2026-12-10 describes a [use-after-free in its V8 wrappers](https://github.com/godotjs/GodotJS/issues/235).

### App size

- godot-js-runtime 0.4.0, from the release ZIP: Android arm64 `.so` 7.5 MB, about 1.8 MB compressed. The iOS arm64 static library is 9.5 MB before linking, 2.5 MB compressed.
- GodotJS 4.6.1 release templates, zipped: Android 76 MB with QuickJS-ng and 99 MB with V8; iOS 49 MB with JavaScriptCore or QuickJS-ng and 60 MB with V8. These are whole templates, so only the differences count.

### iOS and Android

- Ordinary iOS apps get no JIT, so every engine interprets there. This comes from secondary sources ([summary](https://github.com/mishka-group/kati/issues/66)); I did not find Apple's own wording.
- [Guideline 2.5.2](https://developer.apple.com/app-store/review/guidelines/) forbids downloading or running code that changes the app's features. A script inside the app bundle is part of the reviewed app.
- Without a JIT, published benchmarks put QuickJS last, 1.1 to 2.7 times slower than JavaScriptCore's interpreter ([Ibex](https://ibex.expo.dev/), [Just](https://github.com/jbachand/Just), [older gist](https://gist.github.com/Huxpro/f16b0a51e06e463a7d31d452b3da90e8)). Two of those sources promote their own engine, and none measured an iPhone.
- Android allows a JIT, so V8 is fast there, at the size above.

### Calls across the boundary

From the author's own [benchmark of godot-js-runtime](https://github.com/portwatcher/vue-godot/pull/46) (2026-12-15, macOS arm64, release library):

| Call                                            | Time       |
| ----------------------------------------------- | ---------- |
| GDScript/Godot -> a JavaScript function         | 180 ns     |
| JavaScript -> a method with a number / a string | 46 / 79 ns |
| `node.name`                                     | 210 ns     |
| `new Vector3(...)` and reading `.x`             | 334 ns     |

A few hundred calls per frame are cheap. Gameplay that touches vectors all the time is not. Arrays and dictionaries cross as wrappers or as deep copies.

### Combining both

Yes, technically. Keep gameplay as GDScript and run one bundled package behind a narrow interface: a `Callable`, with JSON or plain data in and out. It suits rare, heavy calls: rules shared with a server, xstate, a zod check on network data.

- tstogd would need nothing but a typed declaration of the interface and `bundle.js` in the export. A later step could generate both.
- Costs: a second language runtime to debug, a native binary to renew with Godot versions, and a young project with one main maintainer.
- If determinism with a Node server is the goal, an engine gives exact JavaScript numbers. Strict-mode GDScript only gives what its lowerings cover.

**Verdict:** not part of tstogd. Document it as an option for someone with a specific package.

## 5. Order of work

1. JSON: warning, then `gd.json<T>()` (M).
2. Hints for about 60 known JS names, and the "coming from JavaScript" table in SYNTAX.md and the guide (S).
3. `gd.sort_stable` or similar for Godot-style code (S).
4. The opt-in layer: names, `Math`, `console`, `Object.*`, `Map`/`Set` (1-2 weeks), then regex literals (M).
5. Strict packages only with a concrete use, after the language work in the other areas (L).

## 6. Not verified

- I did not run any embedded engine. godot-js-runtime is a native binary from a small third-party project, so I only inspected the ZIP.
- Nothing ran on a phone or in an exported game.
- `Set`, `WeakMap`, `a.length = n`, `matchAll`, `replace` with a regex, and `Date` parsing are designs only.
- The JS name hints and the removal of an unused `js.gd` are not prototyped.
- The prototype passes its own cases only. I did not run the tstogd test suite on it.
- Once, `tstogd convert` ended with a libuv assertion (`src\win\async.c, line 76`) after printing its results. It did not come back.

## Files

In `research/stdlib-npm/`: `rt/` (runtime library, comparisons with Node: `node gen.mjs`, then `cases.gd`; `node re_gen.mjs`, then `re.gd`), `proto/` and `proto.diff` (converter prototype, `TSTOGD_JS=strict` for number rules), `today/` (silent traps), `alias/` (mixed styles), `npm1/` (simplex-noise), `npm2/` (mitt), `npm3/` (immer errors), `tools/scan.cjs`.
