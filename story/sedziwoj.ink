// Sędziwój, the night watchman of the Kraków Gate (case section 4): saw Mikołaj go out not long
// before compline (about 20:30), and let a hooded man in through the wicket two hours past
// compline (after 23:00) for a gold coin; he tells time by the bells. He lies
// about the bribe ("never opened the wicket") until shown the florin (I12) or threatened with
// the wójt once Jan knows of the gold (C10): then C10 and C11 (the tall man, the fur-lined
// cloak, the iron-shod staff, "spoke Polish like a German").

=== sedziwoj ===
# pace:click
{
- funeral_now: sedziwoj.funeral.01
- hour >= 18 || hour < 7: sedziwoj.greet.night.01
- else: sedziwoj.greet.01
}
-> sedziwoj_opts

=== sedziwoj_opts ===
~ temp gold = has_clue("C10")
~ temp told = has_flag("sedziwoj_confessed")
* (left) [choice.sedziwoj.mikolaj]
    jan.sedziwoj.mikolaj.01
    sedziwoj.mikolaj.01 # gesture:point@bridge
    sedziwoj.mikolaj.02
    ~ journal("journal.claim.sedziwoj.left")
    -> sedziwoj_opts
* { left } [choice.sedziwoj.wicket]
    jan.sedziwoj.wicket.01
    sedziwoj.wicket.01 # gesture:shrug
    // a lead to Dorota's brew-house (C10)
    { not has_clue("C10"): jan.sedziwoj.wicket.02 # thought }
    ~ journal("journal.claim.sedziwoj.wicket")
    -> sedziwoj_opts
* { gold && not told } [choice.sedziwoj.threaten]
    jan.sedziwoj.threaten.01
    -> sedziwoj_confess
+ [choice.cast.bye]
    jan.cast.bye.01
    sedziwoj.bye.01
    -> END

// The man at the wicket (C10, C11).
=== sedziwoj_confess ===
sedziwoj.confess.01 # gesture:turn_away
sedziwoj.confess.02
~ add_clue("C10")
sedziwoj.confess.03
~ add_clue("C11")
sedziwoj.confess.04
~ set_flag("sedziwoj_confessed")
~ journal("journal.claim.sedziwoj.confess")
-> sedziwoj_opts

// What he says to the things Jan shows him (items.ink show_hub).
=== sedziwoj_show(item) ===
~ temp told = has_flag("sedziwoj_confessed")
{
- item == "I12":
    { told:
        sedziwoj.show.i12.after.01
    - else:
        sedziwoj.show.i12.01
        -> sedziwoj_confess
    }
- item == "I1": sedziwoj.show.i1.01
- item == "I2": sedziwoj.show.i2.01
- item == "I3" || item == "I4": sedziwoj.show.river.01
- item == "I7": sedziwoj.show.i7.01
- item == "I8": sedziwoj.show.i8.01
- item == "I10": sedziwoj.show.i10.01
- item == "I11": sedziwoj.show.i11.01
- else: sedziwoj.show.other.01 # gesture:shrug
}
-> sedziwoj_opts
