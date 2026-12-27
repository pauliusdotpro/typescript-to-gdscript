extends SceneTree
enum Kind { A, B }
class X:
	static var err = null
	static var expect := 0
	static var reported := []
	static func take():
		var e = err
		err = null
		return e
	static func uncaught():
		if err != null and expect == 0: reported.append(take())
class Hp:
	var v := 1
	func _init(n):
		if n < 0:
			X.err = "bad hp"
			return
		v = n
func ctor(n):
	for _try in 1:
		var h = Hp.new(n)
		if X.err != null: break
		return h.v
	return ["caught", X.take()]
# engine-facing name reports, *__t propagates
func _on_hit__t(n) -> void:
	if n < 0:
		X.err = "neg"
		return
func _on_hit(n) -> void:
	_on_hit__t(n)
	X.uncaught()
signal hit(n)
func pass_cb(cb: Callable, n): # try { cb(n) } catch
	for _try in 1:
		X.expect += 1
		cb.call(n)
		X.expect -= 1
		if X.err != null: break
		return "fine"
	return ["caught", X.take()]
# async
func a_body__t(n):
	await process_frame
	if n < 0:
		X.err = "late"
		return
func a_body(n):
	await a_body__t(n)
	X.uncaught()
func fire(): a_body(-1)
class R:
	var l
	func _init(l_): l = l_
	func dispose(): l.append("close")
func u_async(l): # using in an async function: closed on every exit path before the return
	var r = R.new(l)
	await process_frame
	l.append("body")
	var _ret = 7
	r.dispose()
	return _ret
func dw_await():
	var i := 0
	var _again := true
	while _again or await cond(i):
		_again = false
		i += 1
	return i
func cond(i):
	await process_frame
	return i < 3
static func _lift(n, k): return k if n == 0 else 1 + _lift(n - 1, k)
var fld: Callable = func(n): return _lift(n, 5)
func dflt(a, b = _lift(2, a)): return b
func kind(k: Kind): 
	match k:
		Kind.B: return "B"
	return "none"
func mixed(s):
	match s:
		1, 1.0: return "num"
		"a": return "str"
		null: return "null"
		true: return "true"
	return "none"
func _init(): process_frame.connect(go, CONNECT_ONE_SHOT)
func go():
	print("ctor ", ctor(3), " ", ctor(-1))
	hit.connect(_on_hit); hit.emit(-1)
	print("signal boundary: pending ", X.err, " reported ", X.reported); X.reported.clear()
	print("cb ", pass_cb(_on_hit, 1), " ", pass_cb(_on_hit, -1), " reported ", X.reported)
	fire(); await process_frame; await process_frame
	print("async fire and forget: pending ", X.err, " reported ", X.reported)
	var l := []; var r = await u_async(l); l.append("caller"); print("using async ", r, " ", l)
	print("do while await ", await dw_await())
	print("field lambda ", fld.call(3), " default ", dflt(1))
	var j = JSON.parse_string('{"kind": 1}')
	var k: Kind = j.kind
	print("json enum via typed param ", kind(j.kind), " typed var ", typeof(k) == TYPE_INT)
	print("mixed ", [mixed(1), mixed(1.0), mixed("a"), mixed(&"a"), mixed(null), mixed(true), mixed(false)])
	quit()
