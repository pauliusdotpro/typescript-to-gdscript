class_name InferredTypes extends Node

# `:=` fixes the type, so what is assigned later converts to it.
const RATIO := 1.5
var speed := 5.0
var count := 1 + 2
var half := count / 2.0
var title := "x"
var active := count > 1
var origin := Vector2(1, 2)
var guarded := false:
	set(value):
		guarded = value
var fallback := speed if active else 0.0

func f(scale := 2.0, name_text := "n") -> void:
	var whole := 10
	whole = 7.9
	var cast := speed as int
	var bits := ~whole & 3
	var empty := []
	var none := {}
	print(scale, name_text, whole, cast, bits, empty, none)
