class_name Overloads
extends RefCounted

var healed: int = 0

## From an amount.
func _init(first, amount: int = 0):
	print(first, amount)

## Heal by an amount.
# or by the name of a potion
func heal(by) -> void:
	self.healed += int(str(by).length())
