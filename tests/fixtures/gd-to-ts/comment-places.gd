# About the file.
class_name CommentPlaces extends Node # behind the header
## Class doc.
##
## More of it.

## Speed doc.
@export var speed := 1 ## and more
var other := 2 # behind other

# --- constants ---
## Limit doc.
const LIMIT := 1.0 # behind limit

class Inner extends RefCounted: # behind inner
	## Value doc.
	var value := 1 # behind value
	# at the end of inner

func f(m: int) -> void: # behind f
	match m: # behind match
		# before a branch
		0: # behind a branch
			print(0) # behind a statement
			# at the end of a branch
		1:
			# only this
			pass
	if m: # behind if
		pass
	elif m > 1: # behind elif
		pass
	else: # behind else
		print(m)
	for i in m: # behind for
		print(i)
	var sum := (
		# inside
		m + 1 # behind an operand
	)
	print(sum, [
		# opens a list
		1, # behind an element
	])
	# at the end

# at the end of the class
