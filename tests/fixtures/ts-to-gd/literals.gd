class_name Literals
extends Node

# Escapes both languages have stay as written, the others are respelled.
func escapes() -> void:
	print("\b\f\n\r\t\v\\", "\b\f\n\r\t\v\\")
	print("it's \"quoted\"", "it's \"quoted\"", "it's", "\"")
	print("C:\\path\\", "C:\\path\\", "\\n", "C:\\path\\")
	print("\u0041\u00e9\u0041\U01f600", "\uD83D\uDE00")
	# TypeScript drops the backslash of an escape it doesn't know. `\a` is a
	# bell in GDScript.
	print("aq", "aq", "a`$")
	print("one line")

func templates(n: int) -> void:
	print("a\n\"" + str(n) + "\"\t`b` \u0041", "plain \"text\" \\", "two
lines")

# Godot refuses a direction character written out.
func direction() -> String:
	return "a\u202eb"

func numbers() -> void:
	print(15, 0xff, 0XFF, 0b101, 1_000, 1.50, .5, 1e3, 100.0)
	# Godot would cut these off at the largest int.
	print(9223372036854775807, 9223372036854775808.0, 18446744073709551615.0)

func casts(n: int, name: StringName, path: NodePath) -> void:
	print(str(n), str(1.5), String("a"), str(name), str(path))
