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
// The leaves count only while Jan holds them (C13 and I11; I11 cannot be lost today, so this is
// case.json's motive ["C13"]). Kesselhut's own seal or staff laid against another man: the
// council sends Jan away. A refusal ends the session for Jan: the wójt hears him again the
// next day (`refused_day`). Every line Jan lays out says only what his clues hold.
// The ending is called first in its final scene (`ending(name)`: an Esc mid-verdict still
// ends the game, and nothing is saved from then on); the game shows its end card when the
// panel closes and goes back to the title (main.ts), with `end_text` as its epilogue if set.

VAR accused = ""
VAR accused_how = ""
VAR accused_why = ""
VAR refused_day = 0
VAR end_text = ""

=== accuse ===
~ accused = ""
~ accused_how = ""
~ accused_why = ""
~ end_text = ""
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
    -> refuse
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
~ temp him = accused == "kesselhut"
~ temp leaves = has_clue("C13") && has_item("I11")
~ temp index = has_clue("C2") && has_clue("C1")
~ temp tablet = has_item("I6")
~ temp link = has_clue("C7")
~ temp gold = has_clue("C10")
~ temp staff = has_clue("C11")
~ temp own_staff = has_flag("staff_seen")
~ temp told = has_flag("sedziwoj_confessed")
~ temp wound = has_clue("C3")
~ temp bridge = has_clue("C4")
~ temp purse = has_clue("C6")
~ temp promised = has_flag("promised_bartosz") && not has_flag("broke_promise")
~ temp laid = 0
// Kesselhut's own mark or staff, and another man named: the council will not have it
{ not him && link:
    jan.accuse.ev.seal.01
    wojt.accuse.mixed.seal.01 # gesture:shrug
    -> refuse
}
{ not him && own_staff:
    jan.accuse.ev.staff.own.01
    wojt.accuse.mixed.staff.01 # gesture:shrug
    -> refuse
}
{ him && forged && leaves:
    jan.accuse.ev.leaves.01
    wojt.accuse.ev.leaves.01 # gesture:cross
    ~ laid = laid + 1
- else:
    { him && forged && index:
        jan.accuse.ev.index.01
        { tablet: jan.accuse.ev.index.02 }
        ~ laid = laid + 1
    }
}
{ link:
    jan.accuse.ev.seal.01
    { has_item("I10"): jan.accuse.ev.seal.02 }
    ~ laid = laid + 1
    // the note came from the miller's hands: the promise of silence put to the test
    { promised: -> note_source -> }
}
{ gold:
    { told: jan.accuse.ev.gold.01 | jan.accuse.ev.gold.slate.01 }
    ~ laid = laid + 1
}
{ him && staff:
    {
    - told && own_staff: jan.accuse.ev.staff.01
    - told: jan.accuse.ev.staff.man.01
    - else: jan.accuse.ev.staff.own.01
    }
    ~ laid = laid + 1
}
{ wound:
    jan.accuse.ev.wound.01
    ~ laid = laid + 1
}
{ bridge:
    jan.accuse.ev.bridge.01
    ~ laid = laid + 1
}
{ purse && accused == "bartosz":
    jan.accuse.ev.purse.01
    ~ laid = laid + 1
    // the purse laid against him breaks a promise of silence, before the whole council
    { promised:
        ~ set_flag("broke_promise")
        jan.accuse.ev.purse.promise.01 # thought
    }
}
{ laid == 0:
    jan.accuse.ev.none.01
    wojt.accuse.nothing.01 # gesture:shrug
    -> refuse
}
~ temp motive = forged && (leaves || index)
~ temp full = him && motive && (link || gold || staff)
{
- accused != "kesselhut": -> end_wrong
- full && leaves: -> end_justice
- else: -> end_word
}

// Where did a scribe come by a dead man's note? From the miller, on a promise of silence.
= note_source
wojt.accuse.ev.note.01
* [choice.accuse.note.tell]
    jan.accuse.note.tell.01
    ~ set_flag("broke_promise")
    wojt.accuse.note.tell.01 # gesture:nod
* [choice.accuse.note.keep]
    jan.accuse.note.keep.01
    wojt.accuse.note.keep.01 # gesture:shrug
- ->->

// Refused: no ending; the wójt will not hear Jan again until the next day's session.
= refuse
~ refused_day = day
wojt.accuse.refused.01
-> END

// Justice: the leaves read aloud, Kesselhut held for the royal court, the house to his
// creditor, Mikołaj in holy ground, Jan confirmed as scribe.
=== end_justice ===
~ ending("justice")
{ accused_how == "pushed" && has_clue("C3"): wojt.end.justice.how.01 }
{ has_clue("C7"): wojt.end.justice.01 | wojt.end.justice.nolink.01 }
wojt.end.justice.02
kesselhut.end.justice.01 # speaker:kesselhut
wojt.end.justice.03 # gesture:point@town_hall
wojt.end.justice.04
{ has_flag("buried_wall"): wojt.end.justice.grave.01 }
{ has_flag("broke_promise"): wojt.end.promise.01 }
wojt.end.justice.05 # gesture:nod
jan.end.justice.01
-> END

// The councillor's word: the council will not condemn one of its own on a scribe's suspicion.
=== end_word ===
~ ending("word")
~ temp forged = accused_why == "forged"
~ temp proved = forged && ((has_clue("C13") && has_item("I11")) || (has_clue("C2") && has_clue("C1")))
{ has_item("I11"):
    ~ end_text = "end.word.text.leaves"
}
wojt.end.word.01 # gesture:shrug
{ proved: wojt.end.word.forged.01 | wojt.end.word.02 }
{ not forged: wojt.end.word.why.01 }
wojt.end.word.03
{ has_flag("broke_promise"): wojt.end.promise.01 }
kesselhut.end.word.01 # speaker:kesselhut
kesselhut.end.word.02 # speaker:kesselhut
jan.end.word.01
-> END

// The wrong man: the accused is taken; Kesselhut offers his support. The wójt says only what
// was laid before him.
=== end_wrong ===
~ ending("wrong")
{
- accused == "bartosz":
    ~ end_text = "end.wrong.text.bartosz"
    { has_clue("C6"): wojt.end.wrong.bartosz.01 | wojt.end.wrong.bartosz.nopurse.01 }
    wojt.end.wrong.bartosz.02
- accused == "sedziwoj":
    ~ end_text = "end.wrong.text.sedziwoj"
    { has_clue("C10"):
        wojt.end.wrong.sedziwoj.01
        wojt.end.wrong.sedziwoj.02
    - else:
        wojt.end.wrong.sedziwoj.nogold.01
    }
- accused == "wincenty":
    ~ end_text = "end.wrong.text.wincenty"
    wojt.end.wrong.wincenty.01
- else:
    ~ end_text = "end.wrong.text.agnieszka"
    wojt.end.wrong.agnieszka.01
}
wojt.end.wrong.01 # gesture:nod
kesselhut.end.wrong.01 # speaker:kesselhut
kesselhut.end.wrong.02 # speaker:kesselhut
jan.end.wrong.01
-> END
