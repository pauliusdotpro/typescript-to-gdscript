class_name SwitchBreak
extends Node

# A `match` branch ends by itself, so a `break` at the end of a case
# leaves nothing behind.
func at_the_end(x: int):
	match x:
		1:
			print("one")
			# done
		2:
			print("two")
		3:
			pass
		_:
			print("other")

# The rest of the case goes into the other side of the `if`.
func in_the_middle(x: int):
	match x:
		1:
			if not x > 0:
				print("after")
		2:
			if x > 0:
				print("leaves")
			else:
				print("after")
		3:
			if x > 5:
				print("big")
			elif x > 4:
				print("goes on")
				print("after")
			else:
				# nothing to do
				pass
		_:
			if x > 5:
				print("big")
			else:
				print("small")
	print("done")

# The `switch` sits in a loop. Emitted as it is, the `break` would leave
# the `while`.
func in_a_loop(x: int):
	while x > 0:
		match x:
			1:
				pass
			2:
				x -= 1
				continue
		x -= 1

func nested(x: int):
	match x:
		1:
			match x + 1:
				2:
					pass
			print(x)

# This one belongs to the loop inside the case.
func loop_inside_case(x: int):
	match x:
		1:
			var i: int = 0
			while i < 10:
				i += 1
				if i > 5:
					break
			print(i)
