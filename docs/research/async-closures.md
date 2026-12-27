# Async, closures and functions

Tested with Godot 4.8 stable (editor build; where noted also an exported Windows release build), tstogd 52460e2, Node 24, Bun 1.5.
"Converter prototype" means a changed copy of the converter emitted the code. "By hand" means I wrote the GDScript that the
converter would have to emit, ran it, and compared it with the TypeScript.

Effort: S under a day, M days, L weeks.

## Summary

| Feature                                                            | Today                                                                         | Verdict                                              | Effort             | Tested in Godot          |
| ------------------------------------------------------------------ | ----------------------------------------------------------------------------- | ---------------------------------------------------- | ------------------ | ------------------------ |
| Local written after or inside a lambda that captures it            | **silently wrong**, 15 of 19 cases                                            | **do it, on by default**; converter error until then | M (error: S)       | yes, converter prototype |
| Loop variables, parameters, nested lambdas                         | reads fine, writes **silently wrong**                                         | same feature                                         | -                  | yes, converter prototype |
| Lambda that calls itself, mutual recursion                         | Godot refuses; `let f; f = ...` **silently wrong**                            | do it without a box, a box leaks                     | M                  | yes, by hand             |
| `list.map(async ...)`, then `await` per element, or `for await`    | **silently hangs**                                                            | error now, promises later                            | S / L              | yes                      |
| Storing, passing, returning an unawaited call                      | converter error                                                               | do it with a runtime class                           | L                  | yes, by hand             |
| `Promise<T>` as a type                                             | documented as an error, but **not reported**, and typed wrongly in the output | fix now, support with promises                       | S / L              | yes                      |
| `new Promise`, `.then`, `Promise.all`, `race`, `any`, `allSettled` | error                                                                         | do it with promises                                  | L in total         | yes, by hand             |
| `.catch`, `reject`                                                 | error                                                                         | only together with `throw` (control-flow area)       | -                  | no                       |
| `.finally`                                                         | error                                                                         | cheap once promises exist                            | S                  | no                       |
| `connect((_n) => this.coroutine())`                                | converter error                                                               | do it first: drop the `return`                       | S                  | shape only               |
| `setTimeout`, `setInterval`, `clear...`, `queueMicrotask`          | TS error                                                                      | do it, tiny runtime file                             | S                  | yes, by hand             |
| Async generators                                                   | converter error                                                               | not now; feasible                                    | M after generators | yes, by hand             |
| Cancellation                                                       | nothing                                                                       | `race` with a stop promise; no forced cancel         | -                  | yes, by hand             |
| Killing a coroutine from outside                                   | -                                                                             | **impossible**: GDScript has no handle for it        | -                  | -                        |
| Callback that takes fewer arguments                                | converter error                                                               | do it: pad the lambda, or `.unbind(n)`               | S-M                | yes, by hand             |
| Optional and default parameters in lambdas                         | fine                                                                          | nothing                                              | -                  | yes                      |
| Lambdas in field initializers, `this` in lambdas                   | fine                                                                          | document the leak on `RefCounted`                    | S                  | yes                      |
| `function` expressions                                             | fine; its own name is lost, then Godot refuses                                | with recursion                                       | -                  | yes                      |
| `this` in a `function` expression                                  | TS error (TS2683)                                                             | keep                                                 | -                  | yes                      |
| `.bind`, `.call`                                                   | Godot's meaning; JS usage is an error                                         | keep, improve the message                            | S                  | yes                      |
| `.apply`                                                           | TS error                                                                      | not worth it, `callv` exists                         | -                  | no                       |
| `connect` / `disconnect` with `this.method`                        | fine                                                                          | nothing                                              | -                  | yes                      |

## Decision: should capture boxing be the default?

**Yes. Until it exists, make it a converter error.** Reasons:

- The current result is wrong with no message from TypeScript, the converter or Godot. The project already treats other silent
  differences (`in` on arrays, value `||`) as errors.
- It costs nothing where it isn't needed. In seven converted Godot projects (two large ones: Pixelorama and an open RPG; 366 lines
  containing `=>`), the prototype boxed **one** variable in one file. All other `.gd` files came out identical.
- Of the converter's 140 `ts-to-gd` tests, 139 passed unchanged. The one that differs writes `total += 1` in a lambda, i.e. it is the trap itself.
- The output stays readable: `count[0] += 1`.

It does bend "write like GDScript". A GDScript user would write the same array by hand, though; it is the usual workaround.

**Stopgap, under a day.** Godot has a warning for part of this, `CONFUSABLE_CAPTURE_REASSIGNMENT`. tstogd does not show it. With
`gdscript/warnings/confusable_capture_reassignment=2` under `[debug]` in `project.godot` it arrives as a `[GD:error]` at the right
`.ts` line. The owner can switch that on today. It found 11 of the 15 wrong cases. It misses writes _outside_ the lambda and
`v.x = 9` on a captured `Vector2`. The analysis in the prototype finds all 15, so an error based on it is better.

## 1. Closures

### Today

`async-closures/clos/src/captures.ts` has 19 cases. `convert` reports "no issues found". Compared with Bun, 15 differ:

```ts
let count: int = 0;
const add = () => {
  count += 1;
};
add();
add();
print(count); // TS 2, Godot 0

let n: int = 1;
const f = () => n;
n = 2;
print(f()); // TS 2, Godot 1: written outside the lambda, no Godot warning either

let total: int = 0;
list.map((x) => {
  total += x;
  return x;
}); // TS 6, Godot 0

let got: int = 0;
this.shout.connect((n) => {
  got += n;
}); // TS 9, Godot 0
```

A counter inside a lambda also restarts at every call (TS 1, 2, 3; Godot 1, 1, 1).
Correct today: `for...of` and `for (let i...)` variables that are only read, and locals that are complete before the lambda is made.

### Lowering

A captured local that needs it becomes an array with one element. The lambda copies the reference, so both sides share the value.

```gdscript
var count: Array[int] = [0]
var add = func():
	count[0] += 1

func param_written(p: int = 5):         # parameter, and the variable of a for...of
	var p_box: Array[int] = [p]

var i: Array[int] = [0]                 # C-style for, only when i is written in the body or in a lambda
while i[0] < 6:
	fs.append(func(): return i[0])
	i[0] += 1
	i = [i[0]]                          # each round has its own variable; also before every `continue`
	i[0] += 1

var id: Array[int] = [0]                # used in its own initializer
id[0] = GdTimers.set_interval(func(): GdTimers.clear(id[0]), 20)
```

### When a box is needed

A copy is as good as the variable if nothing is written after the copy was taken. So a captured local needs a box when

1. a lambda writes it, or
2. a write in the declaring function can run after the lambda is made: it ends later in the text, or both are in a loop that keeps the
   variable from round to round. Different branches of one `if` or `switch` don't count. The step of a C-style `for` doesn't count
   either, because it writes the variable of the next round.
3. the lambda is in the variable's own initializer or above its declaration.

`v.x = 1` on a value type counts as a write to `v`. That is the only question for the type checker. Scopes come from the syntax, which
matters because every checker question crosses a process boundary in TypeScript 7. Conversion time did not visibly change.

### Proof

The prototype gives the same output as Bun in all 32 cases (`captures.ts`, `hard.ts`, `recursion.ts`): two lambdas sharing a variable,
independent counters, nested lambdas, parameters, per-iteration loop variables with `continue`, shadowing, float, object and array
types, locals without initializer, shorthand `{ a }`, signals and array methods.

### Cost

2 million iterations, best of 3, nanoseconds, loop overhead (2.5) included:

|                                                     | Debug           | Release         |
| --------------------------------------------------- | --------------- | --------------- |
| `x += 1`, typed local                               | 6.5             | 5.2             |
| **`x[0] += 1`, `Array[int]`**                       | **17.9**        | **14.2**        |
| `x[0] += 1`, untyped array                          | 22.7            | 19.6            |
| `self.field += 1`                                   | 27.0            | 27.4            |
| small class with a typed field                      | 27.0            | 27.4            |
| dictionary                                          | 36.5            | 37.1            |
| create an `Array[int]` box / a class box / a lambda | 116 / 431 / 179 | 100 / 363 / 158 |

A typed array is the fastest box, and faster than the field that SYNTAX.md recommends instead.

### Where it goes

- New `captures.ts` (299 lines in the prototype), used where names are emitted: `expressions.ts` (identifiers), `statements.ts`
  (declarations, `for`, `for...of`, function start), `lambda.ts` (a one-line lambda with a boxed parameter needs a block body),
  `emitted-type.ts`. Full change: `async-closures/proto.diff`.
- Typed collections: GDScript has no `Array[Array[int]]`, so `let xs: int[]` goes into an untyped box. `targetPlace` must then say that
  Godot can't type a literal written there. Otherwise `xs = [1, 2]` loses its element type and fails later. Done in the prototype.
- Source maps: the extra lines take the position of the declaration.
- Still to do: names (`p_box`, `xs_value`) must go through `local-names.ts`; `gd.match` bindings; an error for `gd.eval` text that
  mentions a boxed name; accessor bodies. I did not test these four.
- **GD -> TS migration is affected.** GDScript that relies on the copy changes meaning once it is TypeScript with boxes. Where the
  same rule says "box", the migration should write `const x2 = x` before the lambda. In the seven projects that is one place, and
  there I don't expect a difference.

Risk: a missed case stays as wrong as today; an unneeded box is only slower. In the debugger the variable shows as `[3]`.

### Recursion: no box

A lambda that is in the box it captures keeps itself alive. Confirmed: anything it captured is never freed. Passing the lambda to itself
gives the right result, no leak, and it still works with `disconnect`:

```gdscript
var fact_rec = func(n, fact_rec): return 1 if n < 2 else n * fact_rec.call(n - 1, fact_rec)
var fact = fact_rec.bind(fact_rec)
```

`bind` appends, so this does not fit optional or rest parameters. The control-flow area proposes lifting such functions to methods, which
also gives mutual recursion; I agree with that. The prototype still uses a leaking box here.

### Lambdas and freed objects

- A lambda that uses `this` belongs to that object. When the node is freed, its connections disappear and `is_valid()` is false.
- A lambda that captures a node but not `this` stays connected. It then runs with `null` in place of the node, plus an engine error.
- `on_hit = () => this.x` in a **`RefCounted`** class, or connecting such a lambda to its own signal, **leaks the object**. The first form
  is ordinary TypeScript. Nodes are not affected, they are freed explicitly. Worth a note in the caveats, or a warning.

### Functions

- **Fewer arguments.** The expected type is known (`callback-arity.ts` computes it). Emit `func(_a):` for a lambda written in place and
  `.unbind(n)` for anything else. `few.unbind(1)` connects, compares equal and disconnects correctly. A stored function in an untyped
  place stays unknown. This is the most common thing a TypeScript programmer runs into.
- **`.bind`.** Godot appends arguments and has no `this`. `this.two.bind(this, 1)` is a TypeScript error; `this.zero.bind(this)` on a
  function without parameters is a converter error, whose text talks about unused parameters. Add: "`bind` takes no `this` here".
- `this.method` equals itself by content and with `is_same`. A lambda equals only itself, as in JavaScript.

## 2. Async

### Silently wrong today

**a) Hangs forever.** No error from any tool:

```ts
const list = [2, 1].map(async (k) => await this.work(k)); // work(k) waits 0.1 * k seconds
for (const p of list) print(await p);
print('done'); // Node: 20, 10, done.   Godot: 20, then nothing, ever
```

`map` returns raw `GDScriptFunctionState` objects. Awaiting one that already finished never returns. `for await` over the same list hangs too.
The converter only checks calls whose own type is `Promise`, and this one is `Promise<int>[]`.

**b) `Promise<T>` annotations are not reported.** The docs call them errors. `resolvesToBuiltinAwaitable` in `promises.ts` looks for a
file named `lib.*`, but the project config made by `init` uses `noLib`, where `Promise` comes from `globals.d.ts`. The test for this check
runs without `noLib`, so it passes. The output is wrong as well: `jobs: Promise<int>[]` becomes `Array[int]`, `q: Promise<int>` becomes `q: int`.

**c) A `RefCounted` object does not survive its own coroutine.** After `new Loader().load_all(tree)` the code behind the first `await` never
runs, because nothing holds the object. JavaScript finishes it. This is Godot's behaviour
([#81210](https://github.com/godotengine/godot/issues/81210)); it is not in the caveats.

**d) `any` and `Callable`.** `const q = c.call(1)` on a coroutine stops with an error in debug. In release it silently returns the state object.

### Fix first (S each)

1. Report `Promise<T>` with `noLib`, and test it with the real config.
2. Report a function that returns a promise where the declared parameter returns a type parameter or `unknown` (`map`), and `for await`
   over promises. `for await` over signals is fine.
3. `connect((_n) => this.work())` is an error today, although nobody wants the value. Where the expected return type is `void`, emit the
   call without `return`.

### A promise only where one is needed

`await this.work()` stays as it is, so existing output does not change. A small class, `GdPromise`, appears only when a promise is kept.
A promise costs about 2.5 us to make, against 0.09 us for a direct `await` (release: 1.9 and 0.05).

Rules for the converter:

1. A function whose **declared** return type is `Promise<T>` is a coroutine in GDScript, `async` or not. In a function that isn't `async`,
   `return p` becomes `return await p.wait()`. Overrides and function types then all agree.
2. Everything else of type `Promise` (variable, field, parameter, element, the result of a generic like `list[0]`) is a `GdPromise`.
3. A coroutine call used as a value: `GdPromise.run(func(_s): _s.resolve(await self.work(1)))`.
4. `await` on a value: `await p.wait()`; if it may also be a plain value: `await GdPromise.of(x)`.
5. A lambda returning a promise into a place declared with a type parameter (`map`) returns a `GdPromise`.

```gdscript
var p = GdPromise.run(func(_s): _s.resolve(await self.work(1)))          # const p = this.work(1)
var all = await GdPromise.all([3, 1, 2].map(func(k):                     # await Promise.all([3,1,2].map((k) => this.work(k)))
	return GdPromise.run(func(_s): _s.resolve(await self.work(k))))).wait()
```

A lambda works inside conditions, short-circuits and field initializers without extra statements.

### The class

`async-closures/gd/gd_promise.gd`, 146 lines: `run`, `create` (`new Promise`), `resolved`, `wait`, `of`, `then`, `all`, `all_settled`, `race`.
Three points that took experiments:

- **`wait()` is not a coroutine.** It returns the value, or a signal that brings it. `await` accepts both. If `wait()` were a coroutine, each
  waiter for a promise that never settles would leak.
- **"Abandoned" is a third state.** The object that can settle the promise lives in the job's coroutine. When the node is freed or nobody
  keeps `resolve`, that object dies and the promise knows it can't settle. Waiters end, as they do in plain Godot; `race` goes on with the
  others; `allSettled` reports `rejected`. Without this, a `Promise.all` over enemies hangs and leaks when one of them is freed.
- **Internals are static functions**, because of (c) above.

64 of 65 checks pass, in debug and in release: a coroutine that finishes at once, several waiters in order, waiting again after it settled, node freed
while waiting (`free` and `queue_free`), scene change, signals with two arguments (an array, as in Godot), array values, `resolve` with a
promise, second `resolve` ignored, `resolve` never called, and object counts before and after.
The failing check: waiting for the coroutine of **another** node that is freed leaves 3 objects behind. Plain Godot leaves about 2 per
coroutine in the same situation ([#99383](https://github.com/godotengine/godot/issues/99383),
[#120998](https://github.com/godotengine/godot/issues/120998)), so the class can't avoid it.

`lower.gd` is a class with cached loading, `all`, `race`, `then`, conditions, a boxed capture and `for await`, translated by hand with the
rules above. Its output equals Bun's. **The converter does not emit any of this yet.**

### Differences from JavaScript that stay

- An `async` function that doesn't really wait continues at once. `a(); f(); c()` with `async f() { await null; b(); }` gives a, **b, c**; JavaScript
  gives a, c, b. `.then` on a settled promise also runs at once. TypeScriptToLua does the same
  ([Promise.ts](https://github.com/TypeScriptToLua/TypeScriptToLua/blob/master/src/lualib/Promise.ts)). Copying JavaScript's order would put
  every `await` through `call_deferred`; not worth it.
- After its node is freed, a coroutine does not continue. For games that is the better behaviour.
- `Promise.any` equals `race` as long as nothing rejects.
- `reject` and `.catch` need the `throw` design from the control-flow area. Until then leave them out of the typings.

### Timers

`gd_timers.gd`, 35 lines. `setTimeout` uses `create_timer(ms / 1000.0, false)`, so it stops while the game is paused; that is a decision
for the owner. Interval, clearing, clearing from inside the callback and a freed target were tested. `queueMicrotask(f)` is
`f.call_deferred()`; nested ones ran before a 0 ms timeout, the order Node gives. A timer runs at the next frame at the earliest.

### Async generators

`gd_async_iter.gd`, 44 lines: `yield v` is `await it.give(v)`, the loop is `while await it.next()`. Waiting and immediate `yield`s gave the right
order. Leaving the loop early leaks 5 objects unless a `close()` is emitted for `break` and `return`; I did not write that. Share the class
with normal generators from the control-flow area.

### Cancellation

Nothing can stop a GDScript coroutine from outside. `Promise.race([work, stop])` lets the waiter go on, while the work runs to its end. For
real cancellation the coroutine checks a flag after each `await`. roblox-ts can close the thread
([docs](https://eryn.io/roblox-lua-promise/docs/Tour/)); GDScript offers nothing like it.

### Effort, places, risk

L, two to three weeks with tests. `promises.ts` (from checks to rules 1-5), `expressions.ts` (`await`), `lambda.ts`, `statements.ts` (`return`,
`for await`), `common` type mapping (`Promise<T>` -> `GdPromise`), typings (`PromiseConstructor`, without `reject`), and shipping a runtime file.
GD -> TS is not affected, except for hand-written code that uses `GdPromise`.
Main risk: rules 1 and 5 depend on the declared, not the inferred type. `any` in between loses it; `GdPromise.of` catches some of that.

## How others do it

- **Godot:** capture by reference is discussed in [proposal 8558](https://github.com/godotengine/godot-proposals/issues/8558); lifetime is the
  objection. A promise type is asked for in [5510](https://github.com/godotengine/godot-proposals/issues/5510), `all` / `any` in
  [13597](https://github.com/godotengine/godot-proposals/issues/13597). Neither is in 4.8. If `all` arrives, the class can shrink.
- **TypeScriptToLua, roblox-ts:** Lua shares captured variables, so they need no boxes. Both ship a promise library, and there every
  `async` function returns a promise. I advise against that here: it would make each `await` slower and change all existing output.
- **[godot-nesink](https://github.com/folt-a/godot-nesink)** is an addon with `all`, `race`, `any` and cancellation. I did not try it.

## Suggested order

1. The three async fixes and the capture error (each S). They turn every silent case here except (c) and (d) into a message.
2. Capture boxing (M) and callback padding (S-M).
3. Recursion, with the control-flow area (M).
4. Timers (S), once a runtime file is accepted.
5. Promises (L), async generators after that.

## Not verified

- Android and iOS. The release run was the Windows template.
- Emission of promises, timers, generators, callback padding and leak-free recursion by the converter.
- Boxing together with `gd.match`, `gd.eval` and accessor bodies; name clashes of `p_box`.
- How often real TypeScript game code needs boxes. The seven projects were converted from GDScript, where nobody relies on sharing, so
  code written in TypeScript will need more.
- Threads.

## Files (`async-closures/`)

`today/`, `misc/`, `silent/`: what the current converter does. `clos/`: the 19 cases today. `closp/`: all 32 through the prototype.
`proto/`: the changed converter (run with Bun), `proto.diff`. `gd/`: runtime classes, `p2.gd` (promise checks), `lower.gd`, `t1.gd` (timers,
order, leaks), `clos.gd` (leaks, freed objects), `rec.gd`, `bench.gd`. `rel/`: release build. `node/`: the JavaScript side. `env.sh`: commands.
