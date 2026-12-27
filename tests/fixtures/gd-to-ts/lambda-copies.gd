class_name LambdaCopies
extends RefCounted

signal hit(points: int)

func written_later() -> Array:
	var speed: int = 1
	var read := func(): return speed
	speed = 5
	return [read.call(), speed]

func written_inside() -> Array:
	var count := 0
	var add := func():
		count += 1
		return count
	return [add.call(), add.call(), count]

func written_on_one_line() -> int:
	var count := 0
	hit.connect(func(points: int): count += points)
	hit.emit(3)
	return count

func written_on_both_sides() -> Array:
	var n := 1
	var f := func(k):
		n += k
		return n
	var first = f.call(1)
	n = 10
	return [first, f.call(1), n]

func in_a_loop() -> Array:
	var list: Array[Callable] = []
	var total := 0
	for i in 3:
		var own := i * 10
		list.append(func(): return [i, own, total])
		total += 1
	return list.map(func(f): return f.call())

func shared_containers() -> Array:
	var list: Array[int] = [1]
	var add := func(x: int): list.append(x)
	add.call(2)
	list = [9]
	add.call(3)
	return list

func part_of_a_vector() -> Array:
	var v := Vector2(1, 2)
	var x := func(): return v.x
	v.x = 7
	return [x.call(), v.x]

func parameter(p: int) -> Array:
	var twice := func(p: int): return p * 2
	var read := func(): return p
	p = 8
	return [twice.call(3), read.call(), p]

func nested() -> Array:
	var n := 1
	var outer := func():
		var inner := func():
			n += 1
			return n
		n += 10
		return [inner.call(), inner.call(), n]
	n = 100
	return [outer.call(), outer.call(), n]

func in_a_condition() -> int:
	var limit := 0
	var rounds := 0
	while [1, 2, 3].any(func(x): return x > limit):
		limit += 1
		rounds += 1
	return rounds

func unchanged(k: int) -> int:
	var twice := func(x: int): return x * k
	return twice.call(2)

func all() -> Array:
	return [
		written_later(), written_inside(), written_on_one_line(),
		written_on_both_sides(), in_a_loop(), shared_containers(),
		part_of_a_vector(), parameter(2), nested(), in_a_condition(),
		unchanged(4),
	]
