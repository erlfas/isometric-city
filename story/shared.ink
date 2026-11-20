// Variables shared with the game (src/game/story.ts keeps day and hour current) and the
// external functions it binds. The functions below the EXTERNAL lines are fallbacks, used
// only where nothing is bound (the story lint compiles without a game).

VAR day = 1
VAR hour = 10.0
// E1: the gate warden has questioned Jan, and whether Jan showed him the letter (I1).
VAR e1_done = false
VAR letter_shown = false

EXTERNAL give_item(id)
EXTERNAL take_item(id)
EXTERNAL has_item(id)
EXTERNAL add_clue(id)
EXTERNAL set_flag(name)
EXTERNAL has_flag(name)
EXTERNAL gesture(name)

=== function give_item(id) ===
~ return

=== function take_item(id) ===
~ return

=== function has_item(id) ===
~ return false

=== function add_clue(id) ===
~ return

=== function set_flag(name) ===
~ return

=== function has_flag(name) ===
~ return false

=== function gesture(name) ===
~ return

// The standing "Show him something..." option with nothing in the satchel (otherwise the
// satchel opens and items.ink show_aside runs).
=== show_something(who) ===
jan.show.none.01
-> DONE
