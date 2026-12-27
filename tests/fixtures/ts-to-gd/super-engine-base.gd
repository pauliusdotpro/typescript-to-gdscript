# TypeScript wants this `super()`, and Godot refuses it: the engine class has
# no `_init` to call. So it is left out, with its comment kept.
class_name SuperEngineBase
extends Node2D

func _init():
	# nothing above
	print("built")
