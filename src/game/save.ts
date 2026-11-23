import type { SimulationEngine } from '../engine/simulation';
import { ZOOM_MAX, ZOOM_MIN, type ThreeIsometricRenderer } from '../engine/three-renderer';
import type { Horses } from '../engine/horses';
import type { GameStory, StorySnapshot } from './story';
import { JAN_HOME, type Player } from './player';
import type { Gates, WicketState } from './gates';
import type { Riding, RideState } from './riding';
import type { Opening } from './opening';
import type { JournalState } from './journal';
import type { JournalPlay } from './journal-play';
import type { ItemPlay } from './items-play';
import type { Hotspots } from './hotspots';
import type { Sleep } from './sleep';
import type { EventsState, StoryEvents } from './events';
import type { Cast } from './cast';

/**
 * The save (docs/rpg_plan.md section 1 "Saving", M4): one slot in localStorage, plain JSON with a
 * format version (SAVE_VERSION). It holds everything stateful of the game:
 * - the sim clock (unwrapped `clock` and the hour) and the story's start (the day follows);
 * - Jan: where he stands, the building he is in (parcel), whether he lies in his bed;
 * - the story: inkjs state JSON (variables, visit counts, flows) and the story build it was
 *   made with (`story.build`), the flags (taken.<hotspot> included: what was picked up), the
 *   satchel in order, the clues;
 * - the item in hand and the one selected in the satchel; the journal (clues with their
 *   source, people met with their claims); open wickets (gates.passState); the opening's
 *   progress (done, or the warden's questioning still to finish); the horse (riding.state());
 *   the camera's turn and zoom; the hints already shown (`hints`) and the day of the last
 *   vespers thought.
 * Portraits of the people met go under a key of their own (PORTRAITS_KEY, best effort: a
 * quota error loses only the pictures; written only when they changed). On load the clock is
 * set to the saved time and everyone is seated for it (sim.restoreClock): citizens are where
 * their day puts them (plan section 5).
 *
 * A save of another story build (the Ink changed since): the title screen tries the saved ink
 * state on this story (`story.canLoad`, inkjs LoadJson; new variables take their defaults,
 * visit counts of knots that are gone are dropped) and offers Continue if it takes it; if
 * inkjs refuses it the save is "old" (the title says so, Continue is off, the save is kept
 * until a New game). Any throw while applying a save: main.ts never turns autosave on, notes
 * it for the session (LOAD_FAILED_KEY) and reloads to the title, so a half-loaded game never
 * overwrites the good save.
 *
 * Saves happen only at quiet moments (`quiet`): no conversation or walk up to one, no satchel or
 * journal open, no pick-up under way, not getting on or off the horse, not in a doorway, not
 * during the title screen or a sleep. Autosave (`AutoSave`): after a conversation, a clue or an
 * item (asked for, then done at the next quiet moment), on sleep, every AUTOSAVE_S s, and when
 * the page is hidden. A write that fails (quota) is tried again without the portraits, then
 * kept pending and retried after RETRY_S, with one toast (`onFailed`). Another tab writing the
 * slot turns autosave off in this one (`onOtherTab`). Everything is in try / catch: without
 * storage the game runs, unsaved.
 */
export const SAVE_VERSION = 1;
export const SAVE_KEY = 'lublin1392.save';
export const PORTRAITS_KEY = 'lublin1392.portraits';
/** sessionStorage: the savedAt of a save whose load threw (the title then refuses it). */
export const LOAD_FAILED_KEY = 'lublin1392.loadFailed';
/** Autosave this often (real seconds) while playing. */
export const AUTOSAVE_S = 180;
/** No two saves closer than this (s), unless forced. */
const MIN_GAP_S = 2;
/** A failed write is tried again after this long (s). */
const RETRY_S = 30;
/** The shown-once hints a save keeps. */
export type HintId = 'journal' | 'items' | 'ride';

export interface SaveData {
  v: number;
  game: 'lublin1392';
  savedAt: number;
  clock: number;
  hour: number;
  story: StorySnapshot;
  jan: { x: number; z: number; inside: string | null; bed: boolean };
  held: string | null;
  selected: string | null;
  journal: JournalState;
  gates: WicketState[];
  opening: 'done' | 'resume';
  horse: RideState;
  view: { q: number; zoom: number };
  /** Hints shown already (absent in early saves: derived from the state). */
  hints?: HintId[];
  /** The day of the last vespers thought (sleep.ts). */
  remindedDay?: number;
  /** The story's events (M5, events.ts): done ones and when their trigger flags were set; what
   *  runs is derived from the clock on load (absent in M4 saves: nothing done). */
  events?: EventsState;
  /** The story cast (M5, cast.ts): citizen id -> speaker id, checked on load. */
  cast?: Record<string, string>;
}

export type SlotRead = { status: 'none' } | { status: 'ok'; data: SaveData } | { status: 'bad' | 'old'; raw: string };

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const str = (v: unknown): v is string => typeof v === 'string';
const strOrNull = (v: unknown): boolean => v === null || typeof v === 'string';
const strs = (v: unknown): v is string[] => Array.isArray(v) && v.every((s) => typeof s === 'string');
const SOURCES = new Set(['person', 'hotspot', 'item']);
const stamp = (e: { day?: unknown; hour?: unknown; place?: unknown }) => num(e.day) && num(e.hour) && strOrNull(e.place ?? null);

/** The checks a save must pass before it is applied (a hand-edited or damaged one is refused):
 *  types, and the numbers in range (the hour, the camera's turn and zoom, the horse's place). */
export function validSave(d: unknown): d is SaveData {
  const s = d as SaveData;
  if (!s || typeof s !== 'object' || s.game !== 'lublin1392' || s.v !== SAVE_VERSION) return false;
  if (!num(s.clock) || s.clock < 0 || !num(s.hour) || s.hour < 0 || s.hour >= 24) return false;
  const st = s.story;
  if (!st || typeof st.ink !== 'string' || !strs(st.flags) || !strs(st.items) || !strs(st.clues)) return false;
  if (st.build !== undefined && !str(st.build)) return false;
  if (!st.start || !num(st.start.clock) || !num(st.start.hour)) return false;
  const j = s.jan;
  if (!j || !num(j.x) || !num(j.z) || !strOrNull(j.inside ?? null) || (j.bed !== undefined && typeof j.bed !== 'boolean')) return false;
  if (!strOrNull(s.held) || !strOrNull(s.selected)) return false;
  const jr = s.journal;
  if (!jr || !Array.isArray(jr.clues) || !Array.isArray(jr.people)) return false;
  for (const c of jr.clues) {
    if (!c || !str(c.id) || !stamp(c)) return false;
    if (c.source !== null && c.source !== undefined && (!SOURCES.has(c.source.kind) || !str(c.source.id))) return false;
  }
  for (const p of jr.people) if (!p || !str(p.speaker) || !str(p.citizen) || !strs(p.claims) || !stamp(p)) return false;
  if (!Array.isArray(s.gates) || !s.gates.every((w) => w && str(w.id) && num(w.left) && w.left >= 0 && num(w.from))) return false;
  const h = s.horse;
  if (!h || typeof h.lent !== 'boolean' || typeof h.mounted !== 'boolean') return false;
  if (h.lent && (!num(h.x) || !num(h.z) || !num(h.heading))) return false;
  if (s.opening !== 'done' && s.opening !== 'resume') return false;
  const v = s.view;
  if (!v || !Number.isInteger(v.q) || v.q < 0 || v.q > 3 || !num(v.zoom) || v.zoom < ZOOM_MIN || v.zoom > ZOOM_MAX) return false;
  if (s.hints !== undefined && !strs(s.hints)) return false;
  if (s.remindedDay !== undefined && !num(s.remindedDay)) return false;
  const ev = s.events;
  if (ev !== undefined && (!ev || typeof ev !== 'object' || !strs(ev.done) || !ev.flagAt || typeof ev.flagAt !== 'object'
    || Array.isArray(ev.flagAt) || !Object.values(ev.flagAt).every(num))) return false;
  if (s.cast !== undefined && (!s.cast || typeof s.cast !== 'object' || !Object.values(s.cast).every(str))) return false;
  try { JSON.parse(st.ink); } catch { return false; }
  return true;
}

/** The slot in localStorage. Every access may throw (private mode, storage blocked): caught. */
export class SaveSlot {
  readonly storage: boolean;
  readonly key: string;
  constructor(key = SAVE_KEY) {
    this.key = key;
    let ok = false;
    try {
      const t = `${key}.probe`;
      localStorage.setItem(t, '1');
      localStorage.removeItem(t);
      ok = true;
    } catch { ok = false; }
    this.storage = ok;
  }

  read(): SlotRead {
    let raw: string | null = null;
    try { raw = localStorage.getItem(this.key); } catch { return { status: 'none' }; }
    if (!raw) return { status: 'none' };
    let d: unknown;
    try { d = JSON.parse(raw); } catch { return { status: 'bad', raw }; }
    if (validSave(d)) return { status: 'ok', data: d };
    const v = (d as { v?: unknown })?.v;
    return { status: num(v) && v < SAVE_VERSION ? 'old' : 'bad', raw };
  }

  write(d: SaveData): boolean {
    try { localStorage.setItem(this.key, JSON.stringify(d)); return true; } catch { return false; }
  }

  /** The save and its portraits gone (New game). */
  clear(): void {
    try { localStorage.removeItem(this.key); } catch { /* blocked */ }
    this.dropPortraits();
  }

  dropPortraits(): void { try { localStorage.removeItem(PORTRAITS_KEY); } catch { /* blocked */ } }

  readPortraits(): Record<string, string> {
    try {
      const r = JSON.parse(localStorage.getItem(PORTRAITS_KEY) ?? '{}');
      return r && typeof r === 'object' ? r : {};
    } catch { return {}; }
  }

  writePortraits(p: Record<string, string>): boolean {
    try { localStorage.setItem(PORTRAITS_KEY, JSON.stringify(p)); return true; } catch { return false; /* quota: pictures only */ }
  }
}

export interface SaveDeps {
  sim: SimulationEngine; renderer: ThreeIsometricRenderer; horses: Horses; story: GameStory; player: Player;
  gates: Gates; riding: Riding; opening: Opening; journal: JournalPlay; items: ItemPlay; hotspots: Hotspots;
  sleep: Sleep;
  events: StoryEvents;
  cast: Cast;
  /** The item ids of story/items.json (a save's unknown ones are dropped). */
  knownItems: ReadonlySet<string>;
}

/** Gather the save from the game now. */
export function gatherSave(d: SaveDeps): SaveData {
  const jan = d.sim.controlState(d.player.jan.id);
  const inside = jan?.inside && jan.inside !== '?' ? jan.inside : null;
  const hints: HintId[] = [];
  if (d.journal.hinted) hints.push('journal');
  if (d.items.hinted) hints.push('items');
  if (d.riding.hinted) hints.push('ride');
  return {
    v: SAVE_VERSION,
    game: 'lublin1392',
    savedAt: Date.now(),
    clock: +d.sim.clockHours.toFixed(4),
    hour: +d.sim.simTimeHours.toFixed(4),
    story: d.story.snapshot(),
    jan: { x: +(jan?.x ?? d.player.x).toFixed(2), z: +(jan?.z ?? d.player.z).toFixed(2), inside,
      bed: !!inside && jan?.state === 'SLEEPING' && jan.slot === 'sleep' },
    held: d.items.held,
    selected: d.items.selectedId,
    journal: d.journal.journal.state(),
    gates: d.gates.passState().map((w) => ({ ...w, left: +w.left.toFixed(4) })),
    opening: d.opening.phase === 'done' ? 'done' : 'resume',
    horse: d.riding.state(),
    view: { q: d.renderer.rotationQuadrant, zoom: +d.renderer.targetZoom.toFixed(2) },
    hints,
    remindedDay: d.sleep.remindedDay,
    events: d.events.state(),
    cast: d.cast.state(),
  };
}

/** Put the game into a saved state (from the title screen, or a check's reload). May throw
 *  (the story cannot take the saved ink state): the caller must then not save over the slot. */
export function applySave(d: SaveDeps, s: SaveData): void {
  const { sim, story, player } = d;
  const id = player.jan.id;
  // ids this game does not know (a hand-edited save, an item since removed) are dropped
  const items = s.story.items.filter((i) => d.knownItems.has(i));
  // the story first: flags show and hide the hotspots, the satchel and the journal follow it
  story.restore({ ...s.story, items });
  d.journal.journal.restore(s.journal);
  // Jan where he was (out of the saddle first: the horse's restore puts him back on it); a
  // place that is not walkable now (a changed map): the nearest that is, else his lodging
  if (d.riding.mounted) d.riding.restore({ lent: false, mounted: false, x: 0, z: 0, heading: 0 });
  const placed = (s.jan.inside && sim.placeInside(id, s.jan.inside))
    || sim.putControlled(id, s.jan.x, s.jan.z) || sim.putControlled(id, s.jan.x, s.jan.z, 16)
    || sim.placeInside(id, JAN_HOME);
  if (!placed) console.warn('[save] Jan could not be placed where the save has him');
  // the story's events at the saved clock: their people overridden before everyone is seated,
  // so those of an event under way are seated at its place (the cast is this build's)
  d.cast.matches(s.cast);
  d.events.restore(s.events, s.clock);
  sim.restoreClock(s.clock, s.hour);
  // (who has not set off yet leaves by the walk from where the clock seated him)
  d.events.refreshLeave();
  if (s.jan.inside && s.jan.bed) sim.restInBed(id, true);
  // the gates by the clock, then the wickets open in the save
  d.gates.update();
  d.gates.restorePasses(s.gates);
  // every horse placed for the hour, then Siwek where he was
  d.horses.resync();
  d.horses.update(sim.simTimeHours, [0, 0, 0, 0]);
  d.riding.restore(s.horse);
  d.opening.restore(s.opening);
  d.hotspots.refresh();
  const known = (i: string | null) => (i && items.includes(i) ? i : null);
  d.items.restore(known(s.held), known(s.selected));
  d.journal.refresh();
  // the hints shown already (an early save without the list: what the state says)
  const h = s.hints;
  d.journal.hinted = h ? h.includes('journal') : d.journal.journal.clues.length > 0;
  d.items.hinted = h ? h.includes('items') : items.length > 0 || s.story.flags.some((f) => f.startsWith('taken.'));
  d.riding.hinted = h ? h.includes('ride') : false;
  d.sleep.remindedDay = num(s.remindedDay) ? s.remindedDay : 0;
  // the camera on him, turned and zoomed as it was (validSave has checked the range)
  d.renderer.snapTo(player.x, player.z, s.view.zoom, s.view.q);
  d.renderer.recentre();
}

/**
 * When to save: asked for (`request`) after a conversation, a clue, an item; done at the next
 * quiet moment. Also every AUTOSAVE_S s and when the page is hidden (if quiet then).
 */
export class AutoSave {
  enabled = false;
  /** Saves written (checks). */
  count = 0;
  /** Writes that failed (checks). */
  failures = 0;
  lastReason = '';
  private pending: string | null = null;
  private sinceLast = 0;
  private timer = 0;
  /** After a failed write: wait this long (s) before the next try. */
  private retry = 0;
  private warned = false;
  /** The portraits' serial last written (they are written only when it changes). */
  private picturesWritten = -1;
  /** A save was written (the corner mark). */
  onSaved: (() => void) | null = null;
  /** A write failed (the first time only: a toast). */
  onFailed: (() => void) | null = null;
  /** Another tab wrote the slot: this one stops saving (a toast). */
  onOtherTab: (() => void) | null = null;

  private slot: SaveSlot;
  private gather: () => SaveData;
  private quiet: () => boolean;
  private portraits: () => { serial: number; get: () => Record<string, string> };

  constructor(slot: SaveSlot, gather: () => SaveData, quiet: () => boolean,
    portraits: () => { serial: number; get: () => Record<string, string> }) {
    this.slot = slot; this.gather = gather; this.quiet = quiet; this.portraits = portraits;
    const hidden = () => { if (document.visibilityState === 'hidden') this.now('hidden'); };
    document.addEventListener('visibilitychange', hidden);
    window.addEventListener('pagehide', () => this.now('hidden'));
    // two tabs on one slot would save over each other: the other tab's write wins
    window.addEventListener('storage', (e) => {
      if (e.key !== slot.key || !this.enabled || e.newValue === null) return;
      this.enabled = false;
      this.pending = null;
      this.onOtherTab?.();
    });
  }

  /** Save at the next quiet moment (the latest reason is kept: checks read it). */
  request(reason: string): void { if (this.enabled) this.pending = reason; }

  /** Save now if it is quiet (or `force`d by a caller that knows it is). */
  now(reason: string, force = false): boolean {
    if (!this.enabled || (!force && !this.quiet())) return false;
    const data = this.gather();
    let ok = this.slot.write(data);
    if (!ok) {
      // the pictures must not cost the game: without them, once more
      this.slot.dropPortraits();
      this.picturesWritten = -1;
      ok = this.slot.write(data);
    }
    if (!ok) {
      this.failures++;
      this.pending = this.pending ?? reason;
      this.retry = RETRY_S;
      if (!this.warned) { this.warned = true; this.onFailed?.(); }
      return false;
    }
    const p = this.portraits();
    if (p.serial !== this.picturesWritten && this.slot.writePortraits(p.get())) this.picturesWritten = p.serial;
    this.pending = null;
    this.sinceLast = 0;
    this.timer = 0;
    this.retry = 0;
    this.warned = false;
    this.count++; this.lastReason = reason; this.onSaved?.();
    return true;
  }

  update(dt: number): void {
    if (!this.enabled) return;
    this.sinceLast += dt;
    this.timer += dt;
    if (this.retry > 0) { this.retry -= dt; return; }
    if (this.pending && this.sinceLast >= MIN_GAP_S && this.quiet()) this.now(this.pending);
    else if (this.timer >= AUTOSAVE_S && this.quiet()) this.now('timer');
  }

  /** Testing: run the timer on as if `s` seconds had passed. */
  debugAdvance(s: number): void { this.timer += s; this.sinceLast += s; this.retry -= s; }

  get waiting(): string | null { return this.pending; }
}
