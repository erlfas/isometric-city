// Piotr z Bychawy, wójt of Lublin (speakers.json wojt). M5 stub: enough to trigger the events
// and to open the council; the full case content is M6 (docs/rpg_plan.md).
// Asking him about the register's missing leaves sets `asked_leaves`: Kesselhut calls on Jan the
// first evening after (E3, src/game/events.ts). During the council session (E7, `council_now`)
// he opens it; the accusation itself is M6.

=== wojt ===
# pace:click
{ council_now: -> council }
{
- funeral_now: wojt.funeral.01
- else: wojt.greet.01 # gesture:nod
}
- (opts)
* [choice.wojt.leaves]
    jan.wojt.leaves.01
    ~ set_flag("asked_leaves")
    wojt.leaves.01 # gesture:shrug
    wojt.leaves.02
    ~ journal("journal.claim.wojt.leaves")
    -> opts
+ [choice.cast.bye]
    jan.cast.bye.01
    wojt.bye.01
    -> END

= council
wojt.council.01 # gesture:point@town_hall
wojt.council.02
+ [choice.council.nothing]
    jan.council.nothing.01
    wojt.council.end.01 # gesture:nod
    -> END
