// Agnieszka, Mikołaj's housekeeper (case section 4). Wants her master in holy ground, and her
// wages. Knows he went out after vespers "to settle a debt on the river" with lantern and
// spectacles (C5), that he took a bundle to the friars (C12), and that someone walked in his
// room the night after he died: she says so only when Jan is kind (bread I17, the rosary I18,
// `agnieszka_kind`) or shows her what he found on the chest (C8, route A).
// His papers: she trusts Jan once he shows Mikołaj's letter (I2) or is kind, or once her master
// is to lie in the churchyard (`burial_holy`): she gives him her key (I16) to his room through
// the yard door; the lodgings key from the wheel grate does as well (items.ink lodgings_door).
// Buried by the wall (`buried_wall`), she is colder (case E2) until he is kind.

=== agnieszka ===
# pace:click
~ temp cold = has_flag("buried_wall") && not has_flag("agnieszka_kind")
{
- funeral_now: agnieszka.funeral.01 # gesture:cross
- cold: agnieszka.cold.01 # gesture:turn_away
- else:
    { stopping:
    - agnieszka.greet.01
    - agnieszka.greet.again.01
    }
}
-> agnieszka_opts

=== agnieszka_opts ===
~ temp trusts = has_flag("agnieszka_trusts") || has_flag("agnieszka_kind") || has_flag("burial_holy")
~ temp kind = has_flag("agnieszka_kind")
~ temp chest = has_clue("C8")
~ temp key = has_item("I16") || has_flag("lodgings_open")
~ temp told = has_flag("agnieszka_told_steps")
* (night) [choice.agnieszka.night]
    jan.agnieszka.night.01
    agnieszka.night.01
    agnieszka.night.02 # gesture:point@bridge
    ~ add_clue("C5")
    ~ journal("journal.claim.agnieszka.night")
    -> agnieszka_opts
* { night } [choice.agnieszka.bundle]
    jan.agnieszka.bundle.01
    agnieszka.bundle.01 # gesture:point@friary
    ~ add_clue("C12")
    ~ journal("journal.claim.agnieszka.bundle")
    -> agnieszka_opts
+ { not key } [choice.agnieszka.papers]
    jan.agnieszka.papers.01
    { trusts:
        agnieszka.papers.01 # gesture:nod
        ~ give_item("I16")
        agnieszka.papers.02
        ~ journal("journal.claim.agnieszka.key")
    - else:
        agnieszka.papers.no.01 # gesture:turn_away
    }
    -> agnieszka_opts
* { (kind || chest) && not told } [choice.agnieszka.footsteps]
    jan.agnieszka.footsteps.01
    -> agnieszka_footsteps -> agnieszka_opts
+ [choice.cast.bye]
    jan.cast.bye.01
    agnieszka.bye.01
    -> END

// The night after he died: footsteps in his room (C8, route A).
=== agnieszka_footsteps ===
agnieszka.footsteps.01 # gesture:cross
agnieszka.footsteps.02
~ set_flag("agnieszka_told_steps")
~ add_clue("C8")
~ journal("journal.claim.agnieszka.footsteps")
->->

// What she says to the things Jan shows or gives her (items.ink show_hub).
=== agnieszka_show(item) ===
{
- item == "I2":
    agnieszka.show.i2.01
    ~ set_flag("agnieszka_trusts")
    agnieszka.show.i2.02 # gesture:cross
- item == "I3": agnieszka.show.i3.01 # gesture:cross
- item == "I4": agnieszka.show.i4.01
- item == "I7": agnieszka.show.i7.01
- item == "I8": agnieszka.show.i8.01
- item == "I9":
    { has_flag("agnieszka_told_steps"):
        agnieszka.show.i9.after.01
    - else:
        agnieszka.show.i9.01 # gesture:turn_away
        -> agnieszka_footsteps -> agnieszka_opts
    }
- item == "I10": agnieszka.show.i10.01
- item == "I11": agnieszka.show.i11.01 # gesture:cross
- item == "I12": agnieszka.show.i12.01
- item == "I16":
    { has_flag("key_fished"): agnieszka.show.i16.01 | agnieszka.show.i16.hers.01 }
- item == "I17":
    jan.agnieszka.bread.01
    ~ take_item("I17")
    ~ set_flag("agnieszka_kind")
    agnieszka.show.i17.01
- item == "I18":
    jan.agnieszka.rosary.01
    ~ take_item("I18")
    ~ set_flag("agnieszka_kind")
    agnieszka.show.i18.01 # gesture:cross
    agnieszka.show.i18.02
    agnieszka.show.i18.03
- else: agnieszka.show.other.01
}
-> agnieszka_opts
