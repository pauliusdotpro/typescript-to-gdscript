extends SceneTree
const PR = preload("res://proof.gd")
class Cap extends Logger:
	var errs := []
	func _log_error(_f, _fl, _l, c, r, _e, _t, _bt) -> void: errs.append(r if r != "" else c)
var cap := Cap.new()
class Tr:
	static var alive := 0
	func _init(): alive += 1
	func _notification(w): if w == NOTIFICATION_PREDELETE: alive -= 1
# weak variant: the generator body never holds the Gen across a yield
class GenW extends RefCounted:
	signal _resume(sent)
	var value; var _state := 0; var done := false; var _fn: Callable
	func _init(fn): _fn = fn
	static func _drive(fn: Callable, w: WeakRef):
		await fn.call(w)
		var g = w.get_ref()
		if g: g.done = true
	func next(sent = null) -> bool:
		if done: return false
		if _state == 0:
			_state = 1
			_drive(_fn, weakref(self))
		else: _resume.emit(sent)
		return not done
	func _iter_init(_a): return next()
	func _iter_next(_a): return next()
	func _iter_get(_a): return value
static func give(w: WeakRef, v) -> Signal:
	var g = w.get_ref()
	g.value = v
	return g._resume
func gw(tr): return GenW.new(func(_g):
	var i := 0
	while true:
		await give(_g, i)
		if tr: i += 1)
func gs(tr): return PR.Gen.new(func(_g):
	var i := 0
	while true:
		await _g.give(i)
		if _g.closing: return
		if tr: i += 1)
func weak():
	var s := 0
	for x in gw(Tr.new()):
		s += x
		if x == 3: break
	return s
func strong(close: bool):
	var s := 0
	var it = gs(Tr.new())
	for x in it:
		s += x
		if x == 3: break
	if close: it.close()
	return s
func b_strong(n):
	var it = gs(self)
	for x in it:
		if x == n: break
	it.close()
func b_weak(n):
	for x in gw(self):
		if x == n: break
# iter protocol called through Variant
class Cnt:
	var n: int
	func _init(n_): n = n_
	func _iter_init(a): a[0] = 0; return n > 0
	func _iter_next(a): a[0] += 1; return a[0] < n
	func _iter_get(a): return a
signal hit(n)
func boom(n): 
	if n < 0:
		PR.X.err = PR.JsError.new("boom %d" % n)
		return 0
	return n
func handler(n):
	boom(n)
	if PR.X.err != null: return
func innocent():
	var t = boom(1)
	if PR.X.err != null: return "WRONGLY aborted by a stale exception"
	return "ok"
func _init(): process_frame.connect(go, CONNECT_ONE_SHOT)
func go():
	OS.add_logger(cap)
	print("weak ", weak(), " alive ", Tr.alive)
	print("strong+close ", strong(true), " alive ", Tr.alive)
	print("strong no close ", strong(false), " alive ", Tr.alive); 
	for b in ["b_strong", "b_weak"]:
		var t := Time.get_ticks_usec(); call(b, 100000); print(b, " ", (Time.get_ticks_usec() - t) / 1000.0, " ms/100k")
	var o := []
	for a in Cnt.new(2):
		for b in Cnt.new(2): o.append([a, b])
	print("iter proto nested ", o)
	var c := Cnt.new(3); o = []
	for a in c:
		for b in c: o.append([a, b])
	print("iter proto same object nested ", o.size())
	hit.connect(handler); hit.emit(-1)
	print("stale: ", innocent()); PR.X.take()
	# throw inside engine callbacks
	var calls := []
	var r = [3, 1, 2].filter(func(x): calls.append(x); boom(-x); return true)
	print("filter keeps calling: ", calls, " ", r, " ", PR.X.take().message)
	calls = []
	var arr := [3, 1, 2]
	arr.sort_custom(func(a, b):
		if PR.X.err != null: return false
		calls.append(1)
		boom(-1)
		if PR.X.err != null: return false
		return a < b)
	print("sort_custom ", calls.size(), " ", PR.X.take().message, " ", cap.errs)
	print("bt ", Engine.capture_script_backtraces()[0].get_frame_count())
	cap.errs.clear()
	# async via Callable in one expression
	var ac: Callable = func(x):
		await process_frame
		return x + 1
	print("await call ", await ac.call(4), " ", cap.errs)
	# const switch patterns
	const E = {A = 1}
	var f1 = null
	f1 = func(n): return 1 if n <= 1 else n * f1.call(n - 1)
	print("lambda self null: ", f1.call(3), " ", cap.errs)
	quit()
