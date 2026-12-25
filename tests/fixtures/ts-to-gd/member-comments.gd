class_name MemberComments
extends Node

## What it does.
enum State {
	# the first one
	## Doing nothing.
	IDLE, # trailing
	## Moving.
	## Fast.
	RUN = 4,
	JUMP, ## Up.
	# the last one
}

enum Plain { A, B }

## The limit.
const LIMIT = 3 # three

const SIZE = 4 ## four

## One row.
@warning_ignore("unused_signal")
class Row extends RefCounted:
	## Its index.
	var index: int = 1
	## Its size.
	var size: int = 2

# opening
## Sent on change.
signal changed(to: int) # trailing signal
var speed: float = 1 ## In metres.
var health: int = 3 # no semicolon
var on_hit = func():
	print("hit") # after a lambda

func run():
	print("run")
# after a method

## Not about `run`.
func jump():
	print("jump")

# closing
