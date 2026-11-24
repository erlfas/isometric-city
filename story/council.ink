// The accusation and the three endings (docs/story/case_drowned_scribe.md section 7), from the
// council in session (E7, wojt.ink wojt_council_opts). Jan names who, how and why, then lays
// out what he has (the clues in his journal, the items in his satchel), and the council
// judges:
// - "fell" (no killing at all), or nothing of the case to lay out: the wójt refuses to hear it
//   and the session goes on (no ending; Jan may try again another day);
// - Kesselhut, for the forged entries, with the full proof including the leaves (C13): justice;
// - Kesselhut without the full proof (a missing link and opportunity, no motive, or another
//   reason than the forgery, which leaves the motive unproven): the councillor's word;
// - anyone else: the wrong man.
// Proof sets (story/case.json, section 5): motive = C13, or C2 + C1 (laid out only for the
// forged entries); link = C7; opportunity = C10 or C11. Full proof = motive and (link or
// opportunity).
// The ending is a final scene in this conversation, then Ink `ending(name)`: the game shows
// its end card when the panel closes and goes back to the title (main.ts).

VAR accused = ""
VAR accused_how = ""
VAR accused_why = ""

=== accuse ===
~ accused = ""
~ accused_how = ""
~ accused_why = ""
jan.accuse.01
wojt.accuse.01
-> who

= who
+ [choice.accuse.kesselhut]
    jan.accuse.kesselhut.01
    ~ accused = "kesselhut"
    kesselhut.accuse.01 # speaker:kesselhut
+ [choice.accuse.bartosz]
    jan.accuse.bartosz.01
    ~ accused = "bartosz"
+ [choice.accuse.sedziwoj]
    jan.accuse.sedziwoj.01
    ~ accused = "sedziwoj"
+ [choice.accuse.agnieszka]
    jan.accuse.agnieszka.01
    ~ accused = "agnieszka"
+ [choice.accuse.wincenty]
    jan.accuse.wincenty.01
    ~ accused = "wincenty"
+ [choice.accuse.back]
    jan.accuse.back.01
    wojt.accuse.back.01 # gesture:nod
    -> wojt_council_opts
- wojt.accuse.how.01
+ [choice.accuse.how.struck]
    jan.accuse.how.struck.01
    ~ accused_how = "struck"
+ [choice.accuse.how.pushed]
    jan.accuse.how.pushed.01
    ~ accused_how = "pushed"
+ [choice.accuse.how.fell]
    jan.accuse.how.fell.01
    ~ accused_how = "fell"
    wojt.accuse.fell.01 # gesture:shrug
    wojt.accuse.refused.01
    -> wojt_council_opts
- wojt.accuse.why.01
+ [choice.accuse.why.forged]
    jan.accuse.why.forged.01
    ~ accused_why = "forged"
+ [choice.accuse.why.debt]
    jan.accuse.why.debt.01
    ~ accused_why = "debt"
+ [choice.accuse.why.theft]
    jan.accuse.why.theft.01
    ~ accused_why = "theft"
+ [choice.accuse.why.quarrel]
    jan.accuse.why.quarrel.01
    ~ accused_why = "quarrel"
- wojt.accuse.proof.01
-> evidence

// What Jan lays before the council: the clues he has, and the things that show them.
= evidence
~ temp forged = accused_why == "forged"
~ temp leaves = has_clue("C13") && has_item("I11")
~ temp index = has_clue("C2") && has_clue("C1")
~ temp link = has_clue("C7")
~ temp gold = has_clue("C10")
~ temp staff = has_clue("C11")
~ temp body = has_clue("C3") || has_clue("C4")
~ temp purse = has_clue("C6")
~ temp laid = 0
{ forged && leaves:
    jan.accuse.ev.leaves.01
    wojt.accuse.ev.leaves.01 # gesture:cross
    ~ laid = laid + 1
- else:
    { forged && index:
        jan.accuse.ev.index.01
        ~ laid = laid + 1
    }
}
{ link:
    jan.accuse.ev.seal.01
    { has_item("I10"): jan.accuse.ev.seal.02 }
    ~ laid = laid + 1
}
{ gold:
    jan.accuse.ev.gold.01
    ~ laid = laid + 1
}
{ staff:
    jan.accuse.ev.staff.01
    ~ laid = laid + 1
}
{ body:
    jan.accuse.ev.body.01
    ~ laid = laid + 1
}
{ purse && accused == "bartosz":
    jan.accuse.ev.purse.01
    ~ laid = laid + 1
}
{ laid == 0:
    jan.accuse.ev.none.01
    wojt.accuse.nothing.01 # gesture:shrug
    wojt.accuse.refused.01
    -> wojt_council_opts
}
~ temp motive = forged && (leaves || index)
~ temp full = motive && (link || gold || staff)
{
- accused != "kesselhut": -> end_wrong
- full && leaves: -> end_justice
- else: -> end_word
}

// Justice: the leaves read aloud, Kesselhut held for the royal court, the house to his
// creditor, Mikołaj in holy ground, Jan confirmed as scribe.
=== end_justice ===
wojt.end.justice.01
wojt.end.justice.02
kesselhut.end.justice.01 # speaker:kesselhut
wojt.end.justice.03 # gesture:point@town_hall
wojt.end.justice.04
{ has_flag("buried_wall"): wojt.end.justice.grave.01 }
wojt.end.justice.05 # gesture:nod
jan.end.justice.01
~ set_flag("ended")
~ ending("justice")
-> END

// The councillor's word: the council will not condemn one of its own on a scribe's suspicion.
=== end_word ===
wojt.end.word.01 # gesture:shrug
wojt.end.word.02
{ not (accused_why == "forged"): wojt.end.word.why.01 }
wojt.end.word.03
kesselhut.end.word.01 # speaker:kesselhut
kesselhut.end.word.02 # speaker:kesselhut
jan.end.word.01
~ set_flag("ended")
~ ending("word")
-> END

// The wrong man: the accused is taken; Kesselhut offers his support.
=== end_wrong ===
{
- accused == "bartosz":
    wojt.end.wrong.bartosz.01
    wojt.end.wrong.bartosz.02
- accused == "sedziwoj":
    wojt.end.wrong.sedziwoj.01
    wojt.end.wrong.sedziwoj.02
- accused == "wincenty":
    wojt.end.wrong.wincenty.01
- else:
    wojt.end.wrong.agnieszka.01
}
wojt.end.wrong.01 # gesture:nod
kesselhut.end.wrong.01 # speaker:kesselhut
kesselhut.end.wrong.02 # speaker:kesselhut
jan.end.wrong.01
~ set_flag("ended")
~ ending("wrong")
-> END
