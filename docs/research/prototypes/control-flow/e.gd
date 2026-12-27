extends SceneTree
class Tr:
	static var alive := 0
	func _init(): alive += 1
	func _notification(w): if w == NOTIFICATION_PREDELETE: alive -= 1
class G extends RefCounted:
	signal _resume(sent)
	var value
	static var alive := 0
	func _init(): alive += 1
	func _notification(w): if w == NOTIFICATION_PREDELETE: alive -= 1
static func give(w: WeakRef, v) -> Signal:
	var g = w.get_ref()
	g.value = v
	return g._resume
func body(w, tr):
	var i := 0
	while true:
		await give(w, i)
		i += 1
func drive(w, tr): await body(w, tr)
func lam(w, tr):
	var f := func(w2):
		var i := 0
		while true:
			await give(w2, i)
			if tr: i += 1
	f.call(w)
func a(n): 
	var g = G.new(); body(weakref(g), Tr.new())
	for k in n: g._resume.emit(null)
func b(n): 
	var g = G.new(); drive(weakref(g), Tr.new())
	for k in n: g._resume.emit(null)
func c(n):
	var g = G.new(); lam(weakref(g), Tr.new())
	for k in n: g._resume.emit(null)
func _init(): process_frame.connect(go, CONNECT_ONE_SHOT)
func go():
	for m in ["a", "b", "c"]:
		for n in [0, 1, 3]:
			G.alive = 0; Tr.alive = 0
			call(m, n); print(m, n, " G ", G.alive, " Tr ", Tr.alive)
	quit()
