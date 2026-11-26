# Plan: The Scribe of Lublin (main character, dialogue, items, mystery)

This turns the city simulation into a story game. The player is **Jan of Sandomierz**, a scribe newly arrived in Lublin in 1392. He solves the death of his predecessor by walking the living town, talking to its people and collecting evidence.

- Story content: [`docs/story/case_drowned_scribe.md`](story/case_drowned_scribe.md) (the case document; accepted 2026-11-15).
- Status: **M2 built** on branch `rpg-m2` (2026-11-20), reviewed and the review's fixes in (2026-11-20). **M3 built** on branch `rpg-m3` (2026-11-20; see its "as built"), reviewed and the review's fixes in (2026-11-20). Updated 2026-11-20 for the stable, the wagon and riding. **M4 built** on branch `rpg-m4` (2026-11-21; see its "as built"). **M5 built** on branch `rpg-m5` (2026-11-21; see its "as built"). **M6 built** on branch `rpg-m6` (2026-11-24; see its "as built").

---

## 1. Decisions (from the design grilling, 2026-11-14/15)

**Jan.** Jan of Sandomierz, about 25, trained at Prague. He has a dry, observant voice in his examine lines and no voice acting.
- He lodges in `p_001_player_workshop`; its residents and workers are moved out.
- He gets a new kit, `char_scribe`.
- He has no hunger or thirst meters; sleeping skips to the next dawn and autosaves.

**Controls.**
- Moving: click-to-move on the nav grid, with WASD as secondary.
- Left-click does the obvious action: walk, talk, pick up, open.
- Right-click examines.
- Touch: tap acts, long-press examines.

**Camera.** It stays on Jan. Panning is temporary and snaps back. The free camera, following, landmark jumps, time jumps and the needs/schedule inspector are gone from the player's screen and stay only as debug hashes. There is no sandbox mode.

**Citizens.** Tapping or clicking a citizen shows a card with their name and trade and a "Talk" button. It never shows their needs or schedule.

**Time.** One fixed speed (1 real s = 1 sim min). The clock pauses while a conversation, the satchel or the journal is open.

**Dialogue.** The branching is hand-written in **Ink** and run by `inkjs`. **Every spoken line lives in JSON, not in Ink** (decided 2026-11-15, ready for ElevenLabs voices later):
- A line in Ink is only an id with an optional speaker, e.g. `bartosz.purse.03`.
- `story/lines.en.json` holds every line: `{ id, speaker, text, voice: { voiceId, file, durationMs } }`. The voice fields start empty. This covers story lines, choice labels, examine remarks, item descriptions, ambient replies and rumours.
- At runtime the game looks up each id, shows the text, and plays `voice.file` if present (pacing the line by `durationMs`). Otherwise it pauses for a reading time.
- `scripts/voice_export.mjs` writes the lines per speaker for batch generation. `scripts/voice_import.mjs` writes the audio paths and durations back in. Audio goes in `public/voice/<id>.mp3`.
- Speakers, with their names, trades and a voice description for casting, are in `story/speakers.json`.

Other dialogue decisions:
- The story has 8 named characters. Ambient citizens get a few generic lines by trade and time of day, plus rumour lines.
- When a conversation starts, Jan and the other person turn to face each other. The camera eases in over about 0.5 s to zoom ≈10, framing both full figures above the panel, and the town around is slightly dimmed. When it ends, the camera eases back.
- The panel at the bottom shows a portrait rendered automatically from the speaker's model (Jan and the speaker alternate), the speaker's name and trade, the line, and numbered choices (mouse or keys 1–9).
- "Show him something…" is a standing option in every story conversation.
- Body language: one shared talking loop, plus one-off gestures triggered from Ink tags (shrug, cross oneself, point, turn away, nod).

**Items.**
- About 18 hand-placed items. Hovering one outlines it and shows its name.
- Left-click: Jan walks over, bends or reaches (one ground animation, one table animation), and the icon flies to the satchel button. Jan says a one-line remark in a speech bubble.
- **Satchel.** A leather scribe's satchel, opened with the button bottom-left, I or Tab. It has unlimited slots. The selected item turns slowly in 3D with Jan's description beside it.
- **Using an item.** Choose it, and the cursor becomes the item. Hovering a target names the action ("Show florin to Sędziwój"), clicking does it, and right-click or Esc cancels. The target decides whether the item is used, given or shown.
- **Combining.** Drag one item onto another in the satchel. Combinations that need the world (drying the note) work by using the item on the fire or a candle.
- Puzzles are grounded in what was possible in 1392 and always hinted. There are no dead ends.
- Item props are built in `build_assets.py`, and icons are rendered from the same models.

**Journal.** Clues are written in automatically, with their source. The accusation is made before the council: who, how and why, plus evidence. There are three endings: justice / the councillor's word / the wrong man.

**Saving.** One slot in `localStorage`: story state, the clock, the day, Jan's position, the satchel and the journal. It autosaves on sleep and at story milestones. The title screen has Continue / New game. On load, the clock is set to the saved time (`setTime` re-seats everyone).

**Story controls.** The story can override a story character's routine and schedule timed events. The case runs over 3 days (day 2 funeral, day 3 fair and council), with no deadline after that.

**Language.** English for dialogue and UI, with authentic personal and place names.

**Arrival and riding (decided 2026-11-20, after the stable plan landed).**
- Jan arrives on day 1 on the **travelling wagon** and climbs down outside the Kraków Gate at its 10:00 stop. The game starts there, not at matins.
- Sędziwój keeps the night watch, so the **day watchman** at the gate questions Jan as the dialogue tutorial (I1, the letter). Jan meets Sędziwój at the gate after compline.
- The day-1 events (lodging, the town hall, the body in the Fara) shift later to fit.
- **Riding** is the stable plan's milestone M6, built after RPG M1 is merged on `player.ts`.
  - Jan hires a palfrey at the stable and rides **outside the walls only**.
  - He dismounts at a gate, and the horse waits at a hitching post.
  - He can't talk to anyone from the saddle.
  - Riding makes the mill and the footbridge quicker to reach. No clue or puzzle needs a horse.
- The stable's horses and crew are ambient: they give only the generic replies, except the stablemaster (below). The `follow=wagon` hash stays as a developer hash.

**Riding (as built, stable plan M6, 2026-11-20; `src/game/riding.ts`).**
- The stablemaster, Dobiesław Ruś, is a story speaker (`story/stablemaster.ink`, knot `stablemaster`): he lends the council's grey palfrey Siwek free (Ink `horse("lend")`; a groom saddles him at the yard post) and takes him back (`horse("return")`). Ink reads `horse_state` ("stable", "saddling", "out", "fetched", "returning": a groom is still bringing him in, and he can be lent again at once) and `horse_fetched` ("dark" or "long": why he was last fetched). He keeps to the yard while he works (stable-crew.ts `workOutdoors`).
- A horse never passes a town gate, day or night: a ride to a point inside the walls ends at the gate's hitching post (M there ties him), with a toast; a groom fetching him leads him along a horse route outside the walls. The wicket question does not arise.
- Talk from the saddle: the card's Talk gets Jan down first, then he walks up. Items in town are out of a horse's reach anyway.
- Left alone (Jan away) an hour into the curfew or for 6 sim hours, a groom leads him home (a toast when the gates shut while he is out); Jan must ask the stablemaster again, who says which it was. Riding to a door stops him 2-3 m out and to one side; Jan walks in.
- Keys: M gets up / down (D steers, so it could not), Shift / Ctrl change the gait; the phone has a riding bar.
- Save (M4): `riding.state()` / `restore(s)` give the slot's `horse: { lent, mounted, x, z, heading, tiedTo?, fetched?, fetchedWhy?, leftH? }` (restore snaps him to rideable ground and puts Jan in the saddle only from out of doors); wired in M4 (`save.ts`).

### Defaults taken in this plan (change if wrong)

- **Keys:**
  - WASD moves Jan.
  - Arrow keys and drag pan the camera temporarily; it snaps back after 3 s or when Jan moves.
  - Q/E rotate.
  - Space pauses (no other menu).
  - I/Tab open the satchel; J opens the journal.
  - Esc cancels or closes; holding C peeks into buildings.
  - 1–9 pick dialogue choices.
  - The stale "[E]" hover hint is dropped.
- **Journal layout:** a two-page book.
  - Left page: *People*, one entry per character met, with what they claimed.
  - Right page: *Findings*, clue lines grouped by question (How did he die? Who did he meet? What was taken?).
  - A third tab, *The Case*, shows the accusation sheet, available at a council session.
- **Dialogue audio:** no voices or blips. Town sound ducks by 6 dB while the panel is open, and a page-turn sound plays on each line. The music bus is unchanged.
- **Title screen:** a painted concept-art panorama behind three buttons (Continue, New game, Credits).

---

## 2. Architecture

New code goes in `src/game/` and leaves the engine generic. The engine gains a few small public hooks.

| Module | Job |
|---|---|
| `src/game/player.ts` | Jan as a sim citizen with `controlled: true`. Click-to-move builds a `Dest` and calls a new public `sim.driveTo(id, dest)`. WASD sets the desired velocity in the sim's steering, with the nav grid as walls. `life.ts` skips controlled citizens. |
| `src/game/interact.ts` | Hover picking over citizens, items and inspectable objects (`Hotspot` list), cursor modes (normal / holding an item), action labels, walk-then-act queue. |
| `src/game/story.ts` | Owns the `inkjs` `Story`: variables shared with the game (`has_item`, `clue`, `day`, `hour`, flags), external functions (`give_item`, `take_item`, `add_clue`, `set_flag`, `override_routine`, `gesture`), and knot entry points per character. |
| `src/game/events.ts` | Timed and flag-triggered events from the case document §6 (E1–E7), run on the sim clock. |
| `src/game/inventory.ts` | Satchel contents, combine recipes, the item → Hotspot placement table. |
| `src/game/journal.ts` | Clues (`C1..C13`), people met, the proof-set check (case §5). |
| `src/game/save.ts` | Saves and loads one slot; the format has a version number. |
| `src/game/ui/*.ts` | DOM panels: dialogue, satchel (with a small Three.js viewport for the turning item), journal, citizen card, title screen, hint toasts. Plain DOM, like `inspector.ts`. |
| `src/game/portraits.ts` | Renders head-and-shoulders portraits and item icons offscreen once at load, cached as data URLs. |
| `story/lines.en.json`, `story/speakers.json` | Every spoken or displayed line by id, with empty voice slots; speakers with voice descriptions. Copied to `public/story/` at build time. |
| `src/game/lines.ts` | Looks up line ids, adds the voice playback hook (an audio bus in `audio.ts`) and reading-time pacing. |
| `story/*.ink` | Branching only; outputs line ids. One file per character plus `main.ink` (opening, endings, the council). Compiled to `public/story/main.json` by `scripts/build_story.mjs` (`inkjs/compiler`), which runs in `npm run dev` and `npm run build`. |

**Engine changes:**
- `simulation.ts`: `driveTo`, a `controlled` flag, desired velocity for WASD, routine overrides (`overrideBlock(id, block, until)`), gatherings (funeral, council).
- `three-renderer.ts`: replace `followingCitizen` with `focusCitizen` (always Jan), conversation framing (zoom/ease/dim), temporary pan.
- `cutaway.ts`: keys on Jan instead of the followed citizen.
- `citizen-crowd.ts`: per-citizen look override (the hero and the story cast), facing control.
- `life.ts`: skips controlled citizens and honours overrides.
- `main.ts`: removes follow, the inspector, landmark jumps and time jumps from the player's screen; `debug-hooks.ts` keeps them behind the hash.
- `audio.ts`: the dialogue duck.

---

## 3. Milestones

Each milestone ends playable and checked with `shoot.mjs`/`probe.mjs`, `npm run check` and `check_models.py`, then committed. M1–M3 plus the gate scene (E1) form the **vertical slice**: stop there and judge the feel of the game with the user before M4.

### M1 — Jan in town
- Jan exists as a controlled citizen (a scribe-looking variant of the merchant kit until M7), spawning at `gate_krakow`. From M2, he steps off the wagon there at 10:00 on day 1.
- **The M1 branch is rebased onto main after the stable plan (`d2fdb3e`).** `generate_city_plan.py` and `simulation.ts` both changed. The rebase regenerates the city plan so that both Jan's lodging change and the stable stay, and `follow=wagon` must keep working alongside `focusCitizen`.
- Click-to-move and WASD; the camera stays on Jan; temporary pan.
- The citizen card replaces following and the inspector. The developer controls move behind debug hashes, and peeking keys on Jan.
- `p_001_player_workshop` is emptied of its residents and workers (in the plan generator), and Jan's bed is his slot.
- Gates shut at compline, with a wicket that only dialogue opens. Jan can't leave the walls after curfew without it.
- **Checks:**
  - `nav_check` passes.
  - Click 20 random reachable points: Jan arrives at every one (scripted in `probe.mjs`).
  - Draw calls and fps within 3% of `d2fdb3e` (main with the stable).

### M2 — Dialogue
- `inkjs` plus the build script, the dialogue panel, the conversation camera, facing, the talk loop and gestures, auto-rendered portraits, the clock pause and the audio duck.
- Ambient-citizen generic replies.
- Content: E1, the wagon arrival and the day watchman's questioning, written in Ink as the test case.
- **Checks:** a screenshot of the panel mid-conversation; the story lint (§4) runs.
- **As built (2026-11-20):**
  - The opening fades in with Jan standing beside the halted wagon at 10:00 (`src/game/opening.ts`). He is not carried as a passenger: the wagon's riders belong to `wagon.ts`, and its position is a function of the clock, so `setTime(10)` puts it at its stand (8:30 departure + 90 min). The warden is the day guard posted at `gate_krakow`, cast as `watch_day` ("Mszczuj").
  - Debug hashes skip the opening and keep M1's start (perf and `jan_check` unchanged); `#opening` forces it.
  - Pacing (after review): story conversations wait on every line for a click, tap or Space (a pulsing ▸), as does any line with a `# hint:`; ambient chatter goes on by itself (voice `ended`, else 1.6 s + 70 ms a character). A knot sets it with `# pace:click|auto` at its top. A second click within 280 ms of a new line is ignored (double-clicks skipped lines). The last 6 lines can be looked back on (up arrow or the "…" button).
  - The clock holds (`sim.holdClock`/`releaseClock`, a counter for the satchel and journal later) but citizens keep moving: a full pause froze the town mid-stride.
  - Zoom 10 kept: the full figures read well. The camera's pan, zoom and turn are locked while talking. Whatever stands between the camera and either speaker is ghosted, a town gate included, but only inside the pair's screen rectangle (the gate tower filled the frame).
  - Someone the game cannot hold (called to the wagon, leading a horse) or carried is not talked to: a toast says why and the card greys Talk out. The postilion can be talked to while the wagon stands. A conversation ends if the partner is taken away (indoors, onto the wagon, > 3.5 m). Jan stops when it opens; tapping elsewhere or Esc while he walks up calls it off; a walk-up that cannot get there gives up with a toast.
  - Esc before the end of E1: the warden calls after Jan once and goes back to his post; talking to him there starts the questioning again (`e1_done` is set only at the real end).
  - All game text (UI labels, toasts, hints, fallbacks) is in `story/lines.en.json`, through `L(id)`; hints have `.keys` / `.touch` wordings. Jan's aside about Mikołaj's letter is a `# thought` (a toast), not said to the warden. Ambient lines have a `night` bucket (21–5) and separate baker / brewer / butcher groups.
  - Voices: one reused audio element; the next line's file is fetched ahead; ambient speakers voiced either sex have `voice.variants` (m / f) chosen by the citizen.
  - Sędziwój's night wicket stays an automatic toast (now a line id).
  - Two generated names fixed in `generate_city_plan.py` (same RNG draws, so only names changed in `city_plan.json`): "Polska" → "Dobrochna", the epithet "Złotnik" → "Rymarz" (it gave a stonemason "Barbara Złotnik", read as the story's goldsmith).

### M3 — Items
- Hotspots (items plus inspectable fixed objects), hover outline and label, pick-up animations and the fly-to-satchel effect.
- The satchel panel with a turning 3D view, cursor-as-item, use/give/show by target, combining.
- Item props I1–I18 built in `build_assets.py` (`items.glb`), with icons rendered from them.
- Content: the tutorial items I1, I2, I5, I13; the register examine (C1).
- **Vertical slice review with the user.**
- **As built (2026-11-20):**
  - Data: `story/items.json` (I1–I18 with name / description line ids, `verb` show | give for the hover label, flag `variants` such as the dried note, `start` items; the hotspots in the town with position, models, `if` / `unless` flags, `reach`, stand point). What happens is Ink, `story/items.ink`: `pick_up(item)`, `examine(target)`, `use_on(target, item)`, `show_to(who, group, item)` (an item used on a person: a conversation of its own), `show_aside(who, group, item)` (the standing "Show him something..."), `combine(a, b)`. A story choice labelled `choice.show.*` opens the satchel itself and its branch reads the Ink variable `shown` (E1's letter step).
  - Models: `build_assets.py build_items` → `items.glb`, one node per item (`item_I1`..`item_I18`, real size, base at the origin) and the hotspot props (`spot_desk`, `spot_chest`, `spot_chest_open`, `spot_register`), built only from materials the town already has (same names and values), so they join existing batches. They are placed in the static batches (`populateCityScene`'s `extras`, `put()`), shown and hidden per placement, cast no shadows, and items are left out of the nav grid.
  - Icons and the turning view: rendered at runtime from the same models by a small WebGL renderer of `item-views.ts` (its own canvas, scene and plain material copies), made the first time a picture is wanted and cached as data URLs. Chosen over baking in Blender: the same models, textures and lighting as the town, nothing to rebuild when an item changes, no Blender render pass in the build; the cost is a second WebGL context (only once the satchel or a pick-up is used) and ~2 ms an icon.
  - Hotspots: screen-space picking (26 px, 38 px on touch); the hovered one gets a gold outline (a hull pushed out along smoothed normals, 2–3 draw calls, only while hovered) and a label by the mouse; with an item in hand the label names the action ("Show the letter of appointment to Klemens", "Use the register keys on the register chest"). Items glint now and then within 16 m of Jan (DOM, no draw call); the first glint brings a controls hint. Touch: the first tap outlines and opens a card (Take / Look, 44 px), a second tap or Take acts, a long press looks.
  - Left-click on an item: Jan walks to its stand point, bends (`reach_ground`) or reaches across the table (`reach_table`, new gestures), the item leaves the town at the moment of the grab and its icon flies to the satchel button, then his remark. Left-click on a fixed hotspot walks over and looks; right-click (long press) looks from where he stands. Remarks are a speech bubble over Jan (click-through; in the satchel while it is open), voice slots like every line.
  - The satchel: button bottom left (hidden during conversations), I / Tab, Esc. It holds the clock (`sim.holdClock`, counted), ducks the town like a conversation (`audio.setSatchel`), locks the camera, stops Jan. Use takes the item in hand (cursor = its 32 px icon, a chip names it with a put-back button), Look runs Ink `examine`; tiles combine by drag or by tapping one with an item in hand. Opened from a conversation it shows Show / Back, and the dialogue panel steps aside meanwhile.
  - Tutorial content: Jan starts with I1 and I2. **Deviation:** the groschen (I13) are not start inventory but lie by the wagon's step, fallen from his purse on the road: the opening then teaches picking up in the first minute. **Deviation:** the wójt is cast only in M5, so the register keys (I5) wait on the scribe's desk with his note, and the desk and the register chest stand in the town hall's arcade (the town hall has no interior; the market spot there is withdrawn). M5/M6 can move the hand-over to the wójt's Ink (`give_item("I5")`) and the desk indoors. Keys on the chest open it (`chest_open`: the open chest model, the register on the desk); looking at the register gives C1 (four lines). E1's letter is shown from the satchel (anything else is turned away); "Show him something..." before the questions is answered "first things first"; after E1 the warden reacts to I1, I2, I5, I13 and anything else. Ambient people react by trade group; a grosz at a baker's buys a loaf (I17), at a brewer's a mug. Combining: the wet note (I8) and the candle (I14) dry the note (`note_dry`, its name and description change); I1 + I2 is a remark.
  - Engine: `populateCityScene(plan, extras)`, `renderer.setPlacementVisible` / `placementBounds` / `placementParts`, `sim.withdrawMarketSpots`, `sim.placeControlled` (tests), `audio.setSatchel` / `itemSound`, two gestures, the right mouse button no longer taps (touch.ts).
  - Checks: `scripts/items_check.mjs` (desktop and phone, every step above, `--shots`), `dialogue_check` plays E1's letter through the satchel, `story_lint` checks items both ways (items.json ↔ lines ↔ items.glb ↔ Ink).
  - Draw calls (`perf.mjs`, base `9ce55a4` → M3): start view 65 → 67 (the groschen lie in it: their two materials' batches are drawn there now), Rynek close-up 82 → 82, whole town 227 → 226 (ferns and reeds now share their batch), the desk close-up `cam=0.6,4.6,12,1` 22 → 26 (its props' materials), the groschen close-up 48 → 50. With nothing of the items in view, no change; fps within the runs' noise. While something is hovered the outline adds 2–3 calls; the satchel's view is its own context.
  - Open: M6's interiors (lodgings, mill, friary library) need items inside a cutaway; the journal (M4) will list the clues the toast only notes now.
- **Review fixes (2026-11-20, two judges: code and play):**
  - Hidden placements: `StaticBatches` keeps the story's hidden set (`setPlacementVisible`) apart from the cutaway's (`setPlacementCut`); a placement is drawn only when in neither. The occluder tests and the cutaway skip story-hidden placements, so a taken item or the shut chest's model is never ghosted back, and a flag's refresh no longer shows the batch copy of a ghosted one.
  - Picked up = the story flag `taken.<hotspot>` (saved with the flags; `GameStory.setFlag`). `story_lint` checks every flag `items.json` reads and every `has_flag("x")` against the Ink's `set_flag`s (or `taken.<item hotspot>`), `stand` / `yaw` / `scale` as numbers, `inline` and `sound`.
  - Calling things off: Esc, WASD or a tap elsewhere end the walk to a hotspot and the reach before the hand is there (the item stays). The satchel opened during a reach lets it finish first (the item goes in, selected, its remark in the satchel); still walking, he stops. The pick-up remark is said at the grab (a conversation opening before the gesture ends no longer loses it). The item in hand goes back when a conversation (or the walk up to one) starts; I / Tab while talking or walking up to someone bring a toast ("Not now: I am talking.") and keep the walk-up; I held down opens the satchel once. The opening's warden waits while the satchel is open. A remark clearing no longer stops a conversation's voice (`audio.stopVoice(serial)`). Android's contextmenu after a long press is ignored; the hover label goes when the mouse leaves the page or the window.
  - Labels: items and hotspots have in-sentence names (`inline` line ids: "Give a few groschen to ...", "Use the register keys on the register chest"); with an item in hand, Jan himself is a target ("Look at ..."; the click looks). Pick-up sounds from `items.json` (`sound: metal`). The touch card goes below the hotspot when above it would cover Jan.
  - The items hint waits for two quiet seconds (no toast to replace) and not while the gates are shut.
  - Seen: the groschen are bright silver discs (the birch's pale untextured material) on a small dark leather scrap, drawn at 2.4x; the glint is a 30 px core with 54 px rays at full strength, every 1.6 s until the first pick-up (then 3.2 s). `reach_ground` is a crouch (the figure sinks, one thigh forward, deeper bend, the right hand forward to the ground, the book arm tucked back); `reach_table` leans further with the arm across the table. During a reach Jan is drawn up to 0.45 m nearer the item, eased in and out (`items-play.ts`; render only: the simulation's position is reset every frame and never no-clip), so his hand gets there from the walkable cell a desk keeps him on. The scribe's book and scroll stay in his hands (kit props; stowing them needs a kit variant switch).
  - Under a building: standing under one in the way or within 1.2 m of its edge (an arcade, a jetty; rays up through its parts, cached per 0.25 m), it is cut away above 2.4 m over his feet and only its ground storey ghosts (`CutTarget.below`, the cutaway shader's `uFadeBelow`), instead of the whole town hall dithering over the desk.
  - No per-frame allocations left in the items' hot paths (`renderer.worldToScreenTo`, a reused glint list and stamps, the hover label rebuilt only when it changes, the remark bubble and label measured once per text); `said` and the remark history keep the last 200; dead code removed.
  - Not changed: the groschen stay a metre from Jan's spawn rather than at the wagon's step (the step is behind the wagon from the opening camera; between Jan and the wagon they would be hidden behind him). Buying bread does not spend a grosz and the candle's look is generic (M6). Textured materials still keep their own batches in the desk close-up (merging through the town's texture tint is a perf change of its own), and the desk and chest cast no shadow (spot props join the caster meshes only with a shadow-cost check).
  - Draw calls after the fixes (`perf.mjs`): start view 66, Rynek close-up 82, whole town 227 (M3: 67 / 82 / 226), desk close-up `cam=0.6,4.6,12,1&pause&hour=11` 26.

### M4 — Journal, sleep, saving
- The journal book (People / Findings / The Case), clue logging with source, the proof-set check.
- Sleeping in Jan's bed skips to matins (a fade, `setTime`, and everyone re-seats).
- The save slot, autosave and the title screen.
- **Check:** save mid-day 1, reload, and the state is identical (scripted diff of the story and save state).
- **As built (2026-11-21, branch `rpg-m4`):**
  - The case as data: `story/case.json` (C1–C13 with the line of their journal text, the question each answers, `key` for the full proof's; the proof sets; `best` = C13; named places with a radius, the first within reach wins), copied by `build_story.mjs`, checked by `story_lint` (C1–C13 each once, every id a line, proof sets name only clues, every Ink `add_clue` a clue). The lint and the journal read the same file (plan section 4: §5 as JSON; §8 is still items.json).
  - The journal (`journal.ts`, `journal-play.ts`, `ui/journal-panel.ts`): a book over the town (button above the satchel's with a mark for new entries, J; Esc / J close, the arrows or 1–3 turn the tabs; I / J switch between it and the satchel, one open at a time). Like the satchel it holds the clock (counted), ducks the town (`audio.setJournal`), locks the camera, stops Jan, and is refused with a toast while talking or walking up to someone.
    - *Findings*, by question (How did he die? / Whom did he meet? / What was taken, and why?): each clue with its source, "Town register, at the town hall. Day 1, at terce.". The source is `story.source`, set by the conversation (the person) and by the items' asides (the hotspot or the item looked at); the place is the one Jan stands at, the time the canonical hour.
    - *People*: every story speaker Jan has talked with (not the ambient townsfolk), with the conversation's portrait, where and when first met, and what they claimed: Ink `journal("<line id>")` (new EXTERNAL in `shared.ink`), noted once per line. The warden and the stablemaster have two claims each now.
    - *The Case*: the three proof sets, shown or not, with the found clues that go towards each; a verdict line (nothing / a motive only / something but no motive / enough to accuse / full proof with the leaves) and when the council sits. The accusation itself is M6.
    - A clue noted brings a toast ("Noted in my journal."); the first one the journal hint instead.
  - Sleep (`sleep.ts`): in his lodging, **from vespers (18:00) to matins only** (deviation: sleeping by day would skip a whole day), a "Sleep until matins" button; Jan walks to his bed and lies down, the screen fades, `sim.skipTo(5)` runs the unwrapped clock on (the day advances; everyone is seated for the hour), the item in hand goes back, the gates follow the clock and any wicket pass is gone, Siwek, if out, was fetched home in the night (`fetched`, "dark": the stablemaster's words), the horses re-place (`horses.resync`; the crew drops its jobs on the jump), Jan is put in his bed (`restInBed(id, settle)`), the game saves, and it fades in on his waking thought.
  - The save (`save.ts`): one slot, `localStorage["lublin1392.save"]`, `v: 1` (anything else is refused: "old" for a lower version, "bad" otherwise; also a damaged Ink state). It holds the unwrapped clock and hour, the story (`GameStory.snapshot`: inkjs state JSON, flags with `taken.*`, satchel in order, clues, the game's start), Jan (position, the building he is in, in bed or not), the item in hand and the one selected, the journal, open wickets (`passState`), the opening (`done`, or `resume`: the warden's questioning still to finish, as after Esc), the horse (`riding.state()`), the camera's turn and zoom. Portraits of those met go under `lublin1392.portraits` (best effort). Everything in try / catch: without storage the title says so and the game runs unsaved.
    - Load (`applySave`): the story, the journal, Jan placed (`sim.placeInside` / `putControlled`, new), `sim.restoreClock` (everyone seated for the hour), his bed, the gates and wickets, the horses re-placed and then Siwek (`riding.restore`), the opening, the hotspots, the item in hand, the camera.
    - Autosave (`AutoSave`): only at quiet moments (no conversation or walk-up, satchel, journal, pick-up, getting on or off, doorway, title, sleep, nor during the opening's first questioning); asked for after a conversation, a clue, a person met or a claim, an item in or out, done at the next quiet moment; on sleep (forced); every 180 s; on page hide (`visibilitychange` / `pagehide`). A small "Saved" mark blinks. There is no manual save (deviation: none was asked for; the slot is always the latest).
  - The title screen (`ui/title-screen.ts`): the game's name over the town at 10:00 (the clock held; deviation: the live town, dimmed, instead of a painted panorama), Continue (greyed with no save; "Day 2, at matins, at my lodging"), New game (asks once more when it would lose a save; clears the slot, plays the opening), Settings (a stub: sound and music on / off). No hash, or `#title`, starts here; `#opening` plays the opening at once; any other debug hash skips both and never saves (checks and perf unchanged).
  - Engine: `sim.skipTo` / `restoreClock` / `placeInside` / `putControlled`, `restInBed(id, settle)`, `horses.resync`, `audio.setJournal`. `setTime` (and the `hour=` hash) still sets only the hour: the unwrapped clock (the story's day, the horse's hours alone, wicket passes) does not move with it.
  - Checks: `scripts/save_check.mjs` (above, desktop and phone); `story_lint` checks `case.json`. Draw calls with the journal shut, `perf.mjs` vs `3be97e8`: 66 / 82 / 227 both (fps within noise: 149 / 116 / 83 vs 145 / 119 / 82).
  - Open: the People page lists story speakers only (the warden and the stablemaster so far); claims for the M6 cast are to be written with their Ink. Citizens are re-seated on load (plan section 5), so someone mid-errand jumps to their scheduled place. A save during the opening's first questioning is not possible; the earliest is right after it (or after Esc, as `resume`).
  - **Review fixes (2026-11-21):**
    - Loading: Continue applies the save before play and autosave begin; a throw (inkjs refuses the state, a damaged save) reloads to the title with "could not be loaded" and leaves the slot as it was (noted per session, `LOAD_FAILED_KEY`). The save keeps the story build (`story.build`, a hash of `main.json`). **What "old" means:** a save of another build is offered if inkjs takes its state (`story.canLoad`, tried and undone at the title: new variables get their defaults, visits of removed knots are dropped), so M5 / M6 Ink changes keep saves working; only a state inkjs refuses, or a lower `v`, is "old" ("made with an earlier version of the story"; kept until New game). `validSave` checks types and ranges (zoom in `ZOOM_MIN`..`ZOOM_MAX`, turn 0–3, the horse's place when lent, journal entries, wickets, the clock); unknown item ids are dropped on load; Jan is placed by a wider search, else in his lodging.
    - Hints: the clue's toast waits until Jan's remarks are over (and no conversation or pick-up); the journal hint (and a failed save's toast) holds 4 s against other toasts (the other hints already wait for a quiet moment; toasts that answer what the player did replace each other at once), and a toast meeting a remark goes above it. The shown-once hints (journal, items, ride) and the day of the vespers thought are saved (`hints`, `remindedDay`).
    - Saving: a failed write is tried again without the portraits, then kept pending and retried after 30 s, with one toast; portraits are written only when one was added and cleared on New game; another tab writing the slot turns saving off here (a toast). Continue shows a recap toast ("Day 2, at matins, at my lodging"; without a place: no trailing comma).
    - Title: each button acts once (Enter twice, a double click); the focus is dropped as it fades; New game's question can be taken back ("No, keep my game", or Esc); the settings labels are whole lines (`ui.title.sound.state`); a save that exists in any state is not lost without the question.
    - Sleep: at vespers, once a day, Jan out of his lodging thinks of his bed and where it is (the Kraków suburb outside the Kraków Gate); the button's refusal says why (not here / not before vespers / not now). The walk to bed is called off by a tap, Esc, WASD, or anything opening; the journal and satchel stay shut (their buttons hidden) while he goes to bed and sleeps.
    - Riding: a save while Siwek is saddled loads him ready at the yard (`RideState.ready`); a night with him saddled and never taken puts him away without the stablemaster's "after dark"; `restore` sets the gates' state, so no false "the gates are shutting".
    - Journal: two pages either side of the spine (one, without the spine, on narrow screens; the close button top right), the touch banner hidden while a book is open, the book opens on the tab with the new entries, the red key-clue bar dropped (it told which clues matter). The portraits are looked for only when one was drawn or someone met.
    - Checks: save_check (desktop, phone, vespers), jan_check, dialogue_check, items_check, ride_check all OK; `perf.mjs` vs `3be97e8`: 66 / 82 / 227 draw calls both (fps 145 / 112 / 79 vs 143 / 115 / 80, noise).
    - Not done: the title town still stands still (the clock held; an animated crowd with the clock frozen is more than a fix); the walk to bed is not faster.

### M5 — Story controls
- Story cast cast from the plan (case §4) with renamed, fixed looks; routine overrides; flag-triggered events E3–E5; gatherings E2 (funeral) and E7 (council).
- The body as a prop and slot in the Fara; the priest as a minor speaking role.
- **Check:** each event fires at its time or flag in a scripted run (`probe.mjs` with the hash `story=flag1,flag2&hour=…`).
- **As built (2026-11-21, branch `rpg-m5`):**
  - **The cast** (`src/game/cast.ts`): `speakers.json` has nine new story speakers with a `cast` entry each: the plan citizen (by id while it still fits the spec's `trade` / `work` / `home` / `sex`, and is a guardsman when it has a `watch`; else the first free citizen that fits, with a warning), the trade shown (`Citizen.tradeShown`: the card and the inspector; `trade` stays the plan's, the key the engine reads), and a fixed look (kit, variant choices, slot colours, applied over the drawn look by citizen-crowd.ts). The wójt Piotr z Bychawy (`cit_1386`, merchant kit, green gown and chain; works at the town hall now), Henryk Kesselhut (`cit_1382`, home `p_020`, scarlet gown), Bartosz (`cit_0151`, the mill's miller, farmer kit), Agnieszka (`cit_0385`, a woman living alone in `p_038` by the market, which is now Mikołaj's lodgings; housekeeper, works there), Brother Wincenty (`cit_0090`, white habit), the parish priest Father Tomasz (`cit_0045`, a vicar of the Fara, black), Sędziwój (`cit_0224`, the Kraków Gate; `life.setWatch` makes him the night watch there), Dorota (`cit_0063`, her brewery `p_276` in Błonia Czechówki, outside the walls near the Kraków Gate; not `p_071`, whose craft is a carpenter's) and Barbara Rusinowa (`cit_0068`, `p_280`). Applied once, after the sim is built and before the town is seated and the crowd's looks are built, so every new game and every load has the same people looking the same; the map is in `story.cast` and in the save (checked on load, this build's cast wins). The cast (and the opening's warden) is in `sim.reserved`: the wagon never takes them as travellers, the stable crew never sends them on an errand, and `castWarden` never picks one; someone under a story override is reserved too (`sim.isReserved`). Looks: Kesselhut carries an iron-shod staff (`char_merchant` option `staff`, weight 0: clue C11's ferrule), Wincenty wears the Dominican's black cappa (`char_friar` `cappa`, weight 0), Barbara a hood and a long apron (not Dorota's silhouette). Lineup: hash `cam=-15.5,-25.5,6.5,0&pause&hour=12&lineup=cast,12`.
  - **Routine overrides** (`simulation.ts`): `override(i, location, state, task, until)` (a parcel / landmark, indoors on a slot for the state, or a point `pt:x,z`), `clearOverride(i, own?)` (with what `override` returned: only if that is still the citizen's override, so one event's end never wipes another's), `atOverride`, `seatOverride`, `travelHours`, `overrideList`. The planner is not asked while one lasts, nobody stops the citizen to chat, a summon (a conversation, the wagon) goes first and the override takes over again, and a clock jump seats the citizen at the override's place.
  - **Events** (`src/game/events.ts`), each a window in day hours, its people called early enough for their walk (walking crosses the town in 1.5-2.5 sim hours: KEY_FINDINGS §24):
    - **E2, the funeral** (day 2): announced: the priest says when ("tomorrow / today at terce"), the journal's claim keeps it ("at terce on the second day, before the Fara ... unless shown before then"), Jan thinks it on the morning of day 2 (once, 5-9, when nothing holds him: `E2.told`), and a passing bell of three strokes rings 16 s after the prime peal. Called from 5:12 (the gates open at 5; the farthest mourner walks 2.6 h); each sets off by his walk from where he is *now* (re-estimated every frame, x 1.3 + 15 min), so 20-21 of 21 are at the bier at 9:00. The knell 16 s after the terce peal (`audio.knell(n, delay)`), the priest at the bier saying the office (talk loop, Latin lines over his head), the eight of the cast and twelve mourners (the townsfolk living nearest) in rows facing the bier, listening and crossing themselves; Kesselhut's kind word over the dead in a bubble; Jan watching thinks "watch who weeps". At 9:36 the procession (`e2_procession`: too late now to tell the priest) to the grave, the knell again: in the churchyard if Jan has told the priest of the wound (`burial_holy`, his choice after C3), else by the town wall (`buried_holy` / `buried_wall`). The bier stays until 70% of them (the priest among them) are at the grave, or 10:21: then `e2_buried` (the bier goes, the grave shows). The priest is "not now" until 11:00, "He is buried" after. A mourner talked to speaks of the dead (`ambient(group, "funeral")`); Wincenty, Dorota, Barbara and Sędziwój have funeral lines. At 11:00 all are let go. A funeral the clock skips (sleep, a jump past day 2) is a burial without Jan.
    - **E3, Kesselhut's visit** (`asked_leaves`, from the wójt's stub choice about the missing leaves, set before 18:00): he waits at Jan's lodging door from vespers to 20:30 (called from 15:30) and, when Jan comes within 10 m, walks up to him and talks (Ink `kesselhut`, `e3_now`): lie, tell of the friars (`kesselhut_knows_friars`) or deflect; the end sets `e3_done`. Jan inside: a knock (toast). Esc: he goes back to the door and waits; Talk takes it up again. Missed, it comes again the next evening.
    - **E4, the friary gate** (`kesselhut_knows_friars` before that evening, or C12 found a day before): Kesselhut at the Dominicans' gate with Brother Wincenty from vespers to 19:30, the exchange in bubbles (he asks for "the scribe's things", the friar refuses); Jan within 18 m, outdoors, with both on screen sees it (`e4_seen`, a thought; Wincenty's greeting changes). While Jan is near and outdoors, what stands between the camera and him and the event's two leading people is ghosted (the conversation's `renderer.talkPair`, inside their screen rectangle); the same for E2, E7 and the vigil. **Deviation:** not the same evening as E3 ("telling the truth triggers E4 early"): Kesselhut cannot cross the town in time, so it is the next vespers.
    - **E5** (`bartosz_pressed`, his stub choice about the purse): every evening Bartosz leaves the mill at 17:00 (so it stands empty before vespers) and drinks at Dorota's until 20:15 (let go then, he is home inside the walls before the gates shut).
    - **E7, the council** (day 3 at nones, then daily): the wójt and Kesselhut with the six patrician men (masters and merchants) living nearest the town hall, in a half ring before the town hall's arcade from 15:00 to 16:30 (the knell 16 s after the nones peal); a councillor talked to speaks of the session (`ambient(group, "council")`); the first time Jan sees E2 or E7 the camera eases in (zoom 9, 1.2 s) and lets go after 4.5 s; `council_now`: talking to the wójt opens the session stub ("Have you anything to lay before the council?"; the accusation is M6). **Deviation:** out of doors (the town hall has no interior).
    - **The vigil** (V1, V2; not in the case's table): until the funeral the priest stands at the bier's head by day (8-19) and Agnieszka prays by it at vespers (18-19, case §4).
    - **W1, the wójt by day** (8:30-18, not during E2 or E7): before the town hall's arcade, at the council's head place, where he can be talked to (the town hall has no interior; at his `workAt` he was hidden).
    - **Two events, one citizen:** Kesselhut leaves the council (E7) for Jan's lodging (E3) from day 3: the later event's override replaces the earlier's and each event lets go only of members still on its own override (`Member.act`), so the council's end keeps his visit.
  - **The body** is a hotspot `body` (`spot_bier`: a bier on trestles with the shrouded body, a black pall and two candles; `items.glb`, town materials) **before the Fara's south porch**, until `e2_buried`; looking at it gives C3 (three remarks). **Deviation:** not in a side chapel: the Fara has no interior, and in it the priest could not be talked to either. The graves are `grave_holy` (`spot_grave`, the ironworks' FurnaceClay as fresh earth, a wooden cross) inside the churchyard north of the church (`churchyard`, `spot_churchyard`: a low paling 14 x 12 m, a gap toward the church for the procession, five old graves), and `grave_wall` (`spot_grave_bare`: a bare mound, no cross) by the town wall north-east of it, clear of houses; shown by flag. Their places, and the bier's, are read by events.ts from `items.json`. Hotspots shown or hidden by a flag (the bier, the graves) are left out of the nav grid.
  - **Ink** (stubs for M6): `story/wojt.ink` (greeting; the missing leaves; the council's session), `story/kesselhut.ink` (greeting; E3), `story/cast.ink` (Bartosz with the purse question, Agnieszka, Wincenty, the priest with the burial and the wound, Sędziwój, Dorota, Barbara); 93 new lines, all in `lines.en.json` (bubbles and thoughts too, through `L()`), new EXTERNAL `has_clue(id)`, Ink variables `funeral_now`, `e3_now`, `council_now` kept by the game.
  - **Save:** `events` (done events, the clock each trigger flag was set at) and `cast`; what runs is derived from the clock on load, its people seated at their places (`events.restore` before `restoreClock`, then `events.refreshLeave()`: the leave times of those not yet sent from where the clock seated them; no knell on a load). Saves of M4 load (no events: none done; flags already set count from the save's clock).
  - **Debug:** hash `story=flag1,flag2&day=N` (with `hour=`): story day N, the flags set a day ago, the events under way seated; `__lublin.game.story` (`hash`, `events()`, `cast()`, `step(mins, until)`); `lineup=cast`.
  - **Checks:** `scripts/story_events_check.mjs` (each event, save mid-event and apply, release, clean state), `save_check --only events` (a save mid-funeral through the title's Continue). All OK with story_lint, check_models, save_check, jan_check, dialogue_check, items_check, ride_check.
  - **Draw calls** (`perf.mjs`, base `e4230de` served from its worktree): start view 66 / 66, Rynek close-up 82 / 82, whole town 227 / 227 (fps 159 / 122 / 82 vs 159 / 125 / 84, two runs each, noise). The bier first cost the whole town one call (its cord and stain materials drew a batch of their own): it is built from materials the town draws everywhere now. The funeral itself, close up (`cam=133,34,30,0&pause&day=2&hour=9.3`): 87 calls, the crowd's.
  - **Open:** the accusation (M6) and all case content; the boy messenger; Mikołaj's lodgings have no wax tablet or chest yet (M6 items); talking to a mourner during the funeral holds them out of it for the talk; the town hall and the Fara still have no interiors (the council and the body are outside); E3's walk-up uses the warden's approach (a point beside Jan), so it can stop on the far side of a fence when Jan stands by one.

### M6 — The story
- All case content in Ink: the 8 characters, every clue route, the item reactions, the accusation and the 3 endings.
- Hand-placed items at their spots.
- **Checks:** the story lint passes; the scripted play-throughs (§4) reach each ending.
- **As built (2026-11-24, branch `rpg-m6`):**
  - **Ink** (67 knots; 434 new lines, 957 in all, every one with `speaker` and empty `voice` slots for ElevenLabs): one file per character (`wojt`, `kesselhut`, `bartosz`, `agnieszka`, `wincenty`, `priest`, `sedziwoj`, `dorota`, `barbara` `.ink`; `cast.ink` is gone), `council.ink` (the accusation and the endings). Each of the cast has a greeting knot (a first and an "again" line, the funeral's, Agnieszka cold after a burial by the wall, Bartosz silent for good after a broken promise), a **choice hub** `<knot>_opts` (once-only questions, a few sticky ones, conditions from `~ temp`s) and **item reactions** `<knot>_show(item)` with every key item (I2, I3, I7, I8, I10, I11, I12) answered, going back to the hub. "Show him something..." with one of them runs in the conversation's own flow (`show_hub`, conversation.ts: when the knot has a hub), so a reaction can offer choices (Bartosz's promise) and what it changed shows in the choices at once; an item used on them (`show_to`) is a whole conversation that ends in their hub. The warden, the stablemaster and the townsfolk keep the M3 aside. Claims for the journal's People page: 26 new (`journal("...")`).
  - **Clue routes** (case §5, all of them): C1 the register / the wójt ("pages missing"); C2 the register's index read with the spectacles (I3 used on the register), the wax tablet (I6), the packet (I11 looked at); C3 the body / Bartosz pressed; C4 the spectacles and the lantern where they lie (the pick-up); C5 Agnieszka / the dried note; C6 the grain bin searched while the miller is away (Ink `near("bartosz")`, new EXTERNAL) / Bartosz broken down by the spectacles or the cut belt-cord (after C4) and promised silence; C7 Barbara shown the note (her lead proof I10) / the note's wax used on the mark over Pod Kotłem's door or on the bales (also the proof combined with the note); C8 Agnieszka once kind (bread, the rosary) or once the chest is known / Mikołaj's document chest; C9 the thread used on the bales / shown to Barbara or Dorota; C10 Dorota / Sędziwój shown the florin or threatened once Jan knows of the gold; C11 Sędziwój's confession / Kesselhut's staff looked at during E3 or the funeral; C12 the letter / Agnieszka / Wincenty's hint; C13 Wincenty shown the letter once Jan knows of the packet / told it was murder (C3 + C4). Moral choice: the promise to Bartosz (`promised_bartosz`; telling the wójt sets `broke_promise`: Bartosz never speaks again, the wójt remembers; case §10.4).
  - **Items placed** (`story/items.json`): the spectacles on the bank and the lantern in the reeds at the footbridge's south end; the miller's pole-hook by the mill wheel; Jan's candle by his lodging door (and the priest gives one); in the lodgings' yard (east of `p_038`), once Agnieszka gives her key (she trusts Jan: the letter, kindness, or a holy burial) or the key is hooked out of the wheel grate (I15 on the grate gives I16) and used on the yard door (`lodgings_open`): Mikołaj's writing table (`spot_desk`) with the wax tablet (I6) and his document chest (`spot_chest`) with the scarlet thread (I9) on its hasp. The rosary (I18, the priest), the purse (I7), the note (I8, in the purse), the lead proof (I10), the packet (I11) and the florin (I12) are given in Ink. The grosz (I13) is now counted (`groschen`, 11): bread and ale cost one each, the last one leaves the satchel. The candle's look (examine) is its own now. **Markers** (new): a fixed hotspot with no model, `marker: true` and `radius`, on what the town already draws: the mill-wheel grate, the grain bin, the lodgings' yard door, the mark over Pod Kotłem's door, Kesselhut's bales at the Szmatruz (no draw call, never outlined).
  - **The accusation** (`council.ink`, from the wójt's council session, E7): who (Kesselhut, Bartosz, Sędziwój, Agnieszka, Wincenty, or sit down again), how (struck / pushed / "he fell"), why (the forged entries / a debt / theft / a quarrel), then Jan lays out what he has: the leaves (read aloud by the wójt), the index, the seal and Barbara's proof, the gold at the wicket, the staff, the body's evidence, the purse (against Bartosz). "He fell", or nothing at all to lay out: **refused** (no ending; the session goes on, Jan may come back another day). Kesselhut for the forged entries with the full proof (motive and link or opportunity, case §5) and the leaves (C13 with I11): **justice**; Kesselhut otherwise (any reason other than the forgery leaves the motive unproven): **the councillor's word**; anyone else: **the wrong man** (Bartosz pilloried, Sędziwój flogged and dismissed, Wincenty sent to the bishop's court, Agnieszka taken). Each ending is a final scene in the same conversation (Kesselhut speaks in it, `# speaker:kesselhut`, with his own portrait once drawn: conversation.ts), then Ink `ending(name)` (new EXTERNAL); when the panel closes the **end card** (`src/game/ui/end-card.ts`: the ending's name, what became of everyone, "Back to the title"; all from `lines.en.json`) and the title.
  - **Saving after an ending:** from `ending()` on nothing is saved; the slot is rewritten with the game as it was when the council's conversation opened (gathered then), so Continue goes back to the session before the accusation and another ending can be tried. The end card says so. A game from a debug hash never saves (as before).
  - **Events:** W2 (Agnieszka in the lodgings' yard, 7-17) and W3 (Brother Wincenty before the friary gate, 7-17), neither during the funeral: both work indoors and were out of reach (the probe at 11:00 had them hidden). The friary's place in `case.json` moved to the real gate (70, -60).
  - **Deviations:** Mikołaj's things are in the lodgings' yard, not in his room (no interiors for items, as with the town hall's desk in M3); the evidence is laid out automatically from the journal and the satchel, not picked item by item; Sędziwój's wicket stays the M1 toast (his dialogue does not open it); the register keys still lie on the desk (not handed over by the wójt); the boy messenger is only spoken of; "Show him something..." is offered in the accusation too (it shows the wójt's reaction and returns to the session).
  - **Draw calls** (`perf.mjs`, base `fa60f76` served from its worktree, one server at a time): 66 / 82 / 227 both (fps 180 / 118 / 83 vs 183-190 / 118-124 / 72-87, noise). The spectacles and the lantern first cost the whole town a call: their horn was `OxHorn`, a batch with nothing else in that view; it is the town's `PlasterCream` now.
  - **Checks:** `story_lint` (now also: each cast member reacts to every key item, the three ending knots call `ending()`, markers), `scripts/playthrough_check.mjs` (justice, word, wrong, refused; AGENTS.md), story_events_check, save_check, jan_check, dialogue_check, items_check, ride_check.

### M7 — Polish
- The `char_scribe` kit (dark robe, ink case, tablet at the belt, a distinctive hat), with a writing work loop for the journal moment.
- Tuning pass on walking speed, framing and hint frequency.
- KEY_FINDINGS section; AGENTS.md pointers; the catalog.

---

## 4. Automated checks

**Story lint** (`scripts/story_lint.mjs`, in the pre-commit hook and CI). It parses the compiled Ink and the case tables (§5 and §8 kept as JSON in `story/case.json`, the single source the lint and `journal.ts` both read), and checks that:
- every knot can be reached;
- every clue has at least 2 routes;
- every item the solution needs can be obtained and cannot be lost;
- each story character has a reaction to every key item (I2, I3, I7, I8, I10, I11, I12);
- every ending can be reached;
- every line id used in Ink (and in the item and examine tables) exists in `story/lines.en.json`, every entry there is used, and no Ink output is raw text instead of a line id.

**Scripted play-throughs** (`scripts/playthrough.mjs`, Playwright like `shoot.mjs`). They drive Jan through `__lublin.game` hooks (`walkTo`, `talk`, `choose`, `use`, `sleep`):
1. The shortest *justice* route.
2. One route per other ending.

Each fails if Jan gets stuck (no progress in 120 s of sim time) or a step is refused. They run per milestone from M5 on, not in pre-commit (too slow).

---

## 5. Risks

- **Routing for one controlled citizen.** The waypoint graph is tuned for crowds; for click-to-move, short hops may need direct grid A*. Measure in M1.
- **Zoom ≈10 framing.** Kits are built for strategy-game distance. If full figures look crude at 10, frame at 14 and lean on the portraits.
- **Off-view gliding.** Story characters the player is watching must not glide; they are always in view of Jan's camera, but check E4 (the friary) from across the street.
- **Plan data.** It is muddled in places (carpenters work in a brewer's malthouse, `p_071`), so casting in M5 will repair the plan data for the chosen parcels instead of trusting it.
- **Saving is coarse.** Citizens re-seat on load, so a story character mid-walk jumps to their scheduled place. That's acceptable because saves happen at sleep and milestones.
