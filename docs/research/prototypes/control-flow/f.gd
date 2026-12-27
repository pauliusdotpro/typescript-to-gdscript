extends SceneTree
class Tr:
	static var alive := 0
	func _init(): alive += 1
	func _notification(w): if w == NOTIFICATION_PREDELETE: alive -= 1
class Gen extends RefCounted:
	signal _resume(sent)
	var value; var result; var done := false; var closing := false
	var _body: Callable
	func _init(body: Callable): _body = body
	func next(sent = null) -> bool:
		if _body.is_valid() and not done:
			var body := _body
			_body = Callable()
			body.call(weakref(self))
		elif not done: _resume.emit(sent)
		return not done
	func close() -> void:
		if _body.is_valid(): done = true
		elif not done:
			closing = true
			_resume.emit(null)
	func _iter_init(_a) -> bool: return next()
	func _iter_next(_a) -> bool: return next()
	func _iter_get(_a): return value
	static func give(g: WeakRef, v) -> Signal:
		var gen: Gen = g.get_ref()
		gen.value = v
		return gen._resume
	static func finish(g: WeakRef, r = null) -> void:
		var gen: Gen = g.get_ref()
		gen.done = true
		gen.value = null
		gen.result = r
var tag := "me"
func count(n: int, tr) -> Gen: return Gen.new(func(_g):
	var i := 0
	while i < n:
		await Gen.give(_g, i)
		if tr: i += 1
	Gen.finish(_g, tag))
func brk(): 
	for x in count(100, Tr.new()):
		if x == 3: return x
func full():
	var s := 0
	for x in count(100, Tr.new()): s += x
	return s
func manual():
	var g = count(3, Tr.new()); g.next(); g.next(); return g.value
func b(n):
	for x in count(n, self): pass
# time slicing: one step per frame, node kept alive
func slice():
	var g = count(3, Tr.new()); var o := []
	while g.next():
		o.append(g.value)
		await process_frame
	return [o, g.result]
# recursion depth
func deep(n): return 0 if n == 0 else 1 + deep(n - 1)
# class with TS Symbol.iterator -> _iter_* forwarding
class Bag:
	var items := [1, 2]
	func iterator() -> Gen:
		var me = self
		return Gen.new(func(_g):
			for x in me.items: await Gen.give(_g, x)
			Gen.finish(_g))
	func _iter_init(it): it[0] = iterator(); return it[0].next()
	func _iter_next(it): return it[0].next()
	func _iter_get(it): return it.value
class ThrowInLambda:
	static func run():
		var x := 1
		for _try in 1:
			for i in 2:
				x += 1
		return x
func unused(): 
	for _try in 1:
		return 1
func typed_end() -> int:
	for _try in 1:
		return 1
	return [][0]
func _init(): process_frame.connect(go, CONNECT_ONE_SHOT)
func go():
	print("brk ", brk(), " alive ", Tr.alive)
	print("full ", full(), " alive ", Tr.alive)
	print("manual ", manual(), " alive ", Tr.alive)
	print("slice ", await slice(), " alive ", Tr.alive)
	var o := []; var bag := Bag.new()
	for x in bag:
		for y in bag: o.append([x, y])
	print("bag ", o)
	var t := Time.get_ticks_usec(); b(100000); print("gen 100k ", (Time.get_ticks_usec() - t) / 1000.0, " ms")
	print("deep ", deep(900), " ", typed_end())
	quit()
