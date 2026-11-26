// Brother Wincenty OP, Mikołaj's confessor (case section 4 and 10.1): he never repeats what was
// said in confession, and speaks of it only in hints (C12, route C). The packet (I11) was given
// to him outside confession, to hand only to the wójt in council or "to the man I have sent for,
// who will carry my letter": shown the letter (I2) once Jan knows of the packet (C12), he gives
// it (C13). Without the letter, proof that it was murder (C3 and C4) moves his conscience: he
// gives it to "the man who seeks justice" (C13, route B). After E4 (`e4_seen`) he speaks of the
// councillor at his gate.

=== wincenty ===
# pace:click
{
- funeral_now: wincenty.funeral.01 # gesture:cross
- e4_unsaid():
    wincenty.e4.01 # gesture:turn_away
    ~ set_flag("e4_told")
- else:
    { stopping:
    - wincenty.greet.01 # gesture:cross
    - wincenty.greet.again.01
    }
}
-> wincenty_opts

=== wincenty_opts ===
~ temp c12 = has_clue("C12")
~ temp given = has_flag("packet_given")
~ temp murder = has_clue("C3") && has_clue("C4")
* [choice.wincenty.mikolaj]
    jan.wincenty.mikolaj.01
    wincenty.mikolaj.01
    wincenty.mikolaj.02
    ~ journal("journal.claim.wincenty.mikolaj")
    -> wincenty_opts
* [choice.wincenty.confession]
    jan.wincenty.confession.01
    wincenty.confession.01 # gesture:turn_away
    wincenty.confession.02
    ~ add_clue("C12")
    ~ journal("journal.claim.wincenty.trust")
    -> wincenty_opts
* { c12 && not given } [choice.wincenty.packet]
    jan.wincenty.packet.01
    wincenty.packet.01
    wincenty.packet.02 # hint:hint.show.letter
    -> wincenty_opts
+ { murder && not given } [choice.wincenty.murder]
    jan.wincenty.murder.01
    wincenty.murder.01 # gesture:cross
    -> wincenty_give -> wincenty_opts
+ [choice.cast.bye]
    jan.cast.bye.01
    wincenty.bye.01 # gesture:nod
    -> END

// He speaks of the councillor at his gate once, the first time after E4.
=== function e4_unsaid() ===
~ return has_flag("e4_seen") && not has_flag("e4_told")

// The packet given (C13): the three leaves, sewn into linen under Mikołaj's seal.
=== wincenty_give ===
wincenty.give.01
~ give_item("I11")
~ set_flag("packet_given")
~ add_clue("C13")
wincenty.give.02 # gesture:cross
~ journal("journal.claim.wincenty.packet")
->->

// What he says to the things Jan shows him (items.ink show_hub).
=== wincenty_show(item) ===
~ temp given = has_flag("packet_given")
{
- item == "I2":
    { given:
        wincenty.show.i2.after.01
    - else:
        { has_clue("C12"):
            wincenty.show.i2.01 # gesture:nod
            -> wincenty_give -> wincenty_opts
        - else:
            wincenty.show.i2.early.01
        }
    }
- item == "I3" || item == "I4": wincenty.show.river.01 # gesture:cross
- item == "I7": wincenty.show.i7.01
- item == "I8": wincenty.show.i8.01
- item == "I10": wincenty.show.i10.01
- item == "I11": wincenty.show.i11.01
- item == "I12": wincenty.show.i12.01
- item == "I18": wincenty.show.i18.01 # gesture:cross
- else: wincenty.show.other.01
}
-> wincenty_opts
