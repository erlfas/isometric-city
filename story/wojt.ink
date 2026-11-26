// Piotr z Bychawy, wójt of Lublin (speakers.json wojt; docs/story/case_drowned_scribe.md
// section 4): a quiet town and no scandal before the fair. He appointed Jan; he knows nothing of
// the forgery and plays the death down ("an old man's fall").
// - Mikołaj's last work: the register, "pages missing" (clue C1, route B).
// - The missing leaves (once Jan knows of them, C1): `asked_leaves` (E3: Kesselhut calls on Jan
//   the first evening after, src/game/events.ts).
// - Bartosz and the purse (C6): if Jan promised the miller silence, telling breaks it
//   (`broke_promise`: Bartosz never speaks to him again; the wójt notes it; case section 10.4).
// - The packet (I11): to be read before the council (E7, day 3 at nones, then daily).
// During the council (`council_now`) he opens the session: the accusation (council.ink).
// Showing him something (items.ink show_hub) comes back to his choices (wojt_opts).

=== wojt ===
# pace:click
{ council_now: -> wojt_council }
{
- funeral_now: wojt.funeral.01
// he remembers a scribe who breaks his word
- has_flag("broke_promise"): wojt.greet.broke.01
- else:
    { stopping:
    - wojt.greet.01 # gesture:nod
    - wojt.greet.again.01
    }
}
-> wojt_opts

=== wojt_opts ===
{ council_now: -> wojt_council_opts }
~ temp c1 = has_clue("C1")
~ temp c6 = has_clue("C6")
~ temp promised = has_flag("promised_bartosz")
~ temp packet = has_item("I11")
* (work) [choice.wojt.work]
    jan.wojt.work.01
    wojt.work.01
    wojt.work.02 # gesture:shrug
    ~ add_clue("C1")
    ~ journal("journal.claim.wojt.work")
    -> wojt_opts
* { c1 } [choice.wojt.leaves]
    jan.wojt.leaves.01
    ~ set_flag("asked_leaves")
    { work: wojt.leaves.again.01 | wojt.leaves.01 } # gesture:shrug
    wojt.leaves.02
    ~ journal("journal.claim.wojt.leaves")
    -> wojt_opts
* [choice.wojt.death]
    jan.wojt.death.01
    wojt.death.01
    wojt.death.02 # gesture:point@fara
    ~ journal("journal.claim.wojt.death")
    -> wojt_opts
* [choice.wojt.council]
    jan.wojt.council.01
    wojt.council.when.01
    ~ journal("journal.claim.wojt.council")
    -> wojt_opts
* { c6 } [choice.wojt.bartosz]
    jan.wojt.bartosz.01
    { promised:
        ~ set_flag("broke_promise")
        wojt.bartosz.promised.01
        wojt.bartosz.promised.02 # gesture:turn_away
        ~ journal("journal.claim.wojt.promise")
    - else:
        wojt.bartosz.01
    }
    -> wojt_opts
* { packet } [choice.wojt.packet]
    jan.wojt.packet.01
    wojt.packet.01 # gesture:cross
    wojt.packet.02
    -> wojt_opts
+ [choice.cast.bye]
    jan.cast.bye.01
    wojt.bye.01
    -> END

// The council in session (E7): the wójt opens it; Jan may accuse (council.ink) or let it pass.
=== wojt_council ===
{ refused_day == day:
    wojt.council.refused.01 # gesture:shrug
- else:
    wojt.council.01 # gesture:point@town_hall
    wojt.council.02
}
-> wojt_council_opts

// A refused accusation is heard again at the next day's session (council.ink refuse).
=== wojt_council_opts ===
+ { refused_day != day } [choice.council.accuse]
    -> accuse
+ [choice.council.nothing]
    jan.council.nothing.01
    wojt.council.end.01 # gesture:nod
    -> END

// What he says to the things Jan shows him (items.ink show_hub; the key items I2, I3, I7, I8,
// I10, I11, I12 each have a reaction: story_lint).
=== wojt_show(item) ===
{
- item == "I1": wojt.show.i1.01 # gesture:nod
- item == "I2": wojt.show.i2.01
- item == "I3" || item == "I4": wojt.show.river.01 # gesture:shrug
- item == "I5": wojt.show.i5.01
- item == "I7": wojt.show.i7.01
- item == "I8": wojt.show.i8.01
- item == "I10": wojt.show.i10.01
- item == "I11": wojt.packet.02
- item == "I12": wojt.show.i12.01
- else: wojt.show.other.01 # gesture:shrug
}
-> wojt_opts
