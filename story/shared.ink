// Variables shared with the game (src/game/story.ts keeps day and hour current) and the
// external functions it binds. The functions below the EXTERNAL lines are fallbacks, used
// only where nothing is bound (the story lint compiles without a game).

VAR day = 1
VAR hour = 10.0
// E1: the gate warden has questioned Jan, and whether Jan showed him the letter (I1).
VAR e1_done = false
VAR letter_shown = false
// The stable's palfrey Siwek (src/game/riding.ts keeps it current): "stable" (in the stable's
// care), "saddling" (lent, a groom saddling him), "out" (lent to Jan) or "fetched" (a groom had
// to lead him back from where Jan left him; in the stable's care again), "returning" (a groom
// is still leading him in, handed back or fetched; he can be lent again at once).
VAR horse_state = "stable"
// Why he was last fetched: "dark" (left out alone after the gates shut) or "long" (left alone
// half a day).
VAR horse_fetched = "long"
// The story's events (src/game/events.ts keeps them current, M5): the funeral is under way (E2,
// day 2 from terce), Kesselhut is calling on Jan (E3), the council sits (E7, from day 3 at nones).
VAR funeral_now = false
VAR e3_now = false
VAR council_now = false

EXTERNAL give_item(id)
EXTERNAL take_item(id)
EXTERNAL has_item(id)
EXTERNAL add_clue(id)
EXTERNAL set_flag(name)
EXTERNAL has_flag(name)
EXTERNAL gesture(name)
EXTERNAL horse(what)
EXTERNAL journal(line)
EXTERNAL has_clue(id)
EXTERNAL near(who)
EXTERNAL ending(name)

=== function give_item(id) ===
~ return

=== function take_item(id) ===
~ return

=== function has_item(id) ===
~ return false

=== function add_clue(id) ===
~ return

// Has Jan found this clue (journal)?
=== function has_clue(id) ===
~ return false

=== function set_flag(name) ===
~ return

=== function has_flag(name) ===
~ return false

=== function gesture(name) ===
~ return

// "lend": the stablemaster lends Siwek (a groom saddles him in the yard); "return": he takes
// him back (a groom leads him home from where he stands).
=== function horse(what) ===
~ return

// Jan notes in his journal what the person he talks to claimed (a line id; the journal's People
// page, src/game/journal.ts). Noted once per line.
=== function journal(line) ===
~ return

// Is that story speaker (speakers.json id) about, within sight of Jan? (M6: the mill's grain
// bin is searched only while the miller is away.)
=== function near(who) ===
~ return true

// The accusation's verdict (M6): "justice", "word" (the councillor's word) or "wrong" (the
// wrong man). The game shows the end card when the conversation closes, then the title.
=== function ending(name) ===
~ return

// The standing "Show him something..." option with nothing in the satchel (otherwise the
// satchel opens and items.ink show_aside runs).
=== show_something(who) ===
jan.show.none.01
-> DONE
