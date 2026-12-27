# Expressions: what GDScript lacks, and one mechanism for all of it

Tested against tstogd 52460e2 and Godot 4.8 stable. I built the design in a copy of the converter
(`expressions/converter`, diff in `expressions/prototype.patch`: 24 files, +1531 / -267 lines), so "tested" below means
TypeScript converted by the prototype and run in Godot, unless it says otherwise.

| Feature                                                                                                      | Today                                              | Verdict                                    | Effort               | Tested in Godot                           |
| ------------------------------------------------------------------------------------------------------------ | -------------------------------------------------- | ------------------------------------------ | -------------------- | ----------------------------------------- |
| **Evaluation order: calls run their arguments before the receiver** (`a().f(b())`, chains run right to left) | **silently wrong, not documented**                 | **do it first**                            | M, with the facility | yes                                       |
| **Evaluation order: a field read next to a call that changes it** (`this.n + this.bump()`)                   | **silently wrong** (documented for operators only) | **do it first**                            | same work            | yes                                       |
| `a[i()] = v()`, `this.n += f()`                                                                              | **silently wrong** (documented)                    | do it                                      | same work            | yes                                       |
| The shared facility ("prelude")                                                                              | -                                                  | do it, everything here needs it            | M (4-5 days)         | yes                                       |
| `a?.b`, `a?.[i]`, `a?.()`                                                                                    | converter error                                    | do it                                      | S-M on top           | yes                                       |
| `??`                                                                                                         | converter error                                    | do it                                      | S on top             | yes                                       |
| `??=`, `\|\|=`, `&&=`                                                                                        | converter error                                    | do it                                      | S on top             | yes                                       |
| `\|\|` / `&&` giving a value                                                                                 | converter type-error                               | do it                                      | S on top             | yes                                       |
| `a = b = c`, `(x = f())`, `x++` as a value                                                                   | converter error                                    | do it                                      | S-M on top           | yes                                       |
| Comma operator, also in `for (;; i++, j--)`                                                                  | converter error                                    | do it                                      | S                    | yes                                       |
| `>>>`, `>>>=`                                                                                                | converter error                                    | do it for ints, 32-bit like JavaScript     | S                    | yes, ints only                            |
| `void x`                                                                                                     | converter error                                    | do it                                      | S                    | yes                                       |
| `typeof x`                                                                                                   | "Unsupported expression"                           | do it                                      | S                    | yes                                       |
| `delete d.x`                                                                                                 | "Unsupported expression"                           | do it for dictionaries, error for the rest | S                    | yes (`delete a?.b`: only parsed by Godot) |
| `x === null` where `x` may be `undefined`                                                                    | **silently wrong**                                 | new converter error                        | S                    | today's result only                       |
| `if (list)` / `list ? a : b` with an empty array                                                             | silently different (documented)                    | owner's decision                           | S                    | value forms only                          |

Total: about 2-3 weeks including tests and docs. The prototype is a working draft of the hard part.

## Things to know first

### 1. GDScript runs a call's arguments before what is in front of the dot

Nobody listed this. It hits ordinary code:

```ts
this.add(this.next_id()).add(this.next_id()).add(this.next_id()); // TS: 1 2 3    Godot: 3 2 1
this.me('receiver ').tag(this.tag('argument ')); // TS: receiver first, Godot: argument first
```

It converts today without a message (`expressions/proj3`). Same in a release export. Known upstream:
[godot#78334](https://github.com/godotengine/godot/issues/78334). SYNTAX.md and caveats.md should say it now, whatever is decided.

### 2. What GDScript does with each form (measured, `lab/facts.gd`, `lab/facts2.gd`)

| Form                                                                                        | Order in GDScript                                                                                       |
| ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `a op b`, `f(a, b)`, `[a, b]`, `{k: v}`, `a()[i()]`, ternary                                | left to right, as in TypeScript                                                                         |
| ...but a **local or a script field without getter** in it                                   | read last, when the operator or call runs. So `f(self.n, self.bump(), self.n)` passes the new `n` twice |
| `obj.x`, native properties, static vars, properties with a getter, `str(self.n)`, `-self.n` | read in their turn                                                                                      |
| `recv().m(arg())`                                                                           | arg, then recv                                                                                          |
| `base()[i()] = v()`                                                                         | base, value, index                                                                                      |
| `self.n += f()`                                                                             | `f()` first, then reads `n`                                                                             |

### 3. A freed object _is_ `== null` in 4.8

The task says it is not. Tested with typed and untyped variables, in the editor build and in a release export: `freed == null` is
`true` and `freed != null` is `false`. The engine compares the validated object
([variant_op.h](https://github.com/godotengine/godot/blob/master/core/variant/variant_op.h)).
`is_same(freed, null)` is `false`, `typeof` still gives Object.

So `this.target?.hp` and `this.target ?? other` skip a freed target by themselves. No `is_instance_valid` is needed. A node after
`queue_free()` but before the end of the frame still counts as there.

One trap: `var t: Node = <untyped freed value>` is a runtime error ("Trying to assign invalid previously freed instance").
**Temporaries must therefore have no type.** That costs nothing measurable (32 ns against 30 ns).

### 4. How often it matters

- 600 random programs using only what tstogd accepts today, full of calls with side effects: **about 85% gave another result** in Godot than
  in Node (340, 335 and 343 of 400 runs). The prototype: 0. These programs are dense on purpose; this shows the size of the hole, not the odds in a game.
- 32 real projects (Godot demos, Open RPG, Pixelorama; 440 files, 60,762 lines): the prototype rewrites 245 statements (0.4%).

## The mechanism

### Options compared

| Option                                               | Correct?                                      | Speed (`self.o?.v`, net of the loop) | Use                                 |
| ---------------------------------------------------- | --------------------------------------------- | ------------------------------------ | ----------------------------------- |
| Plain ternary `self.o.v if self.o != null else null` | only if the operand can be read twice         | 27 ns                                | a local, a plain field, a temporary |
| Hoisted temporary + ternary or `if`                  | yes, if the rules below are kept              | 32 ns                                | the general case                    |
| Helper function `nn(a, b)`                           | no: runs `b` always                           | 81 ns                                | not used                            |
| Lambda called in place                               | assignments to outer locals are lost (tested) | 190-235 ns                           | only where no statement can stand   |

Both close relatives do the same. TypeScriptToLua has
[`transformInPrecedingStatementScope`](https://github.com/TypeScriptToLua/TypeScriptToLua/blob/master/src/transformation/utils/preceding-statements.ts) and
[`transformOrderedExpressions`](https://github.com/TypeScriptToLua/TypeScriptToLua/blob/master/src/transformation/visitors/expression-list.ts).
roblox-ts has [`ensureTransformOrder`](https://github.com/roblox-ts/roblox-ts/blob/master/src/TSTransformer/util/ensureTransformOrder.ts), which
walks the operands from last to first with effect summaries, because Luau has the same late reads. Mine works the same way.
GDScript itself won't get the operators soon: [#1321](https://github.com/godotengine/godot-proposals/issues/1321) (`??`) and
[#1902](https://github.com/godotengine/godot-proposals/issues/1902) (`?.`) are open with nobody on them.

### The idea

An emitted expression is text that has not run yet. What must run before it goes into the current **prelude**.
`emitter.writeLine` writes the prelude above the line. So every statement emitter that exists works unchanged:
`return a() ?? b` needs no code in the `return` case.

Three rules carry the correctness:

1. **Several operands** go through `emitOrdered`. A later operand's prelude runs before the earlier operands' text, so an earlier one is kept in a
   variable when it could tell the difference.
2. **Conditional or repeated** code (`??`, `&&`, `?:`, a loop test) takes its prelude with `capture` and puts it in the right place.
3. **An expression is emitted once.** Emitting it twice would hoist twice.

### Interface (`prelude.ts`, 135 lines)

```ts
capture<T>(t, emit: () => T): [T, Prelude]        // run emit, take the statements it needs
append(t, prelude)                                // put them (back) in front
precede(t, node, text)                            // add one line, mapped to node
precedeBlock(t, node, header, body: Prelude)      // add `if x:` with an indented body
keep(t, node, value: string | null): GdExpr       // `var _name = value`, returns the name; null: declare only
emitOrdered(t, operands: Operand[]): GdExpr[]     // left to right, as TypeScript does
emitChoice(t, node, test, whenTrue, whenFalse)    // ternary, or if/else when a side has a prelude
emitClosed(t, node): string                       // where no statement can stand: a lambda called in place

interface Operand {
  node: ts.Expression;       // its effects are read off the TypeScript tree
  emit?: () => GdExpr;       // default: t.emitGdExpr(node)
  runsLast?: boolean;        // GDScript runs it after the following ones: a receiver, the last index of a target
  isEager?: boolean;         // read in its turn: str(HERE)
}
```

Also, for other areas:

- `withEmitted(t, operands, emit)` (`operands.ts`): emit the operands in order, then run the existing emitter for the whole node, which finds them
  done. This is why calls, literals and operators needed almost no change: one place, `emitGdExpr`, lists the operands of each node kind.
- `discard(t, expr)` (`assignment.ts`): an expression as a statement. Turns `a?.f()`, `a && f()`, `c ? f() : g()` and `a, b` into `if` / lines.
- `emitAssignment(t, node, wantsValue)`: any assignment, with its value when wanted.
- `effectsOf(t, node)`, `conflict(a, b)`, `isRepeatable(t, node)` (`effects.ts`).
- `t.newLocal(node)`: a free name after the value (`_target`, `_get_node2`), unique within the class member, since a lambda may not reuse an outer name.
- `GdExpr.isKept`: the value is a temporary that nothing changes.

What the others need from it: **destructuring** = `keep` the source, then one `precede` per name. **Spread** = `emitOrdered` over the parts.
**try/catch** and **`yield` as a value** = `keep` the call, `precedeBlock` the check. **`do...while`** = `capture` the test, `append` it at the end of the
body (before each `continue` as well).

### When an operand is kept

`effectsOf` gives what an expression reads and writes: single locals, single field names, `world` (contents of objects), `*` (user code may run).
Two expressions may swap when neither writes what the other touches. `emitOrdered` walks from last to first and keeps an operand if it
conflicts with something that now runs before it. A plain local or field is also kept if a later operand _in the same line_ may write it.

Precision decides how readable the output is. On the 32 projects:

| Rule added                                                                               | Temporaries in 60,762 lines                          |
| ---------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| every engine call may run user code                                                      | 1216                                                 |
| + engine constants and signals never change                                              | 960 (together with a first version of the next rule) |
| + methods Godot marks `const` only read (`get_node`, `get_viewport`)                     | 480                                                  |
| + a field nothing assigns after construction is stable (`this.list.append(this.make())`) | **257**                                              |

- The `const` flag is already parsed (`GodotMethodXml.isConst`) but not stored in the class registry. The prototype reads it from a separate file.
- The last rule looks at the whole project, so the set of assigned member names has to go into the output cache's key. The prototype skips that.
- Still kept without need: `x.append(new Foo())` if `x` is reassigned somewhere, and results next to global functions like `roundi`. Looking into
  the user's own functions would remove more; not worth it at first.

### Where no statement can stand

| Place                                                | Output                                                                        | Tested |
| ---------------------------------------------------- | ----------------------------------------------------------------------------- | ------ |
| `return`, `var`, `for ... in`, `match` subject, `if` | lines above                                                                   | yes    |
| `while` test, C-style `for` test                     | `while true:` / prelude / `if not test: break` / body. `continue` works       | yes    |
| `for` step                                           | at the end and before each `continue`, as today                               | yes    |
| `elif`                                               | `else:` with the prelude and a nested `if`                                    | yes    |
| right side of `&&`, `\|\|`, `??`, `?:`               | `if` block that fills a variable                                              | yes    |
| arrow function with an expression body               | block body                                                                    | yes    |
| field and static field initializer, `@export` too    | `(func(): ... ).call()`                                                       | yes    |
| default parameter (earlier parameters visible)       | same                                                                          | yes    |
| guard of `gd.match`                                  | same                                                                          | yes    |
| namespace `const`                                    | same text, which Godot rejects: a loud error, but the converter should say it | no     |
| `case` label                                         | belongs to the control-flow area (`if` chain); until then a converter error   | no     |

`await` needs nothing special, except that `await a?.f()` must become `await a.f() if a != null else null`: Godot wants `await` right at
the call. The lambda form never meets `await`, since TypeScript forbids it in those places.

## Per feature

### `?.`

The last `?.` splits the chain. The part in front is evaluated once, the rest runs only if it is not null.

```ts
this.target?.queue_free(); // statement
let hp = this.target?.hp ?? 0;
this.find()?.owner?.hit(this.bump());
if (this.target?.visible) {
}
```

```gdscript
if self.target != null:
	self.target.queue_free()
var hp = self.target.hp if self.target != null else 0
var _find = self.find()
var _owner = _find.owner if _find != null else null
if _owner != null:
	_owner.hit(self.bump())
if self.target != null and self.target.visible:
```

- Dictionaries: `p.next?.v` must read `next` with `.get("next")`. Today's "chained access keeps the dot" rule would crash on a missing key;
  one line in `isChainedAccess`.
- `this.cb?.(x)` becomes `.call(x)`. A `T | null` function field is already untyped, so it can be null.
- The result is `T | undefined`, so passing it as an argument hits the existing "may be `undefined`" error. That rule is right. Users write `?? null`,
  which costs nothing in the output.
- `a?.b === null` is the trap, see below.

### `??`, `??=`, `||`, `&&`, `||=`, `&&=`

- `a ?? b` → `a if a != null else b`, `a` kept unless it can be read twice. Where the right side needs statements: `if _a == null:` block.
- `d['k'] ??= 3` → `if d.get("k") == null:` / `d["k"] = 3`. The right side and the setter run only when needed.
- `||` / `&&`: a plain `or` / `and` when both sides are booleans or only truth counts, as today. Otherwise the ternary.
- **Truthiness.** For arrays, dictionaries, vectors and objects the prototype tests `!= null`, because `[] || x` is `[]` in JavaScript. A bare `if (list)` still follows
  GDScript, where `[]` is false. Having both rules side by side is confusing. I'd make conditions follow the type as well, but that changes existing projects:
  **owner's decision**. Left over: `NaN` is true in GDScript.
- Literals get the type of their place through these operators (`const m: int[] = this.maybe ?? [3]`): `destinationOf` in `value-type.ts` has to look through them.
  A whole number behind `??` in a `float` place comes out as `1.0`. `runtime-type.ts` needs the same check; not done.

### Assignments and `++` as values

`a = b = f()` → `b = f()`, `a = b`. `while ((x = this.next()) !== null)` → `while true:` / `x = self.next()` / `if not (x) != null: break`.
`list[i++] = v` → `var _i = i`, `i = _i + 1`, `list[_i] = v`. For a target other than a plain variable the value is kept, not read back, so a setter can't change it.

Not covered: `int` truncation. `x = (this.i = 1.5)` with `i: int` gives 1 in Godot, 1.5 in JavaScript.

Value types: `this.pos.x = ...` must never keep `this.pos` in a variable, since the write would go to a copy. The prototype keeps only the parts below it.

### `>>>`

`(a & 0xFFFFFFFF) >> (n & 31)`, tested with negative numbers. It is 32-bit, while `<<`, `>>` and `|` stay 64-bit, so hash code that relies on
`h | 0` still differs. On a `float` (`number`) Godot refuses `&`; the converter should add `int()`. Not done in the prototype.

### Comma, `void`

Left part as a statement, then the value. `void f()` is `f()` as a statement and `null` as a value.

### `typeof`

- A comparison becomes a type test: `typeof x === 'number'` → `typeof(x) == TYPE_INT or typeof(x) == TYPE_FLOAT`. Not `x is int`: Godot refuses
  to parse that when it knows another type for `x` (tested with a `String`). `x is int or x is float` takes 17 ns, `typeof(x) in [...]` 96 ns.
- As a value: a ternary chain that gives the JavaScript names. Ugly but rare. A shared constant table takes 60 ns and reads better if a runtime file ever exists.
- `null` stands for both `null` and `undefined`: `'object'` if the type has `null`, else `'undefined'`.
- An object or class instance is `'object'`, a `Callable` `'function'`, a `StringName` `'string'`.

### `delete`

`d.erase("x")`, value `true`. Class fields and array elements: converter error. Deleting keys while iterating over the dictionary is fine in JavaScript and an error in Godot; not detectable.

### `=== null` on a value that may be `undefined`

```ts
opt?: Node;                     // never set
this.opt === null               // TypeScript: false (it is undefined)    Godot: true
```

Converts silently today. `?.` will make it common. Add an error: "use `== null`". The same goes for `!== null`. SYNTAX.md already recommends `!=`.

## Proof

- **Differential fuzzing** (`expressions/fuzz`): random programs mixing all features above except `await`, run in Node and in Godot, comparing every side effect in order.
  The final version: 0 differences in 4,300 runs. It found several bugs in earlier versions, and the receiver order.
- **Hand-written cases** (`proj2`, `proj4`): `await` in operands and loop tests, freed objects, value types, setters, statics, signals, lambdas, field initializers, defaults, guards.
- **Existing tests** in the copy (converter, diagnostics, precedence, source maps, statement bodies): 259 pass, 12 fail. All 12 expect one of the errors this removes.
- **Real projects**: five checked with Godot, same number of errors as with today's converter.
- **Source maps**: a runtime error in a hoisted line maps to its TypeScript line. The two tested positions were right.
- Converter time on Pixelorama: 10.3-10.6 s against 9.7 s.

## Where it goes

- New: `prelude.ts`, `effects.ts`, `operands.ts`, `optional-chain.ts`, `value-operators.ts`. Rewritten: `assignment.ts`.
- Changed: `emitter.ts` (prelude, `writeLine`, a check that none is left over), `expressions.ts` (`emitGdExpr`), `binary-expression.ts`, `statements.ts` (`if`, `while`, `for`),
  `lambda.ts`, `calls.ts`, `property-access.ts`, `parameters.ts`, `class-members.ts`, `gd-getset.ts`, `gd-match.ts`, `value-type.ts`.
- Class registry: add the `const` methods. Typings and GD → TS: no change. The language server uses the same converter.
- Docs: Restrictions, caveats, SYNTAX.md lose most of these entries.

**Steps:** (1) facility + evaluation order, (2) `?.` and `??`, (3) the rest. Step 1 alone fixes the silent bugs.

## Risks

- **A forgotten place.** A new emitter that joins operands itself, or writes a conditional part without `capture`, is wrong without an error. Keep the fuzzer as a test.
- **Diffs in existing projects**: 0.4% of lines, once.
- **Effects are a judgement.** Godot's `const` is trusted, except for `call`, `callv`, `emit`, `get`. A `const` engine method that runs script code in some other way would be missed.
- **It bends "write like GDScript"**: `a?.b?.c ?? d` becomes three lines with temporaries. The common forms stay readable.
- Prototype shortcuts: messages, comments inside hoisted parts, indentation of multi-line dictionaries in hoisted blocks (valid, but ugly).

## Not verified

Overridden accessors in subclasses, `super` in chains, shared packages, watch mode with the cache, iOS/Android builds (the release check was Windows).
I did not look at Haxe or GodotJS (it runs a JavaScript engine, so the problem doesn't arise).
