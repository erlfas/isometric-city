// Henryk Kesselhut, cloth merchant and councillor (speakers.json kesselhut). M5 stub.
// E3 (`e3_now`, from vespers, src/game/events.ts): the evening after Jan asked about the
// missing leaves he calls on Jan at his lodging, friendly and fishing. Telling him of the friars
// sets `kesselhut_knows_friars` (E4 the next vespers: he goes to Brother Wincenty). The visit
// ends with `e3_done`; ended early (Esc) he waits and it starts again from the top.

=== kesselhut ===
# pace:click
{ e3_now && not has_flag("e3_done"): -> visit }
{
- funeral_now: kesselhut.funeral.01
- else: kesselhut.greet.01 # gesture:nod
}
+ [choice.cast.bye]
    jan.cast.bye.01
    kesselhut.bye.01
    -> END

= visit
kesselhut.e3.01 # gesture:nod
kesselhut.e3.02
kesselhut.e3.03
+ [choice.e3.lie]
    jan.e3.lie.01
    kesselhut.e3.lie.01 # gesture:shrug
+ [choice.e3.truth]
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
