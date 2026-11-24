import { Story } from 'inkjs';
import type { Citizen } from '../types';

/**
 * The story's Ink (story/*.ink compiled to /story/main.json by scripts/build_story.mjs), run by
 * inkjs (docs/rpg_plan.md section 2). Ink outputs only line ids (src/game/lines.ts holds the
 * text); tags carry the speaker, gestures and controls hints.
 *
 * - Shared variables: `day`, `hour` (kept current by the game), story flags as Ink VARs.
 * - External functions: give_item / take_item / has_item (the satchel, `items`, in order),
 *   add_clue (a set until M4's journal), set_flag / has_flag (flags the game's events read),
 *   gesture (played on the speaker, like the tag), horse("lend" | "return") (the stable's
 *   palfrey, src/game/riding.ts, which keeps the Ink variable `horse_state` current: "stable",
 *   "saddling", "out" or "fetched").
 * - Entry points: one knot per story speaker (speakers.json `knot`), entered by the citizen
 *   cast as that speaker (`cast`); `ambient(group, period)` for everyone else; the items'
 *   knots (story/items.ink: pick_up, examine, use_on, show_to, show_aside, combine, run by
 *   src/game/items-play.ts); `show_something(who)` for "Show him something..." with an empty
 *   satchel. Asides run in their own flow so the conversation's choices are still there
 *   afterwards. The Ink variable `shown` holds the item picked for a `choice.show.*` choice.
 */
export interface StoryLine {
  id: string;
  /** From a `# speaker:` tag; else the line's own speaker (lines.en.json). */
  speaker: string | null;
  gesture: { name: string; at: string | null } | null;
  hint: string | null;
  /** `# pace:click` (each line waits for a click, tap or Space) or `# pace:auto` (lines go on
   *  after their voice or reading time), from here to the end of the conversation. Put at the
   *  top of a knot, it comes with the knot's first line. */
  pace: 'click' | 'auto' | null;
  /** `# thought`: Jan thinks it (a toast over him), it is not said to anyone. */
  thought: boolean;
}

/** Who or what a clue came from: a person (story speaker id, or "" with the citizen's name), a
 *  hotspot in the town, or an item in the satchel. */
export interface StorySource { kind: 'person' | 'hotspot' | 'item'; id: string; name?: string }

/** FNV-1a over a text, as 8 hex digits (the story's build id). */
function hashText(t: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export interface StorySnapshot {
  /** inkjs state JSON (variables, visits, flows). */
  ink: string;
  /** The story build it was saved with (GameStory.build); absent in saves before it. */
  build?: string;
  flags: string[]; items: string[]; clues: string[];
  /** When the game began (story.ts dayAt). */
  start: { clock: number; hour: number };
}

export type AmbientGroup = 'guard' | 'merchant' | 'clergy' | 'craft' | 'baker' | 'brewer' | 'butcher' | 'labour' | 'stable';

/** Which generic replies a citizen gives (story/ambient.ink), by trade. */
export function ambientGroup(c: Citizen): AmbientGroup {
  const t = (c.trade || '').toLowerCase();
  if (/halberdier|watch|guard/.test(t)) return 'guard';
  if (/groom|farrier|stablemaster|hay boy|saddler|postilion/.test(t)) return 'stable';
  if (/merchant|factor/.test(t)) return 'merchant';
  if (/friar|vicar|priest|brother|monk/.test(t)) return 'clergy';
  if (/baker|miller/.test(t)) return 'baker';
  if (/brewer|maltster/.test(t)) return 'brewer';
  if (/butcher/.test(t)) return 'butcher';
  if (/quarry|woodcutter|bog|collier|smelter|carter|laborer|labourer/.test(t)) return 'labour';
  return 'craft';
}

export type Period = 'morning' | 'afternoon' | 'evening' | 'night';

/** Part of the day for the generic replies: night from compline (21) to matins (5). */
export function period(hour: number): Period {
  const h = ((hour % 24) + 24) % 24;
  return h >= 5 && h < 12 ? 'morning' : h >= 12 && h < 17 ? 'afternoon' : h >= 17 && h < 21 ? 'evening' : 'night';
}

export class GameStory {
  readonly story: Story;
  /** Citizen id -> story speaker id (speakers.json), for those cast in the story. */
  readonly cast = new Map<string, string>();
  readonly flags = new Set<string>();
  /** The satchel, in the order things went into it (src/game/inventory.ts fills the start
   *  items from story/items.json). Changed only through give / take. */
  readonly items = new Set<string>();
  readonly clues = new Set<string>();
  /** `gesture(name)` called from Ink (the tag is the usual way). */
  onGesture: ((name: string) => void) | null = null;
  onFlag: ((name: string) => void) | null = null;
  /** Something went into the satchel (true) or out of it (false), from Ink or the game. */
  onItem: ((id: string, added: boolean) => void) | null = null;
  /** A clue was found (the first time). */
  onClue: ((id: string) => void) | null = null;
  /** Ink `horse("lend" | "return")`: the stablemaster lends Siwek or takes him back (riding.ts). */
  onHorse: ((what: string) => void) | null = null;

  constructor(json: unknown) {
    const s = new Story(json as string);
    s.allowExternalFunctionFallbacks = true;
    s.BindExternalFunction('give_item', (id: string) => { this.give(id); }, false);
    s.BindExternalFunction('take_item', (id: string) => { this.take(id); }, false);
    s.BindExternalFunction('has_item', (id: string) => this.items.has(id), true);
    s.BindExternalFunction('add_clue', (id: string) => {
      if (this.clues.has(id)) return;
      this.clues.add(id);
      this.onClue?.(id);
    }, false);
    s.BindExternalFunction('has_clue', (id: string) => this.clues.has(id), true);
    s.BindExternalFunction('set_flag', (name: string) => { this.setFlag(name); }, false);
    s.BindExternalFunction('has_flag', (name: string) => this.flags.has(name), true);
    s.BindExternalFunction('gesture', (name: string) => { this.onGesture?.(name); }, false);
    s.BindExternalFunction('horse', (what: string) => { this.onHorse?.(what); }, false);
    s.BindExternalFunction('journal', (line: string) => { this.onNote?.(line); }, false);
    s.BindExternalFunction('near', (who: string) => this.near?.(who) ?? false, true);
    s.BindExternalFunction('ending', (name: string) => {
      if (!this.ending) { this.ending = name; this.onEnding?.(name); }
    }, false);
    this.story = s;
  }

  /** Ink `near(who)`: is that story speaker's citizen within sight of Jan (main.ts: NEAR_M)?
   *  The mill's grain bin is searched only while the miller is away (M6). */
  near: ((speaker: string) => boolean) | null = null;
  /** Ink `ending(name)`: the accusation's verdict (M6: justice | word | wrong). Set once; the
   *  game shows the end card when the conversation closes (main.ts). Not saved: a game is
   *  never saved after its ending (the slot keeps the save from before the accusation). */
  ending: string | null = null;
  onEnding: ((name: string) => void) | null = null;

  /** Is there a knot of this name (a speaker's choice hub, `<knot>_opts`)? */
  hasKnot(name: string): boolean {
    return this.story.KnotContainerWithName(name) !== null;
  }

  /** Ink `journal(line)`: what the person Jan talks to claimed, for the journal's People page. */
  onNote: ((lineId: string) => void) | null = null;
  /** Where the story is being told from now: set by the conversation (a person) and by the
   *  items (a hotspot or an item looked at), read when a clue is logged (journal.ts). */
  source: StorySource | null = null;

  /** Which build of the compiled story this is (a hash of main.json's text, `load`): kept in a
   *  save, so a save made with another story is known (save.ts tries it all the same). */
  build = '';

  /** Everything of the story a save needs (plain data). */
  snapshot(): StorySnapshot {
    return {
      ink: this.story.state.ToJson(),
      build: this.build,
      flags: [...this.flags], items: [...this.items], clues: [...this.clues],
      start: { ...this.start },
    };
  }

  /** Back to a snapshot (no callbacks fire: the caller refreshes what shows the story). Throws
   *  (inkjs LoadJson) if this story cannot take the saved state; nothing has changed then
   *  except the ink state, which the caller must not go on with (main.ts reloads the page). */
  restore(s: StorySnapshot): void {
    if (this.story.state.currentFlowName !== 'DEFAULT_FLOW') this.story.SwitchToDefaultFlow();
    this.story.state.LoadJson(s.ink);
    this.flags.clear(); for (const f of s.flags) this.flags.add(f);
    this.items.clear(); for (const i of s.items) this.items.add(i);
    this.clues.clear(); for (const c of s.clues) this.clues.add(c);
    this.start = { clock: s.start.clock, hour: s.start.hour };
  }

  /** Can this story take a saved ink state? Tried and undone (the title screen asks before
   *  offering Continue for a save of another story build). */
  canLoad(ink: string): boolean {
    const was = this.story.state.ToJson();
    let ok = true;
    try { this.story.state.LoadJson(ink); } catch { ok = false; }
    try { this.story.state.LoadJson(was); } catch { /* it was ours a moment ago */ }
    return ok;
  }

  get startPoint(): { clock: number; hour: number } { return { ...this.start }; }

  static async load(url = '/story/main.json'): Promise<GameStory> {
    const text = await fetch(url).then((r) => r.text());
    const g = new GameStory(JSON.parse(text));
    g.build = hashText(text);
    return g;
  }

  /** The day (1 = the arrival) at a sim clock reading, for a game begun at `start`. */
  static dayFrom(start: { clock: number; hour: number }, clock: number): number {
    return 1 + Math.floor((start.hour + clock - start.clock) / 24);
  }

  /** When the game began: the sim's unwrapped clock and the hour of the day then (day 1). */
  private start = { clock: 0, hour: 10 };

  /** The game starts now (day 1): `clock` = sim.clockHours, `hour` = sim.simTimeHours. */
  setStart(clock: number, hour: number): void { this.start = { clock, hour }; }

  /** The day (1 = the arrival) at a sim clock reading (unwrapped hours). */
  dayAt(clock: number): number { return GameStory.dayFrom(this.start, clock); }

  /** Keep Ink's `day` and `hour` current. */
  setClock(day: number, hour: number): void {
    this.story.variablesState['day'] = day;
    this.story.variablesState['hour'] = Math.round(hour * 100) / 100;
  }

  /** An Ink variable (debug and checks). */
  variable(name: string): unknown { return this.story.variablesState[name]; }

  /** Set an Ink variable the game keeps current (horse_state). */
  setVariable(name: string, value: string | number | boolean): void { this.story.variablesState[name] = value; }

  /** Set a story flag (Ink's set_flag, or the game's own: `taken.<hotspot>`). */
  setFlag(name: string): void {
    if (this.flags.has(name)) return;
    this.flags.add(name);
    this.onFlag?.(name);
  }

  /** Into the satchel (no-op if it is there). */
  give(id: string): void {
    if (this.items.has(id)) return;
    this.items.add(id);
    this.onItem?.(id, true);
  }

  /** Out of the satchel (given away). */
  take(id: string): void {
    if (!this.items.delete(id)) return;
    this.onItem?.(id, false);
  }

  /** The item picked in the satchel for a `choice.show.*` choice (Ink's `shown`). */
  setShown(id: string): void { this.story.variablesState['shown'] = id; }

  /** Start a conversation at a knot (with arguments for `ambient`). */
  begin(knot: string, args: (string | number)[] = []): void {
    this.story.ChoosePathString(knot, true, args);
  }

  /** The next line, or null when the story waits for a choice or has ended. */
  next(): StoryLine | null {
    const s = this.story;
    while (s.canContinue) {
      const id = (s.Continue() ?? '').trim();
      if (!id) continue; // a blank (an empty gather or a function call's newline)
      return parseLine(id, s.currentTags ?? []);
    }
    return null;
  }

  /** The choices now offered: their index and label id. */
  get choices(): { index: number; id: string }[] {
    return this.story.currentChoices.map((c) => ({ index: c.index, id: c.text.trim() }));
  }

  choose(index: number): void { this.story.ChooseChoiceIndex(index); }

  /** Nothing more to say and nothing to choose. */
  get ended(): boolean { return !this.story.canContinue && this.story.currentChoices.length === 0; }

  /** Run a knot to its end in a separate flow and return its lines (the conversation's own
   *  flow, with its choices, is untouched). */
  aside(knot: string, args: (string | number)[] = []): StoryLine[] {
    const s = this.story;
    const out: StoryLine[] = [];
    s.SwitchFlow('aside');
    try {
      s.ChoosePathString(knot, true, args);
      for (let l = this.next(); l; l = this.next()) out.push(l);
    } finally {
      s.SwitchToDefaultFlow(); // a throw in the aside must not leave the conversation's flow behind
    }
    return out;
  }
}

function parseLine(id: string, tags: string[]): StoryLine {
  const line: StoryLine = { id, speaker: null, gesture: null, hint: null, pace: null, thought: false };
  for (const t of tags) {
    const i = t.indexOf(':');
    const key = (i < 0 ? t : t.slice(0, i)).trim(), val = i < 0 ? '' : t.slice(i + 1).trim();
    if (key === 'speaker') line.speaker = val;
    else if (key === 'hint') line.hint = val;
    else if (key === 'pace' && (val === 'click' || val === 'auto')) line.pace = val;
    else if (key === 'thought') line.thought = true;
    else if (key === 'gesture') {
      const [name, at] = val.split('@');
      line.gesture = { name, at: at ?? null };
    }
  }
  return line;
}
