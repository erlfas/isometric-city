// The rest of the story cast (speakers.json; docs/story/case_drowned_scribe.md section 4): M5
// stubs, a greeting and a goodbye, and what triggers an event. M6 writes their case content
// (and moves each to a file of its own, like wojt.ink and kesselhut.ink).

// Bartosz the miller. Asked about the purse: `bartosz_pressed` (E5: every evening after, he
// drinks at Dorota's and the mill stands empty).
=== bartosz ===
# pace:click
{
- funeral_now: bartosz.funeral.01
- else: bartosz.greet.01
}
- (opts)
* [choice.bartosz.purse]
    jan.bartosz.purse.01
    ~ set_flag("bartosz_pressed")
    bartosz.purse.01 # gesture:cross
    bartosz.purse.02 # gesture:turn_away
    ~ journal("journal.claim.bartosz.purse")
    -> opts
+ [choice.cast.bye]
    jan.cast.bye.01
    bartosz.bye.01
    -> END

// Agnieszka, Mikołaj's housekeeper.
=== agnieszka ===
# pace:click
{
- funeral_now: agnieszka.funeral.01 # gesture:cross
- else: agnieszka.greet.01
}
+ [choice.cast.bye]
    jan.cast.bye.01
    agnieszka.bye.01
    -> END

// Brother Wincenty OP, Mikołaj's confessor.
=== wincenty ===
# pace:click
{
- funeral_now: wincenty.funeral.01 # gesture:cross
- has_flag("e4_seen"): wincenty.e4.01 # gesture:turn_away
- else: wincenty.greet.01 # gesture:cross
}
+ [choice.cast.bye]
    jan.cast.bye.01
    wincenty.bye.01 # gesture:nod
    -> END

// Father Tomasz, the parish priest of the Fara (a minor speaking role, M5): the body lies before
// his church until the funeral (E2). Jan, having seen the wound (C3), can tell him it was no
// fall and no self-murder: `burial_holy` (the burial in the churchyard, not by the wall), until
// the body is carried to the grave (`e2_procession`, 9:36 on day 2): the funeral is at terce on
// day 2, which he says (and the journal keeps).
=== priest ===
# pace:click
{
- funeral_now: priest.funeral.01
- has_flag("e2_buried"): priest.after.01 # gesture:cross
- day >= 2: priest.greet.today.01 # gesture:cross
- else: priest.greet.01 # gesture:cross
}
- (opts)
// (function calls with a string are kept out of the choices' conditions: the lint reads a
// choice's strings as its label)
~ temp buried = has_flag("e2_buried")
~ temp carried = has_flag("e2_procession")
~ temp holy = has_flag("burial_holy")
~ temp wound = has_clue("C3")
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
    ~ journal("journal.claim.priest.burial")
    -> opts
* { not buried && not carried && not holy && wound } [choice.priest.wound]
    jan.priest.wound.01
    priest.wound.01 # gesture:cross
    ~ set_flag("burial_holy")
    priest.wound.02 # gesture:nod
    -> opts
+ [choice.cast.bye]
    jan.cast.bye.01
    priest.bye.01
    -> END

// Sędziwój, the night watchman of the Kraków Gate.
=== sedziwoj ===
# pace:click
{
- funeral_now: sedziwoj.funeral.01
- hour >= 18 || hour < 7: sedziwoj.greet.night.01
- else: sedziwoj.greet.01
}
+ [choice.cast.bye]
    jan.cast.bye.01
    sedziwoj.bye.01
    -> END

// Dorota, brewer and alewife by the Kraków Gate.
=== dorota ===
# pace:click
{ funeral_now: dorota.funeral.01 | dorota.greet.01 }
+ [choice.cast.bye]
    jan.cast.bye.01
    dorota.bye.01
    -> END

// Barbara Rusinowa, goldsmith and guild master.
=== barbara ===
# pace:click
{ funeral_now: barbara.funeral.01 | barbara.greet.01 }
+ [choice.cast.bye]
    jan.cast.bye.01
    barbara.bye.01
    -> END
