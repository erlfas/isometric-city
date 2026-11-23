// Everyone who is not a story character: a reply by trade group and time of day, then the
// choice of asking for the town's talk (a rumour) or taking leave. The stable's crew give
// only the reply (docs/rpg_plan.md section 1: they are ambient, generic only).
//
// group: guard | merchant | clergy | craft | baker | brewer | butcher | labour | stable
//        (src/game/story.ts ambientGroup)
// period: morning (5-12) | afternoon (12-17) | evening (17-21) | night (21-5); or, for someone
//         taking part in a story event at its place (src/game/events.ts eventPeriod), funeral
//         (a mourner at the bier or the grave) | council (a councillor in session): only a line
//         that fits, no rumours, no trade talk.
// The time-of-day line is one of the shuffle's options; the two numbered lines of each
// group must read right at any hour.
//
// Chatter paces itself (# pace:auto): each line goes on after its voice or reading time.

=== ambient(group, period) ===
# pace:auto
{ period == "funeral":
    {shuffle:
    - ambient.funeral.01
    - ambient.funeral.02
    - ambient.funeral.03
    }
    -> END
}
{ period == "council":
    {shuffle:
    - ambient.council.01
    - ambient.council.02
    }
    -> END
}
{
- group == "guard":
    {shuffle:
    - {period == "morning": ambient.guard.morning}{period == "afternoon": ambient.guard.afternoon}{period == "evening": ambient.guard.evening}{period == "night": ambient.guard.night}
    - ambient.guard.01
    - ambient.guard.02
    }
- group == "merchant":
    {shuffle:
    - {period == "morning": ambient.merchant.morning}{period == "afternoon": ambient.merchant.afternoon}{period == "evening": ambient.merchant.evening}{period == "night": ambient.merchant.night}
    - ambient.merchant.01
    - ambient.merchant.02
    }
- group == "clergy":
    {shuffle:
    - {period == "morning": ambient.clergy.morning}{period == "afternoon": ambient.clergy.afternoon}{period == "evening": ambient.clergy.evening}{period == "night": ambient.clergy.night}
    - ambient.clergy.01
    - ambient.clergy.02
    }
- group == "baker":
    {shuffle:
    - {period == "morning": ambient.baker.morning}{period == "afternoon": ambient.baker.afternoon}{period == "evening": ambient.baker.evening}{period == "night": ambient.baker.night}
    - ambient.food.01
    - ambient.food.02
    }
- group == "brewer":
    {shuffle:
    - {period == "morning": ambient.brewer.morning}{period == "afternoon": ambient.brewer.afternoon}{period == "evening": ambient.brewer.evening}{period == "night": ambient.brewer.night}
    - ambient.food.01
    - ambient.food.02
    }
- group == "butcher":
    {shuffle:
    - {period == "morning": ambient.butcher.morning}{period == "afternoon": ambient.butcher.afternoon}{period == "evening": ambient.butcher.evening}{period == "night": ambient.butcher.night}
    - ambient.food.01
    - ambient.food.02
    }
- group == "labour":
    {shuffle:
    - {period == "morning": ambient.labour.morning}{period == "afternoon": ambient.labour.afternoon}{period == "evening": ambient.labour.evening}{period == "night": ambient.labour.night}
    - ambient.labour.01
    - ambient.labour.02
    }
- group == "stable":
    {shuffle:
    - {period == "morning": ambient.stable.morning}{period == "afternoon": ambient.stable.afternoon}{period == "evening": ambient.stable.evening}{period == "night": ambient.stable.night}
    - ambient.stable.01
    - ambient.stable.02
    }
    -> END
- else:
    {shuffle:
    - {period == "morning": ambient.craft.morning}{period == "afternoon": ambient.craft.afternoon}{period == "evening": ambient.craft.evening}{period == "night": ambient.craft.night}
    - ambient.craft.01
    - ambient.craft.02
    }
}
-> talk

= talk
// Sticky (+): once-only choices would be used up for every later conversation.
+ [choice.ambient.news]
    jan.ambient.news.01
    {shuffle:
    - ambient.rumour.01
    - ambient.rumour.02
    - ambient.rumour.03
    - ambient.rumour.04
    - ambient.rumour.05
    - ambient.rumour.06
    - ambient.rumour.07
    - ambient.rumour.08
    }
    -> END
+ [choice.ambient.bye]
    jan.ambient.bye.01
    -> END
