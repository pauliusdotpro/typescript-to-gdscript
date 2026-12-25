class_name CallsAndLoops
extends Node

signal a(v: int)
signal b(v: int)
static var registry: Array = []

# A method in an object type is a function in a Dictionary.
func handlers(h, shaped) -> void:
	print(h.go.call(1), shaped.get_name.call())
	h.stop.call()

func each() -> void:
	for v in [self.a, self.b]:
		v = await v
		print(v)

func stop_here() -> void:
	breakpoint

# `this` in a static member is the class.
static func register() -> void:
	CallsAndLoops.registry.append(CallsAndLoops)
	var cls = CallsAndLoops
	print(cls, [CallsAndLoops])

static func me():
	return CallsAndLoops

func evals(n: int) -> int:
	print(n + 1, [n])
	return (n if n else 1) * 2

# Parentheses mean nothing around a statement.
func statements() -> void:
	var x: int = 0
	x = 1
	x += 2
	x = 0
	while x < 3:
		print(x)
		x += 1
