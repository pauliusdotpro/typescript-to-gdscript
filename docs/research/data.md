# Area `data`: destructuring, spread, iteration, object literals, undefined, engine values

Tested with Godot 4.8-stable (6b1d9928d), REPO commit 52460e2, Bun 1.5. Effort: S under a day, M days, L weeks.

**How it was tested.** I built a converter prototype in `research/data/proto/src` (new file `bindings.ts`, about 470 lines, plus small edits, see `prototype.patch`). The same TypeScript ran in JavaScript and, converted, in Godot, through the project's own runtime harness. "Prototype" below means that. "By hand" means GDScript I wrote and ran myself. The project's runtime suite on the prototype gives 653 pass and 18 fail. All 18 are cases that assert "this must be reported" for something the prototype now supports, so nothing else changed.

## Summary

| Feature                                                     | Today                                                     | Verdict                                                                  | Effort                             | Tested in Godot      |
| ----------------------------------------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------ | ---------------------------------- | -------------------- |
| Array and object destructuring in `let`/`const`             | converter error                                           | do it                                                                    | M (3-5 days for all destructuring) | yes, prototype       |
| Nested, renamed, defaults, holes, rest                      | converter error                                           | do it                                                                    | in the above                       | yes, prototype       |
| Destructured parameters (methods, constructors, lambdas)    | converter error                                           | do it                                                                    | in the above                       | yes, prototype       |
| Destructured setter parameter, `gd.getset` setter           | only Godot reports it (undeclared names)                  | do it                                                                    | S                                  | today's result only  |
| Destructuring in `for...of` and in a `for (;;)` initializer | converter error                                           | do it                                                                    | in the above                       | yes, prototype       |
| Swap and assignment patterns as a statement                 | converter error                                           | do it                                                                    | in the above                       | yes, prototype       |
| Assignment pattern used as a value                          | converter error                                           | needs hoisting                                                           | S on top of it                     | no                   |
| Destructured namespace or module constants                  | converter error                                           | not worth it                                                             | -                                  | today's result only  |
| Array spread `[...a, x]`                                    | converter error                                           | do it                                                                    | S-M                                | yes, prototype       |
| Object spread `{ ...a, x }`                                 | converter error                                           | do it for dictionaries, error for class instances and engine values      | S-M                                | yes, prototype       |
| Call spread `f(...args)`, `new X(...args)`                  | converter error                                           | do it, but **not** with `Callable.callv`                                 | M                                  | yes, prototype       |
| Spread into `super()`, `super.m()`, `Vector2()`             | converter error                                           | only for a tuple of known length, otherwise impossible                   | S                                  | yes, prototype       |
| Method in an object literal, no `this`                      | converter error                                           | do it                                                                    | S                                  | yes, prototype       |
| Method in an object literal that uses `this`                | converter error                                           | not worth it (leaks memory), keep the error                              | -                                  | leak shown by hand   |
| **`this` in a `function` expression**                       | **silently wrong**                                        | fix: report it                                                           | S                                  | yes                  |
| Getter or setter in an object literal                       | converter error                                           | impossible on a Dictionary                                               | -                                  | reasoning only       |
| Computed keys                                               | fine; a duplicate constant key is a Godot parse error     | leave                                                                    | -                                  | yes                  |
| **`o.key = v` on a dictionary**                             | **silently stores a `StringName` key**                    | fix: write `o["key"] = v`                                                | S                                  | yes; the fix by hand |
| **Receiver evaluated after the arguments**                  | **silently wrong order**                                  | fix with hoisting                                                        | M, in the hoisting area            | yes                  |
| `for...in` over a dictionary with string keys               | converter error                                           | do it                                                                    | S                                  | yes, prototype       |
| `for...in` over an array, class instance or number keys     | converter error                                           | keep the error                                                           | -                                  | -                    |
| `for (x of list)` with an existing variable or field        | converter error                                           | do it                                                                    | S                                  | yes, prototype       |
| Iterating, spreading, destructuring a string                | TypeScript error, works in Godot                          | do it (one line in the typings)                                          | S                                  | yes, prototype       |
| Iterating a dictionary directly                             | TypeScript error                                          | keep the error (JavaScript throws too)                                   | -                                  | yes                  |
| `entries()`                                                 | TypeScript error                                          | do it as `gd.entries(d)` / `gd.enumerate(a)`                             | S-M                                | by hand              |
| `Map` / `Set`                                               | TypeScript error                                          | leave to a library area; the iteration part is ready                     | M                                  | parts by hand        |
| Tuples                                                      | fine, except reading an absent optional element           | fix that read                                                            | S                                  | yes; the fix by hand |
| `x in array`                                                | converter error                                           | keep it                                                                  | -                                  | yes                  |
| **`x in y` with `y: any` holding an array**                 | **silently checks for an element**                        | warn                                                                     | S                                  | yes                  |
| `undefined` as a value or type                              | converter error                                           | do it, with an error where `null` is possible too                        | S-M                                | yes, prototype       |
| Engine value where `{ x: float }` is expected               | converter error in most places, runtime error in the rest | do it, by reading required properties with a dot (a decision, see below) | S-M                                | yes, prototype       |

## Silently wrong today

All of these convert with exit code 0. The first three and `callv` were also run through the released CLI (`research/data/cli`).

### 1. The receiver of a call runs after its arguments

```ts
this.start().add(this.next()).add(this.next()).v; // start() sets i = 10, next() returns ++i
```

JavaScript: `11,12,`. Godot: `2,1,`. GDScript evaluates the arguments first, then the object the method is called on. In a chain the whole order is reversed. It also affects `f()(g())`, and `dict()[key()]` where the converter turns that into `.get()`. Plain `a()[b()]`, binary operators, argument lists and literals run left to right. The caveats page doesn't mention this case.

Fix: when the receiver and an argument both have side effects, put the receiver in a temporary. This needs the hoisting facility.

### 2. A dictionary written with a dot gets `StringName` keys

```ts
const d: Record<string, int> = {};
d.zed = 1;
d['alpha'] = 2;
d.mid = 3;
const keys = d.keys();
keys.sort(); // JavaScript: alpha, mid, zed. Godot: mid, zed, alpha
```

`d.zed = 1` on an untyped Dictionary creates the key `&"zed"`. Lookups treat it like `"zed"`, so it goes unnoticed, but:

- sorting is wrong: all `StringName`s come first, and among themselves they are not in alphabetical order
- `gd.is(key, String)` is false and `d.keys() == other.keys()` is false
- `key > 'a'` and iterating the key fail at runtime

An existing key keeps its type, and a typed `Dictionary[String, int]` converts it. Fix in `assignment.ts` / `property-access.ts`: emit `d["zed"] = 1` for a write to a plain object type. That also works on class instances and on `Vector2` (run by hand), and is no slower.

### 3. `this` in a `function` expression is the script

```ts
const o = {
  n: 5,
  go: function () {
    return this.n;
  },
};
o.go(); // JavaScript: 5. Godot: the script's own n, or null
```

Fix in `emitNode` (`expressions.ts`): report `this` when the nearest function that isn't an arrow is a function expression or an object literal method.

### 4. `Callable.callv` hides every call error

`f.callv([1, 2])` with the wrong number or type of arguments doesn't call `f`, prints nothing, and returns `null` (or `0` for `-> int`). `f.call(1, 2)` does report it. This is a known engine problem: [godot#99009](https://github.com/godotengine/godot/issues/99009), [#103804](https://github.com/godotengine/godot/issues/103804), fix proposed in [PR 120289](https://github.com/godotengine/godot/pull/120289), still open. It matters for call spread below, and for anyone writing `callv` by hand.

### 5. `0 in list` where `list: any` holds an array

The check for arrays needs a static type. With `any`, GDScript looks for the element `0` and JavaScript for the index `0`.

### Smaller ones, reported at runtime only

- `const t: [int, string?] = [1]; t[1]` becomes `t.get(1)`, which is an out-of-bounds error on an Array.
- An engine value gets past the object-type check when it is inside a variable (`const o = { pos: Vector2(1, 2) }; f(o)`, `const list: Vector2[]`), comes from a method reference or a callback parameter, from `await`, or from a property (`Node2D` passed for `{ position: { x } }`). Reading it then fails with "Nonexistent function 'get' in base 'Vector2'".

## What GDScript 4.8 has natively

- No destructuring, no spread in calls, arrays or dictionaries, no `for k, v in`. All are parse errors.
- `match` patterns can bind (`[var a, var b, ..]`), but only inside the branch.
- Rest parameters work, in lambdas too. `...r: Array[int]` is refused, so a rest parameter is always an untyped Array.
- `callv` / `bindv` work on methods, lambdas, static functions, `X.new`, `signal.emit`, and global functions (`maxi`, `print`, `str`, `range`). They don't exist for `super.m`, `Vector2`, `int`, or static functions of value types.
- `d.get.callv(...)` on a Dictionary looks up a key named `get`. Use `Callable.create(d, "get")`.
- Array destructuring is proposed in [godot-proposals#2135](https://github.com/godotengine/godot-proposals/issues/2135) and typed tuples in [#2944](https://github.com/godotengine/godot-proposals/issues/2944). Both are open.

## Destructuring

### Lowering

Rule: a pattern is a list of ordinary reads. Each one is emitted exactly as the converter already emits that read, so the source's type decides the form.

| Source type                          | `{ x }`                                         | `[a]`    | `...rest`                                    |
| ------------------------------------ | ----------------------------------------------- | -------- | -------------------------------------------- |
| object type, `Record`, `Dictionary`  | `src.get("x")`                                  | -        | `src.duplicate()` then `erase` per taken key |
| class instance, `this`, a class name | `src.x`                                         | -        | error                                        |
| `Vector2`, `Color`, ...              | `src.x`                                         | -        | error                                        |
| array, tuple, `Packed*Array`         | `src[0]` for `{ 0: a }`                         | `src[0]` | `src.slice(n)`, keeps the element type       |
| string                               | -                                               | `src[0]` | `Array(src.substr(n).split("", false))`      |
| `any`                                | `src.x`; `src.get("x")` when there is a default | `src[0]` | object rest: error                           |

```ts
const { p: { q = 3 } = {} } = this.load();
const [first, second = 5, ...others] = list;
```

```gdscript
var _from1 = self.load()
var _part2 = _from1.get("p")
if _part2 == null:
	_part2 = {}
var q = _part2.get("q")
if q == null:
	q = 3
var first = list[0]
var second = list[1] if list.size() > 1 else 5
var others = list.slice(2)
```

- **Runs once, in order.** The source goes into a temporary unless it is `this` or a local that the pattern doesn't assign. Computed keys get a temporary when a rest needs them again.
- **Literal on the right.** `const [a, b] = [f(), g()]` becomes two plain declarations.
- **Swap.** `[a, b] = [b, a]` puts each right-hand value in a temporary, then assigns in order. Index expressions in the targets run after the right side, as in JavaScript. This costs 19 ns against 126 ns when going through an array.
- **Defaults** are an `if` after the read, so they stay lazy and may contain `await`. A setter target runs once, with the final value.
- **Parameters** become `_arg0`, and the reads are the first lines of the body. An arrow with an expression body becomes a block lambda, which the emitter's `reserveBlock` already allows everywhere, field initializers included.
- **`for...of`** becomes `for _each1 in list:` with the reads as first lines. `continue` and captured variables work.

### Defaults and `null`

JavaScript applies a default for `undefined` only, and GDScript has just `null`. The property's type decides:

| Property type                  | Emit                                               |
| ------------------------------ | -------------------------------------------------- |
| may be `undefined`, not `null` | `if x == null` (exact)                             |
| may be `null`, not `undefined` | no default: it could never apply                   |
| both                           | converter error, since the two can't be told apart |
| array element                  | check `size()`, so an existing `null` stays        |
| index signature                | `if x == null`                                     |

### No hoisting needed, except

Declarations, parameters, loops and assignment statements are already statements. Only a pattern used as a value (`r = ([a, b] = [b, a])`, `while (([a, b] = next()))`) needs the facility.

### Cases to report

- A parameter default that uses a name from an earlier pattern: `f({ a }, b = a)`. Today's prototype leaves this to Godot, which rejects the undeclared name.
- Object rest from a class instance or an engine value.
- `const [a, b] = list` with a list that is too short stops with Godot's out-of-bounds error, like `list[1]` does today. JavaScript gives `undefined`.

### Where it goes

- New `bindings.ts`, called from `statements.ts` (variables, `for...of`, expression statements), `lambda.ts`, `class-members.ts` (functions, constructor, accessor pair) and `gd-getset.ts`.
- `local-names.ts`: names in patterns have to take part in the renaming of shadowed locals.
- `access-rewrite.ts`: `isAssignmentTarget` must recognise targets inside a pattern, or `[o.x] = [1]` emits `o.get("x") = 1`.
- **Type tracking, the part that is easy to miss.** Four places work out types from declarations and assignments and don't know patterns:
  - `value-type.ts` (`typeOfDeclaration`, `typeOfPlace`): without it `const { a = 1 }: { a?: float } = {}; a / 2` silently gives `0`. The prototype has this fix (15 lines).
  - `runtime-type.ts` (`assignmentsTo`): without it `let l = [1]; [l] = [this.q]; this.q = l` is reported wrongly. Seen in the prototype and not fixed there.
  - `float-slot.ts` (`isAssigned`) looks for `name =` only.
  - A rest into a typed variable, `[h, ...this.r] = [1, 2, 3]`, needs `Array(..., TYPE_INT, "", null)`. The prototype fails at runtime here.
- Checker calls: `getTypeAtLocation(pattern)`, `getPropertyOfType`, `getTypeOfSymbolAtLocation`, `getIndexInfoOfType`. All are available through TypeScript 7's API and worked.
- Source maps: every emitted line maps to its element of the pattern (checked). No typings change, no effect on GD to TS.

**Risk:** low once the four type-tracking places are done. **Readability:** good; one line per name.

## Spread

### Arrays

`[0, ...a, 9, ...b]` becomes `[0] + a + [9] + b`. This runs left to right and always makes a new array.

- `Packed*Array` needs `Array(p)`, because `Array + PackedInt32Array` is a runtime error. A string needs `Array(s.split("", false))`; without `false` the empty string gives `[""]`.
- **Element types.** Two arrays of the same type joined with `+` stay typed, any other mix is untyped. So `[...a]` goes out as `[] + a`, which is untyped like every literal without a written type. Otherwise `const b: (int | string)[] = [...a]; b.append('x')` would fail at runtime.
- For a typed place, wrap it: `var c: Array[int] = Array(a + [3], TYPE_INT, "", null)`. `withCollectionType` does this already once it stops treating a spread as a plain literal. It also turns `int[]` into `float[]`, and makes `[...tuple]` the short way to pass a tuple as `int[]`.
- If the first segment is a spread and a later one has a call, start with `[]`, so the array is copied before the call can change it.
- Cost: 230 ns for three elements, 350 ns with the type. `duplicate()` plus `append` takes 155 ns, but needs a statement.

### Objects

`{ a: 1, ...b, c: 3 }` becomes `{"a": 1}.merged(b, true).merged({"c": 3}, true)`. Key order, overriding and shallow copying match JavaScript.

- Always start from a literal. `typed.merged({"y": "s"}, true)` on a `Dictionary[String, int]` drops the new key with an error, `{}.merged(typed, true)` doesn't.
- `...(cond ? { a: 1 } : {})` works. A source that may be `null` goes out as `x if x != null else {}`, which needs hoisting unless `x` is a plain name.
- **Order.** Because of the receiver problem above, this chain runs its parts from right to left. When two or more parts have side effects it needs hoisting:
  ```gdscript
  var _o1 = {"a": f()}
  _o1.merge(g(), true)
  _o1["c"] = h()
  ```
  The prototype gets this order wrong; the statement form above was run by hand and is right (with `_o1.c`, which leaves a `StringName` key, hence `["c"]` here).
- A class instance or engine value is an error. An instance that arrives through an object type (`f(o: { hp: int })` called with a `Player`) can't be seen by the converter, and Godot reports it at runtime.
- Cost: 730 ns for two merges, against 270 ns for `duplicate()` plus a write. Fine for occasional use, not for thousands per frame.

### Calls

| Callee                                                            | Emit                                                           |
| ----------------------------------------------------------------- | -------------------------------------------------------------- |
| method of an object                                               | `self.callv("f", [x] + rest)`                                  |
| stored function, lambda, static or global function, `signal.emit` | `f.bindv([x] + rest).call()`                                   |
| `new X(...a)`                                                     | `X.new.bindv(a).call()`                                        |
| `super(...a)`, `super.m(...a)`, `Vector2(...a)`                   | `super(a[0], a[1])`, for a tuple of known length in a variable |
| `f(...[a, b])`                                                    | `f(a, b)`                                                      |

`Object.callv` and `bindv(...).call()` both report a wrong number or type of arguments; `f.callv()` doesn't, so don't use it. `await` works with both. Costs per call: direct 83 ns, `Object.callv` 130 ns, `bindv().call()` 360 ns.

`super(...args)` with an open-ended rest is **impossible**: Godot has no `Callable` for a parent's method (`super.m.callv` is a parse error). A method of a built-in Dictionary can't be spread into either; report it.

**Where:** `calls.ts` (before the arguments are emitted), `expressions.ts` (`new`, array and object literals), `typed-collection.ts`. No GD to TS change.

## Object literals

- **Methods without `this`** are an arrow in other words: `{ twice(n) { return n * 2; } }` becomes `{"twice": func(n): ...}`. `callable-call.ts` must treat a method declared in an object literal as a stored function, or the call goes out without `.call()`.
- **Methods with `this`** would need the lambda to hold the dictionary that holds the lambda. That is a reference cycle, and I confirmed that Godot never frees it. Passing the object as a hidden first argument doesn't work either, because a call can't tell such a method from an ordinary `Callable`. Keep the error and point to a class.
- **Getters and setters** are impossible on a Dictionary, which has no hook for reads or writes. An inner class could do it, but then `keys()`, `in`, spread and `==` stop working on the value. TypeScriptToLua and roblox-ts reject them as well.
- **Computed keys** work, in the right order. `{ a: 1, [k]: 2 }` with `const k = 'a'` is a Godot parse error, which is rare and visible.

## Iteration

- **`for (x of list)`** becomes `for _each1 in list:` with `x = _each1` as first line. Fields and patterns work, and `x` keeps its value after `break`.
- **`for...in`** becomes `for k in d.keys():`. Not `for k in d:`, because erasing a key in that loop ends it early. Two differences for the docs:
  - JavaScript visits number-like keys first, in ascending order. Godot uses insertion order.
  - JavaScript skips a key deleted during the loop. Add `if not d.has(k): continue` when the body erases.
  - Arrays and number keys stay an error: JavaScript gives `"0"`, `"1"` as strings, so `i + 1` would mean something else.
- **Strings.** `for c in s` is native and goes by code points like JavaScript. Only `[Symbol.iterator](): IterableIterator<string>` is missing in the `String` typings (`typings-overrides`). This also fixes the TypeScript error on migrated GDScript that does it. A `StringName` such as `node.name` can't be iterated; Godot reports it, and `str(node.name)` solves it.
- **`entries()`.** Add `gd.entries(dict)` and `gd.enumerate(array)` and lower them inside `for...of`:
  ```gdscript
  for k in d.keys():
  	var v = d[k]
  ```
  That takes 39 ns per entry, against 271 ns when it builds pairs. Outside a loop: `d.keys().map(func(k): return [k, d[k]])`, which needs `d` in a name.
- **`Map` / `Set`** on a Dictionary would keep insertion order and compare class instances by identity. They would differ in two ways: arrays and dictionaries as keys are compared by content (and can't be found again after they change), and `1` and `1.0` are different keys.

## Tuples and `x in array`

Tuples are untyped Arrays and work, including nested ones and return values. Fix the optional element: `t[1] if t.size() > 1 else null` (needs a name for `t`).

`i in array` could become `i >= 0 and i < a.size()`, but someone coming from GDScript expects an element check, so the error protects them.

## `undefined` and missing keys

Accept `undefined` and emit `null`, with these rules:

- `x === undefined` becomes `x == null`. If the type of `x` allows `null` as well, it is an error.
- `let x: T | undefined`, `return undefined` and `{ a: undefined }` are fine.
- A literal `undefined` as an argument stays an error, because a default would apply in TypeScript.

What stays different: `x === null` is true for a missing value, as the docs already say. A key read through `any` (`const a: any = {}; a.b`) stops with a runtime error instead of giving `undefined`; `a.get('b')` works.

Where: `emitNode`, `checkTypeForUndefined`, `checkUndefinedArguments`.

## Engine values for `{ x: float }`

Today `p.x` on an object type is `p.get("x")`, and a `Vector2` has no `get`. But `p.x` works in GDScript on a Dictionary, an object **and** a `Vector2`. It only fails for a missing key.

**Proposal:** read _required_ properties with a dot and keep `.get()` for optional ones and index signatures. Then the check in `dictionary-keys.ts` has to reject an engine value only if the target type has optional properties. In the prototype (behind `DOT=1`):

- all 27 `ev_*` cases work, the holes listed above included
- `f({ x, y }: { x: float; y: float })` accepts a `Vector2`
- keys called `size`, `keys` or `get` still read correctly
- of the runtime suite, only the case that asserts the old error changes
- a read takes 30 ns instead of 42 ns

**The cost:** a required property that is missing after all, usually in JSON, stops with "Invalid access to property or key" instead of quietly giving `null`. I think that is better, but `access-rewrite.ts` chose `.get()` on purpose so that outdated types never crash. So this is the owner's decision. Without it, extend the check to array elements, nested properties, callbacks and `await`; that is more work and never complete.

Still not possible for engine values: `'x' in p`, `p.keys()`, spread and rest.

## How others do it

- **TypeScriptToLua** lowers patterns to reads with `if x == nil` for defaults, uses helper functions for object rest and spread, allows `for...in` except on arrays, and rejects accessors in object literals ([variable-declaration.ts](https://github.com/TypeScriptToLua/TypeScriptToLua/blob/master/src/transformation/visitors/variable-declaration.ts), [literal.ts](https://github.com/TypeScriptToLua/TypeScriptToLua/blob/master/src/transformation/visitors/literal.ts)). It also moves earlier parts into temporaries when a later part needs statements.
- **roblox-ts** picks the read by the source's type, as proposed here ([createArrayBindingAccessor.ts](https://github.com/roblox-ts/roblox-ts/blob/master/src/TSTransformer/util/binding/createArrayBindingAccessor.ts)). It rejects patterns on `any`, rest and spread of engine types, `for...in`, and getters and setters ([diagnostics.ts](https://github.com/roblox-ts/roblox-ts/blob/master/src/Shared/diagnostics.ts)).

## Suggested order

1. The silent bugs: `this` in function expressions, `["key"]` writes, a doc line on receiver order and `callv` (S).
2. Strings, `for (x of ...)`, `for...in`, object literal methods (S each).
3. Destructuring with the type-tracking changes (M).
4. Spread (M).
5. `undefined`, `gd.entries`, dot reads if the owner agrees.

This bends the rule "write like GDScript", since destructuring and spread have no GDScript form. The output is still what one would write by hand, and it follows one general rule (a pattern is a list of reads).

## Not verified

- Release exports and phones. All timings are from one desktop run with a debug build.
- `noUncheckedIndexedAccess`: array reads would then need the bounds check without a default too.
- Setter and `gd.getset` parameters, `gd.entries`, the optional-tuple fix and the `["key"]` write are not in the prototype.
- `for await` with a pattern: the test was rejected for storing promises in an array, before the pattern mattered.
- The language server and the browser playground with these changes.

## Files

`research/data/`: `probe.ts` with `run-probe.sh` (set `PROTO=1` for the prototype, `DOT=1` for dot reads), cases `c1`-`c6` (today) and `p1`-`p4` (prototype), `gd/*.txt` with `run.sh` (GDScript by hand), `gd/bench.gd`, `cli/` (CLI repro), `prototype.patch` and `proto/`. The prototype's copy of `node_modules` is deleted; `run-probe.sh` uses the repo's.
