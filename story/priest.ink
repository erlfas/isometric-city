// Father Tomasz, the parish priest of the Fara (a minor speaking role, M5; case section 9): the
// body lies before his church until the funeral (E2). Jan, having seen the wound (C3), can tell
// him it was no fall and no self-murder: `burial_holy` (the burial in the churchyard, not by the
// wall), until the body is carried to the grave (`e2_procession`, 9:36 on day 2): the funeral is
// at terce on day 2, which he says (and the journal keeps). M6: he gives Jan Mikołaj's rosary
// (I18, for the housekeeper) and a candle from the church (I14, the other way to dry the note).

=== priest ===
# pace:click
{
- funeral_now: priest.funeral.01
- has_flag("e2_buried"): priest.after.01 # gesture:cross
- day >= 2: priest.greet.today.01 # gesture:cross
- else: priest.greet.01 # gesture:cross
}
-> priest_opts

=== priest_opts ===
// (function calls with a string are kept out of the choices' conditions: the lint reads a
// choice's strings as its label)
~ temp buried = has_flag("e2_buried")
~ temp carried = has_flag("e2_procession")
~ temp holy = has_flag("burial_holy")
~ temp wound = has_clue("C3")
~ temp rosary = has_item("I18") || has_flag("agnieszka_kind")
~ temp candle = has_item("I14")
~ temp dry = has_flag("note_dry")
* { not buried } [choice.priest.burial]
    jan.priest.burial.01
    { holy:
        priest.burial.holy.01
    - else:
        priest.burial.01
        { day >= 2:
            priest.burial.when.today
        - else:
            priest.burial.when.tomorrow
        }
    }
    { holy:
        ~ journal("journal.claim.priest.burial.holy")
    - else:
        ~ journal("journal.claim.priest.burial")
    }
    -> priest_opts
* { not buried && not carried && not holy && wound } [choice.priest.wound]
    jan.priest.wound.01
    priest.wound.01 # gesture:cross
    ~ set_flag("burial_holy")
    priest.wound.02 # gesture:nod
    ~ journal("journal.claim.priest.burial.holy")
    -> priest_opts
* { not rosary } [choice.priest.belongings]
    jan.priest.belongings.01
    priest.belongings.01
    // the cut purse-cord: what Bartosz can be pressed with (bartosz.ink)
    ~ set_flag("cord_seen")
    ~ give_item("I18")
    priest.belongings.02
    ~ journal("journal.claim.priest.rosary")
    -> priest_opts
+ { not candle && not dry } [choice.priest.candle]
    jan.priest.candle.01
    priest.candle.01 # gesture:nod
    ~ give_item("I14")
    -> priest_opts
+ [choice.cast.bye]
    jan.cast.bye.01
    priest.bye.01
    -> END

// What he says to the things Jan shows him (items.ink show_hub).
=== priest_show(item) ===
{
- item == "I2": priest.show.i2.01
- item == "I3" || item == "I4": priest.show.river.01 # gesture:cross
- item == "I7": priest.show.i7.01
- item == "I8": priest.show.i8.01
- item == "I10": priest.show.i10.01
- item == "I11": priest.show.i11.01
- item == "I12": priest.show.i12.01
- item == "I18": priest.show.i18.01
- else: priest.show.other.01
}
-> priest_opts
