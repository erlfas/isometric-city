// Bartosz the miller (case section 4): found the body at the wheel grate at matins and took the
// purse first. He swears he "touched nothing, God's truth".
// - How he found him; pressed, the wound on the back of the head (clue C3, route B).
// - The purse: `bartosz_pressed` (E5: every evening after, he drinks at Dorota's and the mill
//   stands empty: the grain bin, items.ink).
// - Shown the spectacles (I3), or told of the cut belt-cord once Jan knows where he went in
//   (C4), he breaks down: a promise of silence (`promised_bartosz`) gets the purse (I7, C6);
//   no promise, he keeps it (the grain bin is still there to search).
// - A broken promise (`broke_promise`, wojt.ink): he never speaks to Jan again (case 10.4).

=== bartosz ===
# pace:click
{ has_flag("broke_promise"):
    bartosz.broken.01 # gesture:turn_away
    -> END
}
{
- funeral_now: bartosz.funeral.01
- else:
    { stopping:
    - bartosz.greet.01
    - bartosz.greet.again.01
    }
}
-> bartosz_opts

// (every way into the hub hits the broken promise: the greeting, an item used on him, a reaction)
=== bartosz_opts ===
{ has_flag("broke_promise"):
    bartosz.broken.01 # gesture:turn_away
    -> END
}
~ temp pressed = has_flag("bartosz_pressed")
~ temp c4 = has_clue("C4")
~ temp cord = has_flag("cord_seen")
~ temp settled = has_flag("bartosz_confessed") || has_item("I7")
* (found) [choice.bartosz.found]
    jan.bartosz.found.01
    bartosz.found.01 # gesture:point@mill
    bartosz.found.02
    ~ journal("journal.claim.bartosz.found")
    -> bartosz_opts
* { found } [choice.bartosz.wound]
    jan.bartosz.wound.01
    bartosz.wound.01 # gesture:shrug
    bartosz.wound.02
    ~ add_clue("C3")
    ~ journal("journal.claim.bartosz.wound")
    -> bartosz_opts
* [choice.bartosz.purse]
    jan.bartosz.purse.01
    ~ set_flag("bartosz_pressed")
    bartosz.purse.01 # gesture:cross
    bartosz.purse.02 # gesture:turn_away
    jan.bartosz.bin.01 # thought
    ~ journal("journal.claim.bartosz.purse")
    -> bartosz_opts
* { pressed && c4 && cord && not settled } [choice.bartosz.belt]
    jan.bartosz.belt.01
    -> bartosz_confess
+ [choice.cast.bye]
    jan.cast.bye.01
    bartosz.bye.01
    -> END

// He breaks down (the spectacles, or the cut belt-cord).
=== bartosz_confess ===
bartosz.confess.01 # gesture:turn_away
bartosz.confess.02
~ set_flag("bartosz_confessed")
* [choice.bartosz.promise]
    jan.bartosz.promise.01
    ~ set_flag("promised_bartosz")
    bartosz.promise.01 # gesture:cross
    ~ give_item("I7")
    ~ add_clue("C6")
    bartosz.promise.02
    ~ journal("journal.claim.bartosz.confess")
* [choice.bartosz.nopromise]
    jan.bartosz.nopromise.01
    bartosz.nopromise.01 # gesture:turn_away
    ~ journal("journal.claim.bartosz.denies")
- -> bartosz_opts

// What he says to the things Jan shows him (items.ink show_hub).
=== bartosz_show(item) ===
{ has_flag("broke_promise"): -> bartosz_opts }
~ temp settled = has_flag("bartosz_confessed") || has_item("I7")
{
- item == "I2": bartosz.show.i2.01 # gesture:shrug
- item == "I3":
    { settled:
        bartosz.show.i3.after.01
    - else:
        jan.bartosz.show.i3.01
        bartosz.show.i3.01
        -> bartosz_confess
    }
- item == "I4": bartosz.show.i4.01
- item == "I7":
    { has_flag("promised_bartosz"): bartosz.show.i7.promised.01 | bartosz.show.i7.01 }
- item == "I8": bartosz.show.i8.01
- item == "I10": bartosz.show.i10.01
- item == "I11": bartosz.show.i11.01
- item == "I12":
    bartosz.show.i12.01
    { not settled: jan.bartosz.i12.01 # thought }
- item == "I15": bartosz.show.i15.01
- else: bartosz.show.other.01
}
-> bartosz_opts
