class_name InlineComments
extends Node

# About the namespace.
# opening the namespace

const SIZES = [
	1, # one
	# above two
	2,
	3, # three
	4, # four
]

# no type
const LIMIT = 3 # three

# between the two halves
## One row.
class Row extends RefCounted:
	# opening the inner namespace
	const WIDTH = 2
	## Its cells.
	var cells: Array[int] = []

# closing the namespace

# opening the class
@export_group("Movement")
## In pixels per second.
@export
var speed: float = 1.0 # trailing field
# why it is ignored
# where
## Sent when it stops.
@warning_ignore("unused_signal")
signal stopped(at: Vector2)

# how many
## Comments of every kind.
func run(count: int, done: bool) -> int: # opening the method
	var total: Array[int] = [0] # trailing let
	# above the call
	print(
		count,
		# argument
		total[0],
	) # after the call
	print(
		count, # first
		# above the second
		total[0],
	)
	print(
		# nothing to print
	)
	# zero
	if count > 0: # on the if
		total[0] += 1 # a block comment
	# after the if
	# above the else
	elif done: # on the else if
		total[0] += 2
	else: # on the else
		# only a comment
		pass
	if done: # without braces
		total[0] += 1 # the only statement
	var names = {
		"a": 1, # one
		# above b
		"b": [
		2,
		# three
		3,
	],
	} # after the dictionary
	for name in names.keys(): # on the for
		print(name)
		# between
		print(total[0])
	while total[0] > 10:
		# on the while
		total[0] -= 1
	match count: # on the switch
		1: # on the case
			return 1 # returned
		# above the default
		_:
			total[0] += 1
			# closing the switch
	var later = func(): # on the lambda
		print(total[0]) # in the lambda
	# after the lambda
	later.call()
	# on the match
	match count:
		2:
			print(2) # in the case
	# on the block
	total[0] += 1
	# closing the block
	# no semicolon
	return total[0] + 1 # after the operator
# after the method

#region Folded in both editors
func folded() -> void:
	#region without a space
	print(1)
	#endregion

#endregion
# closing the class
