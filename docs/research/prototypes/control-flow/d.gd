extends SceneTree
class Tr:
	static var alive := 0
	func _init(): alive += 1
	func _notification(w): if w == NOTIFICATION_PREDELETE: alive -= 1
class Src extends RefCounted:
	signal s
	func _notification(w): if w == NOTIFICATION_PREDELETE: print("  src freed")
func co(w):
	var t = Tr.new()
	await w.get_ref().s
	print("resumed ", t)
func co2(sig: Signal):
	var t = Tr.new()
	await sig
	print("resumed ", t)
func co3(node):
	var t = Tr.new()
	await node.renamed
	print("resumed ", t)
func inner(): 
	var t = Tr.new()
	await process_frame
	return 1
func _init(): process_frame.connect(go, CONNECT_ONE_SHOT)
func t1(): 
	var s = Src.new()
	co(weakref(s))
func t2():
	var s = Src.new()
	co2(s.s)
func go():
	t1(); print("weak src: alive ", Tr.alive); await process_frame; print(" later ", Tr.alive)
	t2(); print("signal arg: alive ", Tr.alive); await process_frame; print(" later ", Tr.alive)
	var n = Node.new(); co3(n); n.free(); print("node freed: alive ", Tr.alive); await process_frame; print(" later ", Tr.alive)
	inner(); await process_frame; await process_frame; print("finished normally: alive ", Tr.alive)
	quit()
