import type { SimulationEngine } from '../engine/simulation';
import type { ThreeIsometricRenderer } from '../engine/three-renderer';
import type { Horses } from '../engine/horses';
import type { GameStory, StorySnapshot } from './story';
import type { Player } from './player';
import type { Gates, WicketState } from './gates';
import type { Riding, RideState } from './riding';
import type { Opening } from './opening';
import type { JournalState } from './journal';
import type { JournalPlay } from './journal-play';
import type { ItemPlay } from './items-play';
import type { Hotspots } from './hotspots';

/**
 * The save (docs/rpg_plan.md section 1 "Saving", M4): one slot in localStorage, plain JSON with a
 * format version (SAVE_VERSION). It holds everything stateful of the game:
 * - the sim clock (unwrapped `clock` and the hour) and the story's start (the day follows);
 * - Jan: where he stands, the building he is in (parcel), whether he lies in his bed;
 * - the story: inkjs state JSON (variables, visit counts, flows), the flags (taken.<hotspot>
 *   included: what was picked up), the satchel in order, the clues;
 * - the item in hand and the one selected in the satchel; the journal (clues with their
 *   source, people met with their claims); open wickets (gates.passState); the opening's
 *   progress (done, or the warden's questioning still to finish); the horse (riding.state());
 *   the camera's turn and zoom.
 * Portraits of the people met go under a key of their own (PORTRAITS_KEY, best effort: a
 * quota error loses only the pictures). On load the clock is set to the saved time and
 * everyone is seated for it (setTime): citizens are where their day puts them (plan section 5).
 *
 * Saves happen only at quiet moments (`quiet`): no conversation or walk up to one, no satchel or
 * journal open, no pick-up under way, not getting on or off the horse, not in a doorway, not
 * during the title screen or a sleep. Autosave (`AutoSave`): after a conversation, a clue or an
 * item (asked for, then done at the next quiet moment), on sleep, every AUTOSAVE_S s, and when
 * the page is hidden. Everything is in try / catch: without storage the game runs, unsaved.
 */
export const SAVE_VERSION = 1;
export const SAVE_KEY = 'lublin1392.save';
export const PORTRAITS_KEY = 'lublin1392.portraits';
/** Autosave this often (real seconds) while playing. */
export const AUTOSAVE_S = 180;
/** No two saves closer than this (s), unless forced. */
const MIN_GAP_S = 2;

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
}

export type SlotRead = { status: 'none' } | { status: 'ok'; data: SaveData } | { status: 'bad' | 'old'; raw: string };

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const strs = (v: unknown): v is string[] => Array.isArray(v) && v.every((s) => typeof s === 'string');

/** The checks a save must pass before it is applied (a hand-edited or damaged one is refused). */
export function validSave(d: unknown): d is SaveData {
  const s = d as SaveData;
  if (!s || typeof s !== 'object' || s.game !== 'lublin1392' || s.v !== SAVE_VERSION) return false;
  if (!num(s.clock) || !num(s.hour) || s.hour < 0 || s.hour >= 24) return false;
  const st = s.story;
  if (!st || typeof st.ink !== 'string' || !strs(st.flags) || !strs(st.items) || !strs(st.clues)) return false;
  if (!st.start || !num(st.start.clock) || !num(st.start.hour)) return false;
  if (!s.jan || !num(s.jan.x) || !num(s.jan.z)) return false;
  if (!s.journal || !Array.isArray(s.journal.clues) || !Array.isArray(s.journal.people)) return false;
  if (!Array.isArray(s.gates) || !s.horse || typeof s.horse.lent !== 'boolean') return false;
  if (s.opening !== 'done' && s.opening !== 'resume') return false;
  try { JSON.parse(st.ink); } catch { return false; }
  return true;
}

/** The slot in localStorage. Every access may throw (private mode, storage blocked): caught. */
export class SaveSlot {
  readonly storage: boolean;
  private key: string;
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

  clear(): void { try { localStorage.removeItem(this.key); } catch { /* blocked */ } }

  readPortraits(): Record<string, string> {
    try {
      const r = JSON.parse(localStorage.getItem(PORTRAITS_KEY) ?? '{}');
      return r && typeof r === 'object' ? r : {};
    } catch { return {}; }
  }

  writePortraits(p: Record<string, string>): void {
    try { localStorage.setItem(PORTRAITS_KEY, JSON.stringify(p)); } catch { /* quota: pictures only */ }
  }
}

export interface SaveDeps {
  sim: SimulationEngine; renderer: ThreeIsometricRenderer; horses: Horses; story: GameStory; player: Player;
  gates: Gates; riding: Riding; opening: Opening; journal: JournalPlay; items: ItemPlay; hotspots: Hotspots;
}

/** Gather the save from the game now. */
export function gatherSave(d: SaveDeps): SaveData {
  const jan = d.sim.controlState(d.player.jan.id);
  const inside = jan?.inside && jan.inside !== '?' ? jan.inside : null;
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
  };
}

/** Put the game into a saved state (from the title screen, or a check's reload). */
export function applySave(d: SaveDeps, s: SaveData): void {
  const { sim, story, player } = d;
  const id = player.jan.id;
  // the story first: flags show and hide the hotspots, the satchel and the journal follow it
  story.restore(s.story);
  d.journal.journal.restore(s.journal);
  // Jan where he was (out of the saddle first: the horse's restore puts him back on it)
  if (d.riding.mounted) d.riding.restore({ lent: false, mounted: false, x: 0, z: 0, heading: 0 });
  if (s.jan.inside && sim.placeInside(id, s.jan.inside)) { /* indoors */ } else sim.putControlled(id, s.jan.x, s.jan.z);
  sim.restoreClock(s.clock, s.hour);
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
  d.items.restore(s.held, s.selected);
  d.journal.refresh();
  // the camera on him, turned and zoomed as it was
  const q = Number.isInteger(s.view?.q) ? s.view.q : d.renderer.rotationQuadrant;
  d.renderer.snapTo(player.x, player.z, num(s.view?.zoom) ? s.view.zoom : undefined, q);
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
  lastReason = '';
  private pending: string | null = null;
  private sinceLast = 0;
  private timer = 0;
  /** A save was written (the corner mark). */
  onSaved: (() => void) | null = null;

  private slot: SaveSlot;
  private gather: () => SaveData;
  private quiet: () => boolean;
  private portraits: () => Record<string, string>;

  constructor(slot: SaveSlot, gather: () => SaveData, quiet: () => boolean, portraits: () => Record<string, string>) {
    this.slot = slot; this.gather = gather; this.quiet = quiet; this.portraits = portraits;
    const hidden = () => { if (document.visibilityState === 'hidden') this.now('hidden'); };
    document.addEventListener('visibilitychange', hidden);
    window.addEventListener('pagehide', () => this.now('hidden'));
  }

  /** Save at the next quiet moment (the latest reason is kept: checks read it). */
  request(reason: string): void { if (this.enabled) this.pending = reason; }

  /** Save now if it is quiet (or `force`d by a caller that knows it is). */
  now(reason: string, force = false): boolean {
    if (!this.enabled || (!force && !this.quiet())) return false;
    const ok = this.slot.write(this.gather());
    if (ok) this.slot.writePortraits(this.portraits());
    this.pending = null;
    this.sinceLast = 0;
    this.timer = 0;
    if (ok) { this.count++; this.lastReason = reason; this.onSaved?.(); }
    return ok;
  }

  update(dt: number): void {
    if (!this.enabled) return;
    this.sinceLast += dt;
    this.timer += dt;
    if (this.pending && this.sinceLast >= MIN_GAP_S && this.quiet()) this.now(this.pending);
    else if (this.timer >= AUTOSAVE_S && this.quiet()) this.now('timer');
  }

  /** Testing: run the timer on as if `s` seconds had passed. */
  debugAdvance(s: number): void { this.timer += s; this.sinceLast += s; }

  get waiting(): string | null { return this.pending; }
}
