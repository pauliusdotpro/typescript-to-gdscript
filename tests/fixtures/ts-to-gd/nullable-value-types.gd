class_name NullableTypes
extends Node

# `T | null` keeps its GDScript type only when T is a reference type: a Node,
# a Resource or a user class can hold null in GDScript. An int, a String, a
# Vector2, a typed array or an enum can't, so the annotation is dropped.

class Inner extends RefCounted:
	pass

enum Mode { IDLE, BUSY }

var count = null
var label = null
var offset = null
var scores = null
var key = null
var mode = null
var target: Node2D = null

func pick(amount, node: Node):
	if node == null:
		return amount
	return 0

func find_target() -> Node2D:
	return self.target
