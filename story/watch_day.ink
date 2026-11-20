// Mszczuj, warden of the Kraków Gate by day (speakers.json watch_day).
// E1 (docs/story/case_drowned_scribe.md section 6): Jan has climbed down from the travelling
// wagon at its 10:00 stop. The warden questions him; it is the dialogue tutorial (advance,
// numbered choices, Esc). Jan shows the letter of appointment (I1: a choice until M3, then the
// item), is pointed to the town hall and hears the first word of the drowned scribe.
// Every line waits for the player (# pace:click, the default for story conversations).
// Ended early (Esc), it starts again from the top the next time (e1_done is set only at the end).

=== watch_day ===
# pace:click
{ e1_done: -> after }
watch.day.e1.hail.01 # hint:hint.advance
watch.day.e1.hail.02 # hint:hint.choose
// Sticky (+) except the asides: after Esc mid-way, talking again offers the main answers again.
- (name)
+ [choice.e1.name.scribe]
    jan.e1.name.scribe.01
    watch.day.e1.scribe.01 # gesture:cross
    watch.day.e1.scribe.02 # hint:hint.esc
+ [choice.e1.name.clerk]
    jan.e1.name.clerk.01
    watch.day.e1.clerk.01
    jan.e1.name.clerk.02
    watch.day.e1.clerk.02 # hint:hint.esc
* [choice.e1.name.ask]
    jan.e1.name.ask.01
    watch.day.e1.ask.01 # gesture:nod
    watch.day.e1.ask.02
    -> name
- (letter)
+ [choice.e1.letter.show]
    ~ letter_shown = true
    ~ set_flag("letter_shown")
    jan.e1.letter.show.01
    watch.day.e1.letter.01 # gesture:nod
    watch.day.e1.letter.02
* [choice.e1.letter.refuse]
    jan.e1.letter.refuse.01
    watch.day.e1.refuse.01 # gesture:shrug
    jan.e1.letter.refuse.02
    -> letter
- watch.day.e1.way.01 # gesture:point@town_hall
watch.day.e1.way.02
- (way)
* [choice.e1.ask.scribe]
    jan.e1.ask.scribe.01
    watch.day.e1.drowned.01 # gesture:cross
    watch.day.e1.drowned.02
    watch.day.e1.drowned.03 # gesture:turn_away
    // Jan's own thought, not said to the warden: a toast over him.
    jan.e1.ask.scribe.02 # thought
    -> way
+ [choice.e1.thanks]
    jan.e1.thanks.01
    watch.day.e1.end.01 # gesture:nod
    ~ e1_done = true
    ~ set_flag("e1_done")
    -> END

= after
{shuffle:
- watch.day.after.01 # gesture:point@town_hall
- watch.day.after.02
- watch.day.after.03
}
-> END
