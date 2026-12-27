class_name GdAsyncIter
extends RefCounted
## `async function*`: the body runs up to its next `yield` when the reader asks.
## The body gets this object: `await it.give(v)` is `yield v`.
signal _ask
signal _answer
var value: Variant
var done := false
var _body: Callable
var _started := false
var _asked := false
var _given := false

func _init(body: Callable) -> void:
	_body = body

## `while await it.next(): var x = it.value`
func next() -> bool:
	if done:
		return false
	_given = false
	_asked = true
	if _started:
		_ask.emit()
	else:
		_started = true
		_run(self, _body)
	if not _given:
		await _answer
	return not done

static func _run(it: GdAsyncIter, body: Callable) -> void:
	await body.call(it)
	it.done = true
	it._given = true
	it._answer.emit()

func give(v) -> Variant:
	value = v
	_given = true
	_asked = false
	_answer.emit()
	# The reader may have run on and asked for the next one already.
	return null if _asked else _ask
