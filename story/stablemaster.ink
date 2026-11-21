// Dobiesław Ruś, master of the town stable outside the Kraków suburb (speakers.json
// stablemaster). Stable plan M6: the scribe serves the council, so the council's grey palfrey,
// Siwek, is his to borrow at no cost. `horse("lend")` has a groom saddle him at the yard post
// (src/game/riding.ts); `horse("return")` takes him back. `horse_state` (shared.ink) is kept
// current by the game. Riding is for outside the walls only, and no clue or puzzle needs it.

=== stablemaster ===
# pace:click
{
- horse_state == "out": -> out
- horse_state == "saddling": -> saddling
}
{
- horse_state == "returning":
    // a lad is still bringing him in (handed back, or fetched): he can be had again at once
    stable.master.returning.01 # gesture:point@stable_yard
- horse_state == "fetched" && horse_fetched == "dark":
    stable.master.fetched.01 # gesture:shrug
    stable.master.fetched.02
- horse_state == "fetched":
    stable.master.fetched.03 # gesture:shrug
    stable.master.fetched.02
- else:
    stable.master.greet.01
}
- (ask)
+ [choice.stable.lend] -> lend
* [choice.stable.ask]
    jan.stable.ask.01
    stable.master.ask.01
    stable.master.ask.02 # gesture:point@stable_yard
    ~ journal("journal.claim.stablemaster.ask")
    -> ask
+ [choice.stable.bye]
    jan.stable.bye.01
    stable.master.bye.01 # gesture:nod
    -> END

= lend
jan.stable.lend.01
stable.master.lend.01 # gesture:nod
stable.master.lend.02
stable.master.lend.04
~ journal("journal.claim.stablemaster.lend")
stable.master.lend.03 # gesture:point@stable_yard
~ horse("lend")
-> END

= saddling
stable.master.saddling.01 # gesture:point@stable_yard
-> END

= out
stable.master.out.01
+ [choice.stable.return] -> give_back
+ [choice.stable.keep]
    jan.stable.keep.01
    stable.master.keep.01 # gesture:nod
    -> END

= give_back
jan.stable.return.01
stable.master.return.01 # gesture:nod
~ horse("return")
-> END
