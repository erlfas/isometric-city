// Henryk Kesselhut, cloth merchant and councillor (speakers.json kesselhut; case section 4):
// the murderer. Friendly, generous, and lying about the meeting, the night after curfew and the
// search of the lodgings. Asked about the missing leaves he sets `asked_leaves` too (E3).
// E3 (`e3_now`, from vespers, src/game/events.ts): the evening after Jan asked about the
// missing leaves he calls on Jan at his lodging, friendly and fishing. Telling him of the friars
// sets `kesselhut_knows_friars` (E4 the next vespers: he goes to Brother Wincenty). Looking at
// his staff then (or at the funeral) is clue C11, route B: a dent and a dark stain on the iron
// ferrule. The visit ends with `e3_done`; ended early (Esc) he waits and it starts again.

=== kesselhut ===
# pace:click
{ e3_now && not has_flag("e3_done"): -> kesselhut_visit }
{
- funeral_now: kesselhut.funeral.01
- else:
    { stopping:
    - kesselhut.greet.01 # gesture:nod
    - kesselhut.greet.again.01
    }
}
-> kesselhut_opts

=== kesselhut_opts ===
{ e3_now && not has_flag("e3_done"): -> kesselhut_visit_opts }
~ temp c1 = has_clue("C1")
~ temp staff = funeral_now && not has_flag("staff_seen")
* [choice.kesselhut.mikolaj]
    jan.kesselhut.mikolaj.01
    kesselhut.mikolaj.01
    kesselhut.mikolaj.02 # gesture:cross
    ~ journal("journal.claim.kesselhut.friend")
    -> kesselhut_opts
* [choice.kesselhut.night]
    jan.kesselhut.night.01
    kesselhut.night.01 # gesture:shrug
    ~ journal("journal.claim.kesselhut.night")
    -> kesselhut_opts
* { c1 } [choice.kesselhut.leaves]
    jan.kesselhut.leaves.01
    ~ set_flag("asked_leaves")
    kesselhut.leaves.01
    kesselhut.leaves.02 # gesture:shrug
    -> kesselhut_opts
* { staff } [choice.kesselhut.staff]
    -> kesselhut_staff -> kesselhut_opts
+ [choice.cast.bye]
    jan.cast.bye.01
    kesselhut.bye.01
    -> END

// A look at his staff (E3, the funeral): C11, route B.
=== kesselhut_staff ===
jan.kesselhut.staff.01
kesselhut.staff.01 # gesture:shrug
// (the watchman's tall man only once Sędziwój has told of him)
{ has_flag("sedziwoj_confessed"):
    jan.kesselhut.staff.02 # thought
- else:
    jan.kesselhut.staff.03 # thought
}
~ set_flag("staff_seen")
~ add_clue("C11")
~ journal("journal.claim.kesselhut.staff")
->->

=== kesselhut_visit ===
kesselhut.e3.01 # gesture:nod
kesselhut.e3.02
kesselhut.e3.03
-> kesselhut_visit_opts

=== kesselhut_visit_opts ===
~ temp staff = not has_flag("staff_seen")
// (Jan can tell him of the friars only once he knows of them himself)
~ temp friars = has_clue("C12")
* { staff } [choice.kesselhut.staff]
    -> kesselhut_staff -> kesselhut_visit_opts
+ [choice.e3.lie]
    jan.e3.lie.01
    kesselhut.e3.lie.01 # gesture:shrug
+ { friars } [choice.e3.truth]
    jan.e3.truth.01
    ~ set_flag("kesselhut_knows_friars")
    kesselhut.e3.truth.01 # gesture:nod
+ [choice.e3.deflect]
    jan.e3.deflect.01
    kesselhut.e3.deflect.01
- kesselhut.e3.end.01
~ journal("journal.claim.kesselhut.help")
~ set_flag("e3_done")
-> END

// What he says to the things Jan shows him (items.ink show_hub).
=== kesselhut_show(item) ===
{
- item == "I1": kesselhut.show.i1.01 # gesture:nod
- item == "I2": kesselhut.show.i2.01
- item == "I3": kesselhut.show.i3.01
- item == "I4": kesselhut.show.i4.01
- item == "I7": kesselhut.show.i7.01 # gesture:shrug
- item == "I8":
    { has_flag("note_dry"):
        kesselhut.show.i8.dry.01
        kesselhut.show.i8.dry.02 # gesture:turn_away
    - else:
        kesselhut.show.i8.01 # gesture:shrug
    }
- item == "I9": kesselhut.show.i9.01
- item == "I10": kesselhut.show.i10.01
- item == "I11":
    kesselhut.show.i11.01
    jan.kesselhut.i11.01
    kesselhut.show.i11.02
- item == "I12": kesselhut.show.i12.01 # gesture:shrug
- else: kesselhut.show.other.01
}
-> kesselhut_opts
