class_name MyClass
extends Node2D

class Item extends RefCounted:
	var tags: Array[String] = []

# `range()` and `map()` make arrays without a runtime type
var ids: Array[int] = Array(range(3), TYPE_INT, "", null)
var children: Array[Node] = self.get_children().filter(func(c): return c.is_inside_tree())
var maybe = Array(range(3), TYPE_INT, "", null)
var untyped = range(3)

var watched: Array[int] = Array(range(2), TYPE_INT, "", null):
	set(v):
		watched = v

func doubled(values: Array[int], extra: Array[float] = []) -> Array[int]:
	var local: Array[int] = Array(values.map(func(v): return v * 2), TYPE_INT, "", null)
	var copy: Array[int] = values.slice(1)
	var small: Array[int] = values.filter(func(v): return v < 2).slice(0)
	var literal: Array[int] = Array([3, 1].filter(func(v): return v > 1), TYPE_INT, "", null)
	var picked: Array[int] = Array([1], TYPE_INT, "", null) if values.is_empty() else values
	var both: Array[int] = (values + copy)
	var mixed: Array[int] = Array((values + [1]), TYPE_INT, "", null)
	var shared: Array[int] = values
	var later: Array[int] = []
	later = Array(range(1, 3), TYPE_INT, "", null)
	self.ids = Array(range(5), TYPE_INT, "", null)
	print(local, small, literal, picked, both, mixed, shared, later, extra)
	return Array(range(2), TYPE_INT, "", null)

func types(stats: Dictionary[String, int], mode: Key):
	var names: Array[String] = stats.keys()
	var vectors: Array[Vector2] = Array(names.map(func(n): return Vector2(n.length(), 0)), TYPE_VECTOR2, "", null)
	var packed: Array[PackedInt32Array] = Array(names.map(func(_n): return PackedInt32Array([1])), TYPE_PACKED_INT32_ARRAY, "", null)
	var rows: Array[Array] = Array(names.map(func(_n): return Array([1], TYPE_INT, "", null)), TYPE_ARRAY, "", null)
	var keys: Array[Key] = Array([mode].duplicate(), TYPE_INT, "", null)
	var eases: Array[Tween.EaseType] = Array([Tween.EASE_IN].duplicate(), TYPE_INT, "", null)
	var own: Array[MyClass] = Array([self].map(func(n): return n), TYPE_OBJECT, "Node2D", MyClass)
	var items: Array[Item] = Array(names.map(func(_n): return MyClass.Item.new()), TYPE_OBJECT, "RefCounted", Item)
	var bytes: Array[int] = Array(Array(PackedByteArray([1, 2])), TYPE_INT, "", null)
	print(vectors, packed, rows, keys, eases, own, items, bytes)

func uses():
	var pick = func(values: Array[int]): return values.size()
	pick.call(Array([1, 2], TYPE_INT, "", null))
	self.doubled(Array(range(3), TYPE_INT, "", null), Array([1].map(func(v): return v * 0.5), TYPE_FLOAT, "", null))
	# GDScript does not know the type of `item`
	var item = MyClass.Item.new()
	item.tags = Array(["a"], TYPE_STRING, "", null)
	var typed: Item = MyClass.Item.new()
	typed.tags = ["a"]
	# No written type: left as it is
	var free = range(3)
	for i in range(3):
		print(i, free)
