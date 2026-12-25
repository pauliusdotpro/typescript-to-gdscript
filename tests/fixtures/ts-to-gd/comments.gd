class_name MyClass
extends Node

# This is a single line comment
var speed: float = 10.0
## This is a documentation comment
var health: int = 100

# Method with comments
func update_speed(new_speed: float):
	# Update the speed value
	self.speed = new_speed

## Calculate the total damage
func calculate_damage(base: float, multiplier: float) -> float:
	return base * multiplier

## Doc comment over several lines.
##
## Each source line gets its own `##`; a blank one stays blank.
func documented(value: int):
	## And the same inside a body.
	## Second line.
	print(value)

func test_block_comments():
	# Block comment
	var x: int = 1
	# Multiline block
	# comment inside function

# Commented-out code must not run, whatever is in it.
func safe_comments():
	var x: int = 1
	# say "hi"
	# C:\new\
	#   if (x) {
	#     """
	#     x = 2;
	#     """
	#   }
	# With a margin.
	#
	#   Indented.
	#
	print(x)

func only_a_comment():
	# nothing yet
	pass

# Block comment
# in class body
# Block comment in class body
