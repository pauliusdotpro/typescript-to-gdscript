# Control flow: what fails today and how to add it

Tested against tstogd 52460e2 with `tstogd_godot` (4.8). The Godot column says whether the **proposed GDScript** was run there.
Nothing was prototyped inside the converter: the lowerings are hand-written GDScript, compared with the same TypeScript in Bun.

| Feature                                                 | Today                              | Verdict                                     | Effort        | Tested in Godot        |
| ------------------------------------------------------- | ---------------------------------- | ------------------------------------------- | ------------- | ---------------------- |
| `switch`: `break` at the end of a case                  | converter error                    | **do it first**                             | S             | yes                    |
| `switch`: whole-number cases on a float subject         | **silently wrong**                 | **do it**                                   | S-M           | yes                    |
| `switch`: non-empty case without `break`                | **silently wrong** (documented)    | do it, with a migration step                | M             | yes                    |
| `switch`: early `break` in a case                       | converter error                    | do it                                       | M             | yes                    |
| `switch`: calls, `a[i]`, dictionary reads as `case`     | Godot refuses                      | do it                                       | S-M           | yes                    |
| `do...while`                                            | converter error                    | do it                                       | S             | yes                    |
| Labels                                                  | converter error                    | do it                                       | M             | yes                    |
| Nested `function`, recursion, named function expression | error; one form **silently wrong** | do it                                       | M-L           | yes                    |
| `var`                                                   | warning, then mostly a Godot error | do it, low priority                         | S-M           | yes                    |
| `static {}`                                             | converter error                    | do it                                       | S             | yes                    |
| Missing / unreachable `return`                          | fine                               | nothing to do, except for the new lowerings | -             | yes                    |
| Custom iterators through `_iter_*`                      | work through `any`, no types       | do it                                       | S-M           | yes                    |
| `[Symbol.iterator]()`                                   | Godot refuses                      | do it with generators                       | M             | yes                    |
| Generators                                              | converter error                    | do it (coroutine + small runtime class)     | L             | yes                    |
| Async generators                                        | converter error                    | not now                                     | L             | no                     |
| `using`                                                 | converter error                    | do it, sync first                           | M             | yes                    |
| `await using`                                           | converter error                    | after `finally`                             | M             | explicit close only    |
| `try` / `finally` without a throw                       | converter error                    | comes with `try`                            | M             | yes                    |
| `throw` / `catch`                                       | converter error                    | **opt-in**, last                            | L (3-5 weeks) | yes                    |
| Catching engine and script runtime errors               | -                                  | **impossible**                              | -             | yes, debug and release |

## Things to know first

### 1. A runtime error does not abort the function in a release build

The task assumed that an engine error aborts the function. That holds in the editor and in debug exports only. I exported a small
project with the official 4.8 Windows release template and compared (`control-flow/rel/main.gd`):

| Code                                                    | Debug                                         | Release                                    |
| ------------------------------------------------------- | --------------------------------------------- | ------------------------------------------ |
| `x.foo` / `x.nope()` / `x.foo = 1` on an untyped `null` | function aborts, returns `null`, error logged | **goes on** with `null`, nothing logged    |
| `[1][5]`                                                | aborts                                        | goes on with `null` (`0` for `Array[int]`) |
| `1 == "a"`                                              | aborts                                        | function returns `null`, nothing logged    |
| `assert(false)`                                         | aborts                                        | **skipped**                                |
| `n.get_name()` with `n: Node` and `null`                | aborts                                        | **crash** (exit 139)                       |
| `1 / 0` on ints                                         | aborts                                        | **process ends** (exit 127)                |

Consequences:

- Nothing can be built on "an error aborts the function". A `Logger` sees script errors in debug, but not in release.
- SYNTAX.md recommends `assert` as a replacement for `throw`. It does nothing in a shipped game. Recommend `push_error` + `return`.
- `return [][0] # never reached` (`function-end.ts`) says it stops the script. In release it returns `null` / `0`. It is harmless
  while the line is truly unreachable, but the comment in the source is wrong.
- Only the Windows template was run. Android and iOS use the same GDScript VM code, so I expect the same, but did not verify it.

### 2. Silently wrong today

None of these gives a diagnostic. Repros: `control-flow/cases1.ts`, `cases2.ts`; run with `node run.mjs cases1.ts`.

```ts
// a) a whole number in a float. TS: 'three', Godot: 'default'
const a: float = 6;
switch (a / 2) {
  case 3:
    return 'three';
  default:
    return 'default';
}

// b) worse: declared int or enum, but it comes from JSON, which only has floats.
//    `d.kind === 1` is true in Godot, the switch takes default.
const d = JSON.parse_string('{"kind": 1}') as { kind: int };
switch (d.kind) {
  case 1:
    return 'one';
  default:
    return 'default';
}

// c) recursion through a reassigned variable. TS: 24, Godot: 0 (the lambda copied the OLD f)
let f: (n: int) => int = (n) => 0;
f = (n: int): int => (n <= 1 ? 1 : n * f(n - 1));
return f(4);

// d) a lambda copies, so later changes are missed. TS: 5, Godot: 1
let x: int = 1;
const g = () => x;
x = 5;
return g();

// e) fallthrough. TS: ['one','two'], Godot: ['one']
switch (k) {
  case 1:
    out.append('one');
  case 2:
    out.append('two');
} // k = 1

// f) dictionaries and arrays match by content. TS: 'none', Godot: 'matched'
const k1 = { a: 1 };
const k2 = { a: 1 };
switch (k1) {
  case k2:
    return 'matched';
}
return 'none';

// g) a switch without cases drops its subject: bump() never runs
switch (this.bump()) {
}
```

a, d and e are in the docs in some form. **b contradicts them**: the advice "switch on an `int` or enum, enums are safe" fails for
saved games and server data. c and d belong to closures (captured variables); f to equality.

## Building blocks shared by several features

**One-pass loop.** `for _once in 1:` runs its body once and gives `break` a target. It needs no closing `break`, unlike `while true`.
Cost: about 9 ns per use (100,000 passes: 8.5 ms against 7.6 ms).

**Jump flag.** A jump that must cross a GDScript loop sets `_jump` and breaks; the code after that loop tests it. `switch`, labels,
`try` and `using` all need the same thing, so build one module (`jumps.ts`) that knows, per `break` / `continue` / `return`,
which emitted loops lie between it and its target. Today `emitForStep` runs before each `continue`; it must move into this module,
because a jump to an outer C-style `for` has to run the outer step.

**Hoister (other agent).** Needed for: calls that may throw inside an expression, `yield` as a value, loop conditions, `case`
expressions that need statements. It must keep left-to-right order and short-circuiting; `try_order` in the proof shows the target shape.

**Runtime file.** Generators, `using` and `throw` need small shared classes. tstogd ships none today. One generated `.gd` file,
preloaded only by scripts that use it, is better than copies per file: `throw` needs one shared slot. This is an owner decision.

**Function end.** `alwaysReturns` in `function-end.ts` must learn the new shapes: Godot does not see that a one-pass loop always
returns ("Not all code paths return a value").

**Source maps.** The emitter maps each line to a node, so generated lines take the position of the `break`, `throw` or `yield`
behind them. Duplicated fallthrough bodies map several lines to one, which `map-trace` handles.

## `switch`

**Trailing `break`.** Drop it when it is the last statement of a case, also inside the case's own block. It is what every TypeScript
programmer writes, and today it is an error. `isSwitchBreak` in `statement-body.ts` finds it; the check goes in `visitStatement`.

**Early `break`.** Two shapes:

```gdscript
# `if (q) break; return 'r1';` -> if / else, when the break ends an `if` directly in the case
if q:
	pass
else:
	return "r1"

# anywhere deeper -> one-pass loop around the match
for _switch in 1:
	match k:
		1:
			if done(): break
			more()
```

Inside the one-pass loop a `continue` of the outer loop needs the jump flag. Use the loop only for a `switch` that needs it.

**Numbers.** `match` takes several patterns, so give a whole number its float twin: `1, 1.0:`, `LIMIT, float(LIMIT):`,
`Kind.B, float(Kind.B):`. All three run in Godot, and constants are accepted inside `float()`.

- Leave the twin out when the subject is _certainly_ an int in GDScript: a local, parameter, field or return that is emitted with an
  `int` or enum hint (Godot converts on assignment; tested with a JSON float), or an engine method that returns int.
- A dictionary read, `any`, `number` / `float` or arithmetic on them gets the twin. So `match self.state:` stays as it is today.
- `emitted-type.ts` and `float-slot.ts` already hold most of this. The docs say the converter can't fix this case; it can.
- Cost: 10.2 ms against 7.6 ms per 100,000 matches.
- GD -> TS: `1, 1.0:` comes back as two stacked cases. Ugly but correct.

**Non-constant cases.** A guard keeps `match` and evaluates the cases lazily and in order, as JavaScript does:

```gdscript
var _on = c.call(2)
match _on:
	_ when _on == c.call(1): ...
	_ when _on == c.call(2): ...
	_: ...
```

Keep plain patterns for literals and constants in the same `switch`. `==` between a number and a string is a runtime error, while a
pattern just doesn't match, so a union subject (`string | int`) needs a type check in the guard. A case that needs hoisted statements
has to become an `if` / `else` chain.

**Fallthrough.** Copy the following bodies up to the first `break` into the branch (`sw_fall`, with `default` in the middle).

- Simple, readable, and the usual fallthrough is short. For long chains, or bodies that declare lambdas, use a flag chain of `if`s.
- **The hard part is compatibility.** Existing tstogd code and GD -> TS output omit `break` on purpose, so changing the meaning at
  once would break every existing `switch`. Order:
  1. accept `break`, and let GD -> TS write it;
  2. report a non-empty case that runs into the next one, with a fix in the editor;
  3. in the next major version, make it fall through.
     The last case, and one that ends in `return` / `continue`, need no `break`.

See also: [TypeScriptToLua](https://github.com/TypeScriptToLua/TypeScriptToLua/blob/master/src/transformation/visitors/switch.ts)
uses a one-pass `repeat ... until true` with an accumulated condition and copies the clauses after a `default` in the middle.
[roblox-ts](https://github.com/roblox-ts/roblox-ts/blob/master/src/TSTransformer/nodes/statements/transformSwitchStatement.ts)
uses a fallthrough flag.

## `do...while`

```gdscript
var _again := true
while _again or i < 9:
	_again = false
	i += 1
	if i == 2: continue      # still tests the condition, as in TypeScript
```

Tested with `continue`, `break`, side effects in the condition and `await` in it. Without a `continue` in the body, the shorter form is
`while true:` with `if not (cond): break` at the end. Goes in `visitStatement` and `local-names.ts`. A condition that needs hoisted
statements uses the second form. Risk: low.

## Labels

```gdscript
while i < 3:                       # outer:
	var _jump := 0
	while j < 3:
		if a: _jump = 2; break     # continue outer
		if b: _jump = 1; break     # break outer
		j += 1
	if _jump == 1: break
	if _jump == 2:
		i += 1                     # the step of the outer for
		continue
```

(One statement per line in real output.) `continue loop` directly inside a `match` is a plain `continue`. A labelled block is a
one-pass loop. Emit the flag only when a loop is crossed. Tested: `label_continue`, `label_while_sw`, `label_block`.
roblox-ts rejects labels. An engine proposal for them is open: [#3780](https://github.com/godotengine/godot-proposals/issues/3780).

## Nested functions and recursion

Today a nested `function` is a converter error, `const f = (n) => ... f(n - 1)` is refused by Godot ("Identifier f not declared"),
and the reassigned form (2c) is silently wrong. Three ways, tested for result and leaks:

| Way                                                         | Result | Leak                                      |
| ----------------------------------------------------------- | ------ | ----------------------------------------- |
| Array box, `fact[0] = func(n): ... fact[0].call(...)`       | right  | **leaks**: box and lambda hold each other |
| Pass the lambda to itself, `func(n, me): ...`               | right  | none                                      |
| **Lift it to a method, captured values as last parameters** | right  | none                                      |

```gdscript
func _run_add(n: int, base): return base if n == 0 else 1 + _run_add(n - 1, base)
func run():
	var add = _run_add.bind(base)     # used as a value: bind() appends, so captures go last
	_run_add(3, base)                 # called directly: no Callable
```

- Lifting gives hoisting and mutual recursion for free (`nested_fn`), works from static methods and from lambdas in field initializers.
- A captured variable that is **assigned** anywhere after the capture needs a box (`count := [0]`, tested in `nested_fn_mut`). That is
  the closures area's job; use its rule. Lift arrows only when they refer to themselves or to a later one.
- `bind` copies at that moment, like a lambda. An optional parameter plus captures needs its default filled in at the call,
  and a rest parameter can't be followed by captures: use the self-passing form there.
- Each mention of `f` with captures makes a new `bind`; `connect` and `disconnect` need the same captured values, or one stored Callable.
- Code: collection in `file-scope.ts` / `class-body.ts`, free variables from the checker, names through `local-names.ts`.
  Effort M without boxes, L with them.

## `var`

`var x` twice, use outside its block and `for (var i of ...)` end in a Godot error today, after a warning. Lowering: when a `var` is
used outside the block it is written in, declare it at the top of the function without a type hint (it starts as `undefined`) and turn
the declaration into an assignment; otherwise treat it as `let`. `for (var k of list)` assigns inside the body. Tested in `var_hoist`.
Useful for pasted code only; keep the warning. roblox-ts rejects `var`.

## `static {}`

Emit one `static func _static_init()`. GDScript runs all static initializers first, then this function, while TypeScript goes from top
to bottom, so static fields written **after** a block must be assigned inside it:

```gdscript
static var a = 1
static var b
static func _static_init():
	a = 5
	b = a + 1
```

Merge several blocks; a hand-written `_static_init` as well is an error. Tested in `static_order`. Local names of the merged blocks need
separate scopes. GD -> TS keeps `static _static_init()`.

## Missing and unreachable returns

Fine today: an exhaustive `switch`, `while (true)`, getters, lambdas, async methods and code after `return` all gave the right result.
The only work is teaching `function-end.ts` the new shapes.

## Iterators

GDScript's `for` calls `_iter_init(state)`, `_iter_next(state)` and `_iter_get(value)`. A class with these methods already converts and
works, but TypeScript only accepts it through `as any`.

1. **Typings (S):** a `gd` base type or helper that adds `[Symbol.iterator]` for a class with the `_iter_*` methods.
2. **`[Symbol.iterator]()` (M):** emit the method as `_iterator()` and add three forwarding methods. The state must live in the array
   Godot passes, not in the object, or nested loops over one object break (tested both ways):

```gdscript
func _iter_init(it): it[0] = _iterator(); return it[0].next()
func _iter_next(it): return it[0].next()
func _iter_get(it): return it.value
```

A hand-written iterator that returns `{ value, done }` works with a `next()` adapter, at one dictionary per step.

## Generators

| Way                    | 100,000 steps | Notes                                                                   |
| ---------------------- | ------------- | ----------------------------------------------------------------------- |
| Eager array            | 5 ms          | wrong for endless generators, early exit and side effects between steps |
| State machine class    | 39 ms         | needs a rewrite of every loop, `try` and local; unreadable output       |
| **Coroutine + signal** | 165 ms        | the body stays as written; 1.7 us per step                              |

```gdscript
func count(n: int) -> Gen: return Gen.new(func(_g):
	var i := 0
	while i < n:
		await Gen.give(_g, i)          # yield i
		i += 1
	Gen.finish(_g))                    # also before every return
```

`Gen` is about 35 lines (`control-flow/lab/f.gd`): `give` stores the value and returns the signal to wait for, `next(sent)` emits it.
The resume is synchronous, so `for x in count(3):` needs no `await`.

- **Works, compared with JavaScript:** endless generators, early `break`, `yield*` with a return value, `next(value)`, recursion,
  `finally` on early exit. Also one step per frame across `await process_frame`, the use that makes generators worth having in a game.
- **Leaks are the trap.** In the obvious version the generator object and its suspended body hold each other, and leaving the loop
  early leaks both. Passing a `WeakRef` is not enough if the body is awaited from another coroutine. The version above, weak and
  with `finish()`, leaked nothing on early exit, full runs and manual use.
- **`finally` and `using` in a generator** need `close()` when a loop is left early, and `if closing: break` after each `yield`.
  Emit this only for generators that contain them (`gen_finally`).
- `yield` inside an expression needs the hoister. `it.next()` returns a bool here, so TypeScript code that reads
  `{ value, done }` needs a rewrite at the call or a slower compatible method.
- `await` on a real signal inside a normal generator is not possible in TypeScript either; async generators need an awaitable `next()`
  and `for await`. Not tested, not now.
- An eager array would be an optimisation for `[...gen()]` only. Don't pick it silently.

Effort L (2-3 weeks): `lambda.ts`, `class-members.ts`, `expressions.ts` (yield), runtime file, typings for `Generator`.
TypeScriptToLua does the same on Lua coroutines
([Generator.ts](https://github.com/TypeScriptToLua/TypeScriptToLua/blob/master/src/lualib/Generator.ts)).

## `using`

GDScript destroys a RefCounted local when its block ends, also on `break`, `continue` and `return`, so a small object can do the closing:

```gdscript
var _using := Using.new()
var a = _using.add(open_a())
if q:
	var _using2 := Using.new(_using)   # keeps the outer list alive until the inner one is closed
	var b = _using2.add(open_b())
	return a.name                      # b is closed, then a
```

`Using` calls `dispose()` in reverse order in `NOTIFICATION_PREDELETE`. Without the link to the outer list the order was wrong on an
early return. It gave JavaScript's results in debug and release, and in debug it even ran after a runtime error.

- **Not in async functions.** There the caller resumes _before_ the locals are destroyed (measured), so `dispose()` runs too late.
  Emit explicit `dispose()` calls before each exit instead, as for `finally`; `await using` needs that form as well.
- Not when a lambda captures the list, and a `dispose()` that throws can't be reported to the caller.
- Typings: `Symbol.dispose` and `Disposable`; emit the method as `dispose()`. Don't map it to `free()` or `queue_free()`.
- The engine proposal for `defer` ([#14106](https://github.com/godotengine/godot-proposals/issues/14106), open) mentions the same trick.

## `throw`, `try`, `catch`, `finally`

### What can never be caught

- Null access, bad index, wrong type, division by zero, a failed `load`: see the table on top. The engine has no unwinding, in debug it
  only logs, in release it goes on or crashes. Godot has [ruled exceptions out](https://github.com/godotengine/godot/issues/3516).
- Engine calls don't throw. `JSON.parse_string`, `FileAccess.open` and requests report errors by value, so the usual reasons for a
  `try` in TypeScript don't exist here. `try { JSON.parse_string(s) } catch` would compile and never catch anything: warn about a
  `try` whose body can't throw.

### Options

| Option                                                  | Assessment                                                                             |
| ------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `throw` only within one function                        | cheap (M) and exact, but rarely useful: you throw to reach a caller                    |
| `throw` -> `push_error` + `return`                      | callers go on with `null`: a different program. Not under the name `throw`             |
| Result types (`{ ok, value }` / `[value, err]`)         | honest and needs no converter work. Changes every return type; 23 ms per 100,000 calls |
| **Pending slot, tested after each call that may throw** | keeps types; 12.2 ms against 8.7 ms per 100,000 calls, about 35 ns each                |

Swift works on the same principle, as far as I know (from memory, no source checked): the caller tests after each throwing call.

### Lowering with a pending slot

```gdscript
var _how := 0; var _ret             # 1 return, 2 break, 3 continue
for _try in 1:
	var _t := load_level(n)
	if X.err != null: break         # after an inner loop: test again
	_how = 1; _ret = _t; break      # return inside try
if X.err != null:
	var e = X.take()
	...                             # catch; in a one-pass loop of its own if there is a finally
var _held = X.take()
...                                 # finally
X.err = _held
if X.err != null: return 0          # goes on to the caller
if _how == 1: return _ret
```

Same results as JavaScript for: return, `break` and `continue` out of `try`, rethrow, a `finally` that overrides, a throw in the middle of
an expression, short-circuiting, throwing constructors, and throws after an `await`.

### Which calls need the test

A project-wide call graph: a function may throw if it has a `throw` outside a `try`, or calls one that may.

- **Virtual calls:** if any override may throw, every call through the base must test. The checker doesn't list overrides, so the
  converter has to build that index over the whole program.
- **Cross-file effect:** adding one `throw` changes the output of callers in other files. `--use-cache` and `watch` need this fact
  in their dependency check, or stale `.gd` files ignore exceptions silently.
- **Unknown callees** (a `Callable` value, hand-written GDScript, `call("name")`): test after calls of function values; anything
  reached by name from outside can't be analysed.

### Callbacks, signals and engine entry points

Without care the slot **stays set** and an unrelated function later aborts for no reason (reproduced: "WRONGLY aborted by a stale
exception"). So each function that may throw and that the engine can call gets two versions:

```gdscript
func _on_hit__t(n): ...             # direct TypeScript calls: passes the error on
func _on_hit(n):                    # the engine's name: signals, virtuals, Callables, RPC
	_on_hit__t(n)
	X.uncaught()                    # push_error and clear, unless a caller has announced a test
```

- A TypeScript caller of a function value wraps the call in `X.expect += 1` / `-= 1`, so a throw through a callback parameter is
  caught, and the same method connected to a signal reports it. Tested both ways, and for a coroutine nobody awaits.
- **A signal handler's throw doesn't reach `emit`.** The other handlers run. This differs from Node's EventEmitter and fits Godot.
- **`map`, `filter`, `sort_custom` don't stop.** Godot keeps calling the function for the remaining elements. A guard at the start of the
  callback (`if X.err != null: return ...`) makes those calls do nothing; tested with `map` and `sort_custom`.
- **Field initializers and default parameters** have no place for a test. Reject calls there that may throw.
- The slot is one static variable, so code in `Thread` and `WorkerThreadPool` must not throw. That can't be proven in every case.

### Error class

`Error` is Godot's enum in the typings, so `new Error('x')` is a type error today. Use a separate class (`gd.Error`, extending
RefCounted, with `message`), let projects subclass it, and make `e` in `catch` `unknown`. `Engine.capture_script_backtraces()` exists
for the stack; I only checked that it returns one in debug.

### Verdict

**Opt-in, last, and only with the rest of this list done.** It is the only item that spreads through code that doesn't use it, needs
whole-program analysis, and fails silently when the analysis misses a caller. 3-5 weeks. Until then: improve the error text with
the result pattern (`return null` or `{ error: '...' }`), and stop recommending `assert`.

How others do it: TypeScriptToLua and roblox-ts use Lua's `pcall`, which GDScript has no equivalent of.
[reflaxe.GDScript](https://github.com/SomeRanDev/reflaxe.GDScript/blob/main/src/gdcompiler/GDCompiler.hx) (Haxe) ignores the `catch`
with a warning and turns `throw` into `assert(false, ...)`, so in a release build a throw does nothing.

## Suggested order

1. `break` at the end of a case, `do...while`, `static {}`, number twins (about a week). Best value for the effort.
2. The jump module: early `break`, labels, non-constant cases; warn on fallthrough and let GD -> TS write `break`.
3. Nested functions and recursion, together with the closures area.
4. Runtime file: iterators, generators, `using`.
5. `throw` behind an option, if still wanted.

## Not verified

- No converter prototype. Efforts are estimates from reading the code.
- Release behaviour on Android and iOS; timings are from one PC, debug build, best of five runs (generator steps: a single run).
- Async generators, `await using` with a `finally`, `yield` in expressions, throws across threads.
- The type check for union subjects in a guarded `case`, the flag chain for long fallthroughs.
- Editor and language-server behaviour for the new diagnostics.

## Files

`control-flow/cases1.ts`, `cases2.ts`, `run.mjs`: 97 small cases through today's converter, Godot and JavaScript.
`control-flow/proof.ts`, `lab/proof.gd`: 23 lowerings; same results in Bun, Godot debug and the release export.
`control-flow/lab/`: `a.gd` (errors, destruction order, recursion), `b.gd` (timings), `c.gd`, `e.gd` (generator leaks, stale slot),
`f.gd` (the final `Gen`), `h.gd` (entry points, async, constructors). Run one with `bash g.sh <file>`.
