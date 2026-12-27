class_name GdPromise
extends RefCounted
## A running coroutine as a value: `await self.work()` never needs one, `var p = self.work()` does.

## Emitted once, with the value.
signal settled(value)

enum { PENDING, DONE, ABANDONED }

var state := PENDING
var value: Variant
var _watchers: Array[GdPromise] = []

## What settles a promise. It lives in the coroutine or the callback that will do so. When that is
## dropped (its node was freed, nobody kept `resolve`), the promise can't settle any more.
class Source:
	var promise: GdPromise

	func _init(p: GdPromise) -> void:
		promise = p

	func resolve(v = null) -> void:
		var p := promise
		promise = null
		if p:
			p._resolve(v)

	func abandon() -> void:
		var p := promise
		promise = null
		if p:
			p._abandon()

	func _notification(what: int) -> void:
		# `self` is gone here already, so no `abandon()`.
		if what == NOTIFICATION_PREDELETE and promise:
			promise._abandon()

## `run(func(s): s.resolve(await self.work()))`. Starts at once, like calling an async function.
## `owner`: the node whose coroutine it is, when that is not `self`.
static func run(job: Callable, owner: Node = null) -> GdPromise:
	var p := GdPromise.new()
	var source := Source.new(p)
	if owner:
		var ref: WeakRef = weakref(source)
		var id := owner.get_instance_id()
		var check := func():
			var node := instance_from_id(id) as Node
			var s: Source = ref.get_ref()
			if s and (not node or node.is_queued_for_deletion()):
				s.abandon()
		owner.tree_exited.connect(func(): check.call_deferred())
	job.call(source)
	return p

## `new Promise((resolve) => ...)`
static func create(executor: Callable) -> GdPromise:
	var p := GdPromise.new()
	var source := Source.new(p)
	executor.call(func(v = null): source.resolve(v))
	return p

static func resolved(v = null) -> GdPromise:
	var p := GdPromise.new()
	p._resolve(v)
	return p

## For `await p.wait()`. Not a coroutine: it gives the value, or a signal that brings it. A coroutine
## that waits for a coroutine that never ends is leaked by Godot, one that waits for a signal is not.
func wait() -> Variant:
	match state:
		DONE:
			return value
		PENDING:
			return settled
	# The caller ends here, like one that waits for a freed node.
	var nobody := Object.new()
	nobody.add_user_signal("never")
	nobody.free.call_deferred()
	return Signal(nobody, "never")

## The same for a value that may be a promise.
static func of(v) -> Variant:
	return v.wait() if v is GdPromise else v

func then(cb: Callable) -> GdPromise:
	return run(_then.bind(self, cb))

static func all(list: Array) -> GdPromise:
	return run(_all.bind(list.duplicate()))

static func all_settled(list: Array) -> GdPromise:
	return run(_all_settled.bind(list.duplicate()))

## Also `Promise.any`: nothing rejects.
static func race(list: Array) -> GdPromise:
	var p := GdPromise.new()
	var source := Source.new(p)
	for x in list:
		_follow(source, x)
	return p

# Static: the coroutine of an object ends when nobody holds the object any more.
static func _then(s: Source, p: GdPromise, cb: Callable) -> void:
	s.resolve(await cb.call(await p.wait()))

# They all run already, so waiting for one after another is enough.
static func _all(s: Source, list: Array) -> void:
	for i in list.size():
		list[i] = await of(list[i])
	s.resolve(list)

static func _all_settled(s: Source, list: Array) -> void:
	for i in list.size():
		var p: GdPromise = list[i] if list[i] is GdPromise else resolved(list[i])
		if p.state == PENDING:
			var watcher := GdPromise.new()
			p._watchers.append(watcher)
			await watcher.wait()
		list[i] = {"status": "fulfilled", "value": p.value} if p.state == DONE \
				else {"status": "rejected", "reason": "abandoned"}
	s.resolve(list)

static func _follow(s: Source, x) -> void:
	s.resolve(await of(x))

func _resolve(v) -> void:
	if v is GdPromise:
		_follow(Source.new(self), v)
		return
	value = v
	state = DONE
	settled.emit(v)
	_wake()

func _abandon() -> void:
	state = ABANDONED
	for c in settled.get_connections():
		settled.disconnect(c.callable)
	_wake()

func _wake() -> void:
	var list := _watchers
	_watchers = []
	for w in list:
		w._resolve(null)
