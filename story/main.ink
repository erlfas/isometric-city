// The Scribe of Lublin: the story's branching (docs/rpg_plan.md section 1, "Dialogue").
//
// HARD RULE: Ink never holds spoken or displayed text. Every output line and every choice
// label is a line id from story/lines.en.json (speaker, text, voice there). scripts/story_lint.mjs
// fails on raw text, unknown ids and unused ids.
//
// Tags on a line:
//   # speaker:<id>          who says it, when not the line's own speaker (story/speakers.json)
//   # gesture:<name>[@place] the speaker plays a one-off gesture: nod, shrug, cross, point,
//                           turn_away; point@<place> turns to point at a named place first
//   # hint:<line id>        a controls hint shown under the line (the tutorial); the game shows
//                           <id>.touch or <id>.keys for the device when both exist. A line with
//                           a hint waits for the player.
//   # thought               Jan thinks it: a toast over him, not a line in the panel
// Tags at the top of a knot (they come with its first line):
//   # pace:click | auto     click: every line waits for a click, tap or Space (the default for
//                           story speakers); auto: lines go on after their voice or reading time
//                           (the default for ambient chatter)
//
// Entry points (src/game/story.ts): one knot per story speaker (speakers.json "knot"),
// `ambient(group, period)` for everyone else; the standing "Show him something..." option
// opens the satchel and runs `show_aside(who, group, item)` in its own flow (so the
// conversation's choices stay), or `show_something(who)` when the satchel is empty; the items'
// knots (items.ink: pick_up, examine, use_on, show_to, combine).

INCLUDE shared.ink
INCLUDE watch_day.ink
INCLUDE stablemaster.ink
INCLUDE wojt.ink
INCLUDE kesselhut.ink
INCLUDE bartosz.ink
INCLUDE agnieszka.ink
INCLUDE wincenty.ink
INCLUDE priest.ink
INCLUDE sedziwoj.ink
INCLUDE dorota.ink
INCLUDE barbara.ink
INCLUDE council.ink
INCLUDE ambient.ink
INCLUDE items.ink

-> DONE
