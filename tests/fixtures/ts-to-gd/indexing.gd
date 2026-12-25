class_name MyClass
extends Node

func run() -> int:
	var ints = PackedInt32Array([1, 2, 3])
	ints[0] = 10
	ints[1] += 5
	ints[2] += 1
	var total = 0
	var i = 0
	while i < ints.size():
		total += ints[i]
		i += 1
	var points = PackedVector2Array([Vector2(1, 2)])
	points[0] = Vector2(3, 4)
	points[0].x = 5
	var v = Vector2(1, 2)
	v[0] = points[0][0]
	var color = Color(1, 0, 0)
	color[1] = 1
	var basis = Basis()
	basis[0] = Vector3(2, 0, 0)
	var names = PackedStringArray(["a"])
	names[0] = names[0] + "b"
	var last = ints.size() - 1
	print(total, " ", points[0], " ", v[0], " ", color.g, " ", basis[0][0], " ", names[0], " ", ints[last])
	return total

