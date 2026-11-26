// Items (RPG M3, the case's content M6): what Jan says when he picks something up, looks at
// something, uses a thing on something, shows or gives it to someone, or puts two things
// together. Item ids are the case's (I1-I18, docs/story/case_drowned_scribe.md section 8);
// hotspot ids are story/items.json's. The lint checks every "I.." literal against items.json
// and that every hotspot has a look here.
//
// The game enters (src/game/items-play.ts):
//   pick_up(item)              the item is in the satchel now (it flew there): Jan's remark
//   examine(target)            an item in the satchel ("Look"), or a hotspot in the town
//                              (right-click, a long press, or a click on a fixed one)
//   use_on(target, item)       an item used on a fixed hotspot
//   show_to(who, group, item)  an item used on a person, outside a conversation: a conversation
//                              of its own. who = their story speaker id, or "" for everyone else
//                              (group = ambientGroup in story.ts). Give or show is decided here:
//                              a given item goes with take_item.
//   show_hub(who, group, item) "Show him something..." with one of the case's cast (M6): in the
//                              conversation's own flow, back to their choices (<knot>_opts)
//   show_aside(who, group, item)  "Show him something..." with anyone else (its own flow: lines only)
//   combine(a, b)              two items in the satchel, either order
// A choice labelled choice.show.* in a story knot opens the satchel; the item picked is in
// `shown` when the choice's branch runs (cancelled: the choices stay, nothing is chosen).
// Lines of pick_up / examine / use_on / combine are Jan's remarks over his head (or in the
// satchel); show_to, show_hub and show_aside are said in the conversation panel.
//
// Clue routes here (case section 5): C1 the register; C2 the register's index read with the
// spectacles (I3 on the register), the wax tablet (I6), the packet (I11); C3 the body; C4 the
// lantern (I4) and the spectacles (I3) where they lie; C5 the dried note; C6 the purse in the
// grain bin, searched while the miller is away; C7 the note's wax held to the mark over Pod
// Kotłem's door or on the bales (I8 on kettle_mark / bales); C8 Mikołaj's document chest; C9 the
// thread (I9) on the bales; C12 the letter (I2).

VAR shown = ""
// A few groschen (I13): eleven when the game starts; bread and ale cost one each, and the
// last one spent leaves the satchel.
VAR groschen = 11

=== function spend_grosz() ===
{ groschen > 0:
    ~ groschen = groschen - 1
}
{ groschen <= 0 && has_item("I13"):
    ~ take_item("I13")
    jan.buy.last.01
}

=== pick_up(item) ===
{
- item == "I3":
    jan.take.i3.01
    ~ add_clue("C4")
- item == "I4":
    jan.take.i4.01
    ~ add_clue("C4")
- item == "I5": jan.take.i5.01
- item == "I6": jan.take.i6.01
- item == "I9": jan.take.i9.01
- item == "I13": jan.take.i13.01
- item == "I14": jan.take.i14.01
- item == "I15": jan.take.i15.01
- else: jan.take.default.01
}
-> DONE

=== examine(target) ===
{
// items, in the satchel
- target == "I1": jan.examine.i1.01
- target == "I2":
    jan.examine.i2.01
    jan.examine.i2.02
    ~ add_clue("C12")
- target == "I3": jan.examine.i3.01
- target == "I4": jan.examine.i4.01
- target == "I5": jan.examine.i5.01
- target == "I6":
    jan.examine.i6.01
    jan.examine.i6.02
    ~ add_clue("C2")
- target == "I7":
    { has_flag("purse_opened"):
        jan.examine.i7.after.01
    - else:
        jan.examine.i7.01
        ~ set_flag("purse_opened")
        ~ give_item("I8")
        jan.examine.i7.02
    }
- target == "I8":
    { has_flag("note_dry"):
        jan.examine.i8.dry.01
        ~ add_clue("C5")
        // a lead to Barbara (case section 4: she cuts the town's seals)
        { not has_clue("C7"): jan.examine.i8.dry.02 }
    - else:
        jan.examine.i8.01
        jan.examine.i8.02
    }
- target == "I9": jan.examine.i9.01
- target == "I10": jan.examine.i10.01
- target == "I11":
    jan.examine.i11.01
    jan.examine.i11.02
    ~ add_clue("C1")
    ~ add_clue("C2")
    jan.examine.i11.03
- target == "I12": jan.examine.i12.01
- target == "I13":
    {
    - groschen >= 11: jan.examine.i13.01
    - groschen > 1: jan.examine.i13.02
    - else: jan.examine.i13.03
    }
- target == "I14": jan.examine.i14.01
- target == "I15": jan.examine.i15.01
- target == "I16":
    { has_flag("key_fished"): jan.examine.i16.01 | jan.examine.i16.hers.01 }
- target == "I17": jan.examine.i17.01
- target == "I18": jan.examine.i18.01
// hotspots in the town
- target == "groschen": jan.examine.groschen.01
- target == "keys": jan.examine.keys.01
- target == "desk":
    jan.examine.desk.01
    jan.examine.desk.02
- target == "register_chest":
    { has_flag("chest_open"): jan.examine.chest.open.01 | jan.examine.chest.01 }
- target == "register":
    jan.examine.register.01
    jan.examine.register.02
    jan.examine.register.03
    ~ add_clue("C1")
    jan.examine.register.04
    { not has_clue("C2"): jan.examine.register.05 }
// the body on its bier before the Fara (days 1-2, until the funeral: M5)
- target == "body":
    jan.examine.body.01
    jan.examine.body.02
    ~ add_clue("C3")
    jan.examine.body.03
- target == "grave_holy": jan.examine.grave.holy.01
- target == "grave_wall": jan.examine.grave.wall.01
- target == "churchyard": jan.examine.churchyard.01
// the bridge, the mill (M6)
- target == "spectacles": jan.examine.spectacles.01
- target == "lantern": jan.examine.lantern.01
- target == "hook": jan.examine.hook.01
- target == "wheel_grate":
    { has_flag("key_fished"):
        jan.examine.grate.after.01
    - else:
        jan.examine.grate.01
        jan.examine.grate.02
    }
- target == "grain_bin":
    {
    - has_flag("purse_found") || has_item("I7") || has_flag("promised_bartosz"): jan.examine.bin.empty.01
    - near("bartosz"): jan.examine.bin.watched.01
    - else:
        jan.examine.bin.01
        ~ set_flag("purse_found")
        ~ give_item("I7")
        ~ add_clue("C6")
        jan.examine.bin.02
    }
// Mikołaj's lodgings: the yard door, and his table and chest brought out into the light (M6)
- target == "lodgings_door":
    { has_flag("lodgings_open"): jan.examine.lodgings.open.01 | jan.examine.lodgings.01 }
- target == "mikolaj_desk": jan.examine.mdesk.01
- target == "tablet": jan.examine.tablet.01
- target == "doc_chest":
    jan.examine.docchest.01
    jan.examine.docchest.02
    ~ add_clue("C8")
    { not has_item("I9"): jan.examine.docchest.03 }
- target == "thread": jan.examine.thread.01
- target == "candle": jan.examine.candle.01
// Kesselhut's mark over Pod Kotłem's door, his bales at the Szmatruz (M6)
- target == "kettle_mark":
    jan.examine.mark.01
    { has_item("I8"): jan.examine.mark.note.01 }
- target == "bales":
    jan.examine.bales.01
    { has_item("I9"): jan.examine.bales.thread.01 }
    { has_item("I8") && not has_clue("C7"): jan.examine.bales.note.01 }
- else: jan.examine.default.01
}
-> DONE

=== use_on(target, item) ===
{
- target == "register_chest" && item == "I5":
    { has_flag("chest_open"):
        jan.use.chest.open.01
    - else:
        ~ set_flag("chest_open")
        jan.use.chest.keys.01
        jan.use.chest.keys.02
    }
- target == "register_chest": jan.use.chest.other.01
- target == "desk" && item == "I5": jan.use.desk.keys.01
// the index at the front of the register, too faded to read without his spectacles (C2)
- target == "register" && item == "I3":
    jan.use.register.i3.01
    jan.use.register.i3.02
    ~ add_clue("C1")
    ~ add_clue("C2")
- target == "wheel_grate" && item == "I15":
    { has_flag("key_fished"):
        jan.use.grate.after.01
    - else:
        jan.use.grate.01
        ~ set_flag("key_fished")
        ~ give_item("I16")
        jan.use.grate.02
    }
- target == "lodgings_door" && item == "I16":
    { has_flag("lodgings_open"):
        jan.use.lodgings.open.01
    - else:
        jan.use.lodgings.01
        ~ set_flag("lodgings_open")
        jan.use.lodgings.02
    }
// the note's wax held to Kesselhut's mark (C7, route B)
- (target == "kettle_mark" || target == "bales") && item == "I8":
    jan.use.mark.note.01
    ~ add_clue("C7")
    jan.use.mark.note.02
- target == "bales" && item == "I9":
    jan.use.bales.thread.01
    ~ add_clue("C9")
- target == "doc_chest" && item == "I9": jan.use.docchest.thread.01
- else: jan.use.default.01
}
-> DONE

=== combine(a, b) ===
{
- (a == "I8" && b == "I14") || (a == "I14" && b == "I8"):
    { has_flag("note_dry"):
        jan.combine.note.dry.01
    - else:
        ~ set_flag("note_dry")
        jan.combine.note.01
        jan.combine.note.02
    }
- (a == "I1" && b == "I2") || (a == "I2" && b == "I1"): jan.combine.letters.01
- (a == "I7" && b == "I8") || (a == "I8" && b == "I7"): jan.combine.purse.01
- (a == "I8" && b == "I10") || (a == "I10" && b == "I8"):
    jan.combine.seal.01
    ~ add_clue("C7")
- else: jan.combine.default.01
}
-> DONE

// An item on a person, outside a conversation (cursor-as-item, or the touch "Use"): Jan walks
// up and this is the conversation. Before the warden's questioning is done, it is the questioning.
=== show_to(who, group, item) ===
{ who == "watch_day" && not e1_done:
    watch.day.show.early.01
    -> watch_day
}
-> show_hub(who, group, item)

// One of the case's cast: their reaction, then their choices (M6). Anyone else: the reaction only.
=== show_hub(who, group, item) ===
{ who:
- "wojt": -> wojt_show(item)
- "kesselhut": -> kesselhut_show(item)
- "bartosz": -> bartosz_show(item)
- "agnieszka": -> agnieszka_show(item)
- "wincenty": -> wincenty_show(item)
- "priest": -> priest_show(item)
- "sedziwoj": -> sedziwoj_show(item)
- "dorota": -> dorota_show(item)
- "barbara": -> barbara_show(item)
- else: -> show_reaction(who, group, item)
}

// "Show him something..." in a conversation: the reaction only (an aside flow, no choices).
=== show_aside(who, group, item) ===
-> show_reaction(who, group, item)

=== show_reaction(who, group, item) ===
{ who:
- "watch_day": -> watch_day_show(item)
- else: -> ambient_show(group, item)
}

=== watch_day_show(item) ===
# pace:click
{ not e1_done:
    watch.day.show.early.01
    -> DONE
}
{
- item == "I1": watch.day.show.i1.01 # gesture:point@town_hall
- item == "I2": watch.day.show.i2.01 # gesture:cross
- item == "I5": watch.day.show.i5.01
- item == "I13": watch.day.show.i13.01 # gesture:shrug
- else: watch.day.show.other.01 # gesture:shrug
}
-> DONE

// Everyone who is not a story character. A grosz buys bread at a baker's, ale at a brewer's
// (spend_grosz: the last one leaves the satchel).
=== ambient_show(group, item) ===
# pace:auto
{
- item == "I13" && group == "baker":
    { has_item("I17"):
        ambient.show.baker.full.01
    - else:
        jan.buy.bread.01
        ambient.show.baker.bread.01
        ~ give_item("I17")
        ~ spend_grosz()
    }
- item == "I13" && group == "brewer":
    jan.buy.ale.01
    ambient.show.brewer.ale.01
    ~ spend_grosz()
- item == "I13": ambient.show.coin.01
- group == "guard": ambient.show.guard.01
- item == "I1" || item == "I5": ambient.show.seal.01
- item == "I2": ambient.show.letter.01
- else: ambient.show.other.01
}
-> DONE