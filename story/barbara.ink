// Barbara Rusinowa, goldsmith and guild master (case section 4): she cut Kesselhut's seal ring
// (a kettle over a cross) and keeps a lead proof of every seal she makes. Shown the note (I8)
// she knows the mark and gives Jan her proof (I10): C7, route A. Shown the scarlet thread (I9):
// "only Kesselhut wears that scarlet" (C9, route B). She dislikes his late payments.

=== barbara ===
# pace:click
{
- funeral_now: barbara.funeral.01
- else:
    { stopping:
    - barbara.greet.01
    - barbara.greet.again.01
    }
}
-> barbara_opts

=== barbara_opts ===
* [choice.barbara.mikolaj]
    jan.barbara.mikolaj.01
    barbara.mikolaj.01
    ~ journal("journal.claim.barbara.mikolaj")
    -> barbara_opts
* [choice.barbara.seals]
    jan.barbara.seals.01
    barbara.seals.01
    barbara.seals.02 # hint:hint.show.seal
    ~ journal("journal.claim.barbara.seals")
    -> barbara_opts
* [choice.barbara.kesselhut]
    jan.barbara.kesselhut.01
    barbara.kesselhut.01 # gesture:shrug
    barbara.kesselhut.02
    ~ journal("journal.claim.barbara.kesselhut")
    -> barbara_opts
+ [choice.cast.bye]
    jan.cast.bye.01
    barbara.bye.01
    -> END

// What she says to the things Jan shows her (items.ink show_hub).
=== barbara_show(item) ===
{
- item == "I8":
    { has_item("I10"):
        barbara.show.i8.after.01
    - else:
        barbara.show.i8.01
        barbara.show.i8.02 # gesture:nod
        ~ give_item("I10")
        ~ add_clue("C7")
        barbara.show.i8.03
        ~ journal("journal.claim.barbara.mark")
    }
- item == "I9":
    barbara.show.i9.01
    ~ add_clue("C9")
- item == "I2": barbara.show.i2.01
- item == "I3": barbara.show.i3.01
- item == "I7": barbara.show.i7.01
- item == "I10": barbara.show.i10.01
- item == "I11": barbara.show.i11.01
- item == "I12": barbara.show.i12.01
- else: barbara.show.other.01
}
-> barbara_opts
