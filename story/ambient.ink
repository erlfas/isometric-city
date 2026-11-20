// Everyone who is not a story character: a reply by trade group and time of day, then the
// choice of asking for the town's talk (a rumour) or taking leave. The stable's crew give
// only the reply (docs/rpg_plan.md section 1: they are ambient, generic only).
//
// group: guard | merchant | clergy | craft | food | labour | stable (src/game/story.ts ambientGroup)
// period: morning | afternoon | evening

=== ambient(group, period) ===
{
- group == "guard":
    {shuffle:
    - {period == "morning": ambient.guard.morning}{period == "afternoon": ambient.guard.afternoon}{period == "evening": ambient.guard.evening}
    - ambient.guard.01
    - ambient.guard.02
    }
- group == "merchant":
    {shuffle:
    - {period == "morning": ambient.merchant.morning}{period == "afternoon": ambient.merchant.afternoon}{period == "evening": ambient.merchant.evening}
    - ambient.merchant.01
    - ambient.merchant.02
    }
- group == "clergy":
    {shuffle:
    - {period == "morning": ambient.clergy.morning}{period == "afternoon": ambient.clergy.afternoon}{period == "evening": ambient.clergy.evening}
    - ambient.clergy.01
    - ambient.clergy.02
    }
- group == "food":
    {shuffle:
    - {period == "morning": ambient.food.morning}{period == "afternoon": ambient.food.afternoon}{period == "evening": ambient.food.evening}
    - ambient.food.01
    - ambient.food.02
    }
- group == "labour":
    {shuffle:
    - {period == "morning": ambient.labour.morning}{period == "afternoon": ambient.labour.afternoon}{period == "evening": ambient.labour.evening}
    - ambient.labour.01
    - ambient.labour.02
    }
- group == "stable":
    {shuffle:
    - {period == "morning": ambient.stable.morning}{period == "afternoon": ambient.stable.afternoon}{period == "evening": ambient.stable.evening}
    - ambient.stable.01
    - ambient.stable.02
    }
    -> END
- else:
    {shuffle:
    - {period == "morning": ambient.craft.morning}{period == "afternoon": ambient.craft.afternoon}{period == "evening": ambient.craft.evening}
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
