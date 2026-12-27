class_name GdTimers
## setTimeout & co. An id is the int of a SceneTreeTimer's callback record; 0 is never one.
static var _next := 1
static var _live := {}

static func set_timeout(cb: Callable, ms: float = 0.0) -> int:
	return _start(cb, ms, false)

static func set_interval(cb: Callable, ms: float = 0.0) -> int:
	return _start(cb, ms, true)

static func clear(id) -> void:
	_live.erase(id)

static func _start(cb: Callable, ms: float, repeat: bool) -> int:
	var id := _next
	_next += 1
	_live[id] = cb
	_arm(id, ms, repeat)
	return id

static func _arm(id: int, ms: float, repeat: bool) -> void:
	var tree := Engine.get_main_loop() as SceneTree
	tree.create_timer(ms / 1000.0, false).timeout.connect(func():
		var cb = _live.get(id)
		if cb == null:
			return
		if repeat:
			_arm(id, ms, true)
		else:
			_live.erase(id)
		if cb.is_valid():
			cb.call()
		else:
			_live.erase(id))
