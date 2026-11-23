// Items (RPG M3): what Jan says when he picks something up, looks at something, uses a thing
// on something, shows or gives it to someone, or puts two things together. Item ids are the
// case's (I1-I18, docs/story/case_drowned_scribe.md section 8); hotspot ids are story/items.json's.
// The lint checks every "I.." literal against items.json and that every hotspot has a look here.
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
//   show_aside(who, group, item)  "Show him something..." in a conversation (its own flow: lines only)
//   combine(a, b)              two items in the satchel, either order
// A choice labelled choice.show.* in a story knot opens the satchel; the item picked is in
// `shown` when the choice's branch runs (cancelled: the choices stay, nothing is chosen).
// Lines of pick_up / examine / use_on / combine are Jan's remarks over his head (or in the
// satchel); show_to and show_aside are said in the conversation panel.

VAR shown = ""

=== pick_up(item) ===
{
- item == "I5": jan.take.i5.01
- item == "I13": jan.take.i13.01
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
- target == "I5": jan.examine.i5.01
- target == "I8":
    { has_flag("note_dry"): jan.examine.i8.dry.01 | jan.examine.i8.01 }
- target == "I13": jan.examine.i13.01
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
// the body on its bier before the Fara (days 1-2, until the funeral: M5)
- target == "body":
    jan.examine.body.01
    jan.examine.body.02
    ~ add_clue("C3")
    jan.examine.body.03
- target == "grave_holy": jan.examine.grave.holy.01
- target == "grave_wall": jan.examine.grave.wall.01
- target == "churchyard": jan.examine.churchyard.01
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
-> show_reaction(who, group, item)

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
// (I13 is not used up: "a few groschen").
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
    }
- item == "I13" && group == "brewer":
    jan.buy.ale.01
    ambient.show.brewer.ale.01
- item == "I13": ambient.show.coin.01
- group == "guard": ambient.show.guard.01
- item == "I1" || item == "I5": ambient.show.seal.01
- item == "I2": ambient.show.letter.01
- else: ambient.show.other.01
}
-> DONE
