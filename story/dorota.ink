// Dorota, brewer and alewife by the Kraków Gate (case section 4): the honest gossip. Sędziwój
// drank late the night after the death and paid with a Hungarian florin (C10, route A); she
// keeps the coin as a curiosity and gives it to Jan for the wójt (I12). Shown the scarlet thread
// (I9): "only Kesselhut wears that scarlet" (C9, route B). On the fair day (E6, day 3) she
// nudges toward the gold. A mug of ale costs a grosz (items.ink spend_grosz).

=== dorota ===
# pace:click
{
- funeral_now: dorota.funeral.01
- day == 3 && not has_clue("C10"): dorota.fair.01
- else:
    { stopping:
    - dorota.greet.01
    - dorota.greet.again.01
    }
}
// a lead to the mill's grain bin: the miller drinks here now, and the mill stands empty
{ has_flag("bartosz_pressed") && not has_clue("C6") && not has_flag("dorota_miller"):
    dorota.miller.01 # gesture:point@mill
    ~ set_flag("dorota_miller")
}
-> dorota_opts

=== dorota_opts ===
~ temp coin = has_item("I12")
// (the coins in the satchel, not only the count: before they are picked up there is nothing to pay with)
~ temp money = has_item("I13") && groschen > 0
* (gossip) [choice.dorota.news]
    jan.dorota.news.01
    dorota.news.01
    dorota.news.02 # gesture:point@gate_krakow
    ~ add_clue("C10")
    ~ journal("journal.claim.dorota.gold")
    -> dorota_opts
* { gossip && not coin } [choice.dorota.coin]
    jan.dorota.coin.01
    dorota.coin.01 # gesture:nod
    ~ give_item("I12")
    dorota.coin.02
    -> dorota_opts
+ { money } [choice.dorota.ale]
    jan.buy.ale.01
    dorota.ale.01
    ~ spend_grosz()
    -> dorota_opts
+ [choice.cast.bye]
    jan.cast.bye.01
    dorota.bye.01
    -> END

// What she says to the things Jan shows her (items.ink show_hub).
=== dorota_show(item) ===
{
- item == "I9":
    dorota.show.i9.01
    ~ add_clue("C9")
    dorota.show.i9.02
- item == "I2": dorota.show.i2.01
- item == "I3" || item == "I4": dorota.show.river.01
- item == "I7": dorota.show.i7.01
- item == "I8": dorota.show.i8.01
- item == "I10": dorota.show.i10.01
- item == "I11": dorota.show.i11.01
- item == "I12": dorota.show.i12.01
- item == "I13": dorota.show.i13.01
- else: dorota.show.other.01
}
-> dorota_opts
