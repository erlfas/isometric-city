import type { Citizen } from '../types';
import type { Activity } from '../engine/life';
import type { SimulationEngine } from '../engine/simulation';
import type { ThreeIsometricRenderer } from '../engine/three-renderer';
import type { Soundscape } from '../engine/audio';
import { GESTURES } from '../engine/gestures';
import type { Player } from './player';
import type { Conversation } from './conversation';
import type { GameStory } from './story';
import type { Cast } from './cast';
import { L } from './lines';
import type { ItemsData } from './inventory';

/**
 * The story's timed and flag-triggered events (RPG M5; docs/story/case_drowned_scribe.md
 * section 6), run on the sim clock on top of the citizens' days (life.ts): the story takes its
 * people out of their routine with `sim.override` (a place, a state, until when) and lets them
 * go afterwards (`sim.clearOverride`: back to their day).
 *
 * - E2, the funeral (day 2, terce): told by the priest and the journal ("tomorrow / today at
 *   terce"), a thought of Jan's on the morning of day 2 and a passing bell after the prime peal.
 *   The priest, the cast and a dozen mourners (called from 5:12, when the gates open, so the
 *   farthest are there by 9:00) gather at the bier before the Fara's south porch (the knell
 *   after the terce peal), the priest says the office; at 9:36 the procession goes to the grave
 *   (flag `e2_procession`: too late to tell the priest; in the churchyard if Jan has shown him
 *   how Mikołaj died, flag `burial_holy`; otherwise by the town wall) and once most are there
 *   he is buried (flags `e2_buried` and `buried_holy` | `buried_wall`: the bier goes, the grave
 *   shows); all go home at 11:00.
 * - E3 (the first evening after Jan asks about the missing leaves, flag `asked_leaves`):
 *   Kesselhut waits at Jan's lodging from vespers to 20:30 and walks up to him when he comes
 *   (Ink `kesselhut`, `e3_now`); every evening until Ink sets `e3_done`.
 * - E4 (the vespers after the evening Kesselhut learns of the friars, `kesselhut_knows_friars`,
 *   or a day after Jan found C12): Kesselhut asks Brother Wincenty at the friary gate for "the
 *   scribe's things" and is refused; Jan near enough sees it (flag `e4_seen`).
 * - E5 (each evening once Bartosz has been asked about the purse, `bartosz_pressed`): Bartosz
 *   leaves the mill at 17:00 and drinks at Dorota's until compline; the mill stands empty.
 * - V1 / V2, the vigil by the bier until the funeral: the priest by day (8-19; the Fara has no
 *   interior, so in it he could not be talked to), Agnieszka praying at vespers (18-19).
 * - E7, the council (day 3 at nones, then daily): the wójt, Kesselhut and six councillors (men)
 *   sit before the town hall's arcade until 16:30 (`council_now`; the accusation is M6).
 * - W1, the wójt by day (8:30-18, not during the funeral or the council): before the town hall's
 *   arcade, where he can be talked to (the town hall has no interior).
 * - W2 / W3 (M6), Agnieszka in the yard of Mikołaj's lodgings and Brother Wincenty before the
 *   friary gate (7-17, not during the funeral): both work indoors, where they cannot be talked to.
 * - W4 / W5 (M6 review), Barbara a step out of her workshop's door (7-18) and Dorota out of her
 *   brew-house's (7-20:45, busiest at vespers), not during the funeral: C7 and C10 need them.
 *
 * One citizen can be in two events (Kesselhut leaves the council for E3): the later one's
 * override replaces the earlier's, and an event lets go only of those still on its own
 * override (Member.act), so the council's end does not wipe his visit. While Jan is near and
 * outdoors, what stands between the camera and an event's leading people is ghosted (the
 * conversation's ghostForPair), and the first time he sees E2 or E7 the camera eases in on it.
 *
 * Each event has a window in day hours: participants set off early enough to be there at its
 * start (their walk estimated by `sim.travelHours`), stand at their places facing what matters
 * (the bier, the grave, the wójt), play listen / talk loops and one-off gestures, and are let
 * go at its end. An event becomes *done* by its own rule (fixed ones at their end, E3 when Ink
 * sets `e3_done`, the repeating ones per day). A funeral the clock jumped over (a night's sleep,
 * a debug hour) is done without anyone walking (E2's flags set); a skipped E3 / E4 is not done
 * and comes the next evening.
 *
 * Saved: the done events and when the trigger flags were set (`state()` / `restore()`); what is
 * under way is derived again from the clock, and its people are seated at their places.
 */

/** The case's events, and the vigil by the body before the funeral: V1 the priest by day (so he
 *  can be talked to: the Fara has no interior and he would be out of reach in it), V2 Agnieszka
 *  praying by the body at vespers (case section 4). */
export type EventId = 'E2' | 'E3' | 'E4' | 'E5' | 'E7' | 'V1' | 'V2' | 'W1' | 'W2' | 'W3' | 'W4' | 'W5';

export interface EventsState {
  done: string[];
  /** Clock (sim hours, unwrapped) each trigger flag was set at. */
  flagAt: Record<string, number>;
}

interface Member {
  i: number;
  c: Citizen;
  role: 'lead' | 'cast' | 'crowd';
  /** Where it stands (a point) or goes (a building); faces (fx, fz) once there. */
  loc: string;
  state: string;
  task: string;
  fx: number; fz: number;
  /** Clock it sets off at. */
  leave: number;
  sent: boolean;
  /** The override this event gave it (sim.override's); another event's since = not ours. */
  act: Readonly<Activity> | null;
  /** Loop while there. */
  anim: 'listen' | 'talk' | 'idle' | null;
  /** Next one-off gesture (real s). */
  nextGesture: number;
}

interface Running {
  key: string;
  id: EventId;
  day: number;
  /** Clock of the window's start and end on its day. */
  t0: number; t1: number;
  members: Member[];
  phase: string;
  /** Real seconds until the next bubble. */
  bubbleIn: number;
  bubbleK: number;
  /** E3: Kesselhut is walking up to Jan / has (once) / the knock was heard. */
  approaching: boolean; approached: boolean; knocked: boolean;
  /** E3: seconds before he follows Jan again. */
  recall: number;
  seen: boolean;
  /** E3: real seconds before he tries to open the conversation again (it was refused). */
  openIn: number;
  /** E2: the passing bell at prime has been rung (or its time passed unheard). */
  prime: boolean;
}

interface Def {
  id: EventId;
  /** Day hours: earliest call, start, end. */
  call: number; start: number; end: number;
  /** Once (done at its end, or by its flag) or every day it applies. */
  repeat: boolean;
  applies(day: number, t0: number, t1: number): boolean;
}

/** The funeral's places (world x, z): the bier before the Fara's south porch, the two graves
 *  (the churchyard's, north of the church; outside it by the town wall). Defaults: the
 *  constructor reads them from story/items.json (hotspots body, grave_holy, grave_wall). */
export interface FuneralPlaces { bier: P; priest: P; graveHoly: P; graveWall: P }
type P = { x: number; z: number };
/** The council before the town hall's arcade: the wójt's place and where the ring faces. */
export const COUNCIL = { head: { x: -1.6, z: 6.0 }, centre: { x: -1.6, z: 8.6 } };

/** E2: the procession to the grave sets off (day hour; the graves are 40-60 m from the bier,
 *  some 25-40 sim minutes' walk round the church). */
const E2_BURIAL = 9.6;
/** E2: buried once this share of the mourners is at the grave (or this long after the
 *  procession set off, h). */
const E2_AT_GRAVE = 0.7, E2_GRAVE_LATE = 0.75;
/** Set off this much earlier than the walk estimate says (it is straight-line x 1.35; round
 *  the gates and the bridge it is often more), and a margin (h). */
const LEAVE_SLACK = 1.3, LEAVE_MARGIN = 0.25;
/** Real seconds after a canonical hour's peal before the story's own bell (no clash). */
const AFTER_PEAL = 16;
/** The camera's zoom when it eases in on E2 / E7 the first time (the player's is ~14). */
const FRAME_ZOOM = 9;
type View = { x: number; z: number; zoom: number };
/** Jan this near (m) sees what an event shows (a thought, E4's flag). */
const SEE_R = 18;
/** E3: Kesselhut walks up to Jan this near. */
const E3_CALL_R = 10;
const MOURNERS = 12;
const COUNCILLORS = 6;

export class StoryEvents {
  readonly running = new Map<string, Running>();
  done = new Set<string>();
  flagAt: Record<string, number> = {};
  /** A toast: a line id (over Jan, or over a citizen). */
  onToast: ((lineId: string, opts?: { who?: Citizen }) => void) | null = null;
  /** The player is busy (satchel, journal, sleep): nobody walks up to him now. */
  busy: (() => boolean) | null = null;
  /** An event started or ended (autosave; checks). */
  onChange: ((key: string, started: boolean) => void) | null = null;
  /** Fired events, in order (checks): key, what, clock. */
  readonly log: { key: string; what: string; clock: number }[] = [];

  private defs: Def[];
  private sim: SimulationEngine;
  private renderer: ThreeIsometricRenderer;
  private audio: Soundscape;
  private player: Player;
  private conversation: Conversation;
  private story: GameStory;
  private cast: Cast;
  private inkVars = new Map<string, boolean>();
  readonly funeral: FuneralPlaces = {
    bier: { x: 133.3, z: 33.9 }, priest: { x: 133.3, z: 32.3 },
    graveHoly: { x: 149.5, z: -2.0 }, graveWall: { x: 171.5, z: -12.0 },
  };
  /** W2: where Agnieszka stands in the lodgings' yard and what she faces (from items.json). */
  private yard: { at: P; face: P } | null = null;
  /** E3s whose Kesselhut has reached the lodging (before their start: the visit is on). */
  private readonly e3Arrived = new Set<string>();
  /** The ghost set this class put on the renderer (talkPair) while Jan watches an event. */
  private watchPair: Citizen[] | null = null;
  /** The camera easing in on an event the first time it is seen (real s left). */
  private frame: { o: View; from: View; to: View; t: number } | null = null;

  constructor(d: { sim: SimulationEngine; renderer: ThreeIsometricRenderer; audio: Soundscape; player: Player;
    conversation: Conversation; story: GameStory; cast: Cast; items?: ItemsData }) {
    this.sim = d.sim; this.renderer = d.renderer; this.audio = d.audio; this.player = d.player;
    this.conversation = d.conversation; this.story = d.story; this.cast = d.cast;
    // the bier and the graves where story/items.json puts them (one place for both)
    const at = (id: string) => d.items?.hotspots.find((h) => h.id === id)?.at;
    const b = at('body'), gh = at('grave_holy'), gw = at('grave_wall');
    if (b) { this.funeral.bier = { x: b[0], z: b[2] }; this.funeral.priest = { x: b[0], z: b[2] - 1.6 }; }
    if (gh) this.funeral.graveHoly = { x: gh[0], z: gh[2] };
    if (gw) this.funeral.graveWall = { x: gw[0], z: gw[2] };
    // Agnieszka by day (W2): in the yard, a few steps from its door (story/items.json lodgings_door)
    const ld = at('lodgings_door');
    if (ld) this.yard = { at: { x: ld[0] + 1.8, z: ld[2] - 3.4 }, face: { x: ld[0], z: ld[2] } };
    const flagBy = (f: string, t: number) => this.flagAt[f] !== undefined && this.flagAt[f] < t;
    const any = (id: EventId) => { for (const r of this.running.values()) if (r.id === id) return true; return false; };
    this.defs = [
      // called from 5:12 (the gates open at 5): the farthest mourner walks 2.6 h
      { id: 'E2', call: 5.2, start: 9, end: 11, repeat: false, applies: (day) => day === 2 },
      { id: 'E3', call: 15.5, start: 18, end: 20.5, repeat: false,
        applies: (_day, t0) => flagBy('asked_leaves', t0) && !this.story.flags.has('e3_done') },
      // (he lives inside the walls and Jan's lodging is outside them: told in E3, he goes the
      // next evening; a walk across the town takes the sim an hour or two)
      { id: 'E4', call: 16, start: 18, end: 19.5, repeat: false,
        applies: (_day, t0) => !this.running.has('E3') && (flagBy('kesselhut_knows_friars', t0)
          || (this.clueAt('C12') !== null && this.clueAt('C12')! + 24 <= t0)) },
      // he leaves the mill at 17:00 whatever his walk: the mill is empty from then
      // (let go at 20:15, so he is home inside the walls before the gates shut)
      { id: 'E5', call: 17, start: 17, end: 20.25, repeat: true, applies: (_day, t0) => flagBy('bartosz_pressed', t0) },
      { id: 'E7', call: 14.0, start: 15, end: 16.5, repeat: true, applies: (day) => day >= 3 },
      // (after E2 and E7 in this list: one starting ends W1 in the same sync)
      { id: 'W1', call: 8.2, start: 8.5, end: 18, repeat: true, applies: () => !any('E2') && !any('E7') },
      // W2 / W3 (M6): Agnieszka in the lodgings' yard and Brother Wincenty at the friary gate by day,
      // where they can be talked to (both work indoors, out of reach)
      { id: 'W2', call: 6.8, start: 7, end: 17, repeat: true, applies: () => !any('E2') },
      { id: 'W3', call: 6.8, start: 7, end: 17, repeat: true, applies: () => !any('E2') },
      // W4 / W5 (M6 review): Barbara at her workshop's door by day, Dorota at her brew-house's
      // until compline (busiest at vespers): inside at the bench neither could be talked to
      { id: 'W4', call: 6.8, start: 7, end: 18, repeat: true, applies: () => !any('E2') },
      { id: 'W5', call: 6.8, start: 7, end: 20.75, repeat: true, applies: () => !any('E2') },
      { id: 'V1', call: 7.5, start: 8, end: 19, repeat: true,
        applies: () => !this.story.flags.has('e2_buried') && !this.running.has('E2') },
      { id: 'V2', call: 17.2, start: 18, end: 19, repeat: true,
        applies: () => !this.story.flags.has('e2_buried') && !this.running.has('E2') },
    ];
    // when the trigger flags were set (the rule "the first evening after ...")
    const was = this.story.onFlag;
    this.story.onFlag = (name) => {
      if (this.flagAt[name] === undefined) this.flagAt[name] = this.sim.clockHours;
      was?.(name);
    };
  }

  /** Who is framed with a conversation partner (conversation.framedWith): the wójt presiding
   *  over the council has Kesselhut on the bench framed with him (he speaks in the verdict). */
  framedWith(c: Citizen): Citizen[] {
    if (!this.isOn('E7') || c !== this.cast.citizen('wojt')) return [];
    const k = this.cast.citizen('kesselhut');
    const r = [...this.running.values()].find((q) => q.id === 'E7');
    return k && r?.members.some((m) => m.c === k && this.own(m)) ? [k] : [];
  }

  /** The journal holds the full proof (main.ts sets it): Jan's thought at the council's first sight. */
  proofReady: (() => boolean) | null = null;
  /** When a clue was found (clock), from the journal (main.ts sets it). */
  clueClock: ((id: string) => number | null) | null = null;
  private clueAt(id: string): number | null { return this.clueClock?.(id) ?? null; }

  /** Clock at day hour h of story day `day`. */
  private clockOf(day: number, h: number): number {
    const s = this.story.startPoint;
    return s.clock + (day - 1) * 24 + (h - s.hour);
  }

  // ---------------------------------------------------------------- per frame

  update(dt: number): void {
    this.sync(this.sim.clockHours, false);
    for (const r of this.running.values()) this.tend(r, dt);
    // (from the event's start, not its call: met on his way there he is not there yet)
    this.setInk('funeral_now', this.isOn('E2'));
    this.setInk('e3_now', this.isOn('E3') || [...this.running.values()].some((r) => r.id === 'E3' && this.e3Arrived.has(r.key)));
    this.setInk('council_now', this.isOn('E7'));
    this.morning();
    this.watch(dt);
  }

  /** An event of this kind under way (its start reached, not only called). */
  private isOn(id: EventId): boolean {
    const clock = this.sim.clockHours;
    for (const r of this.running.values()) if (r.id === id && clock >= r.t0) return true;
    return false;
  }

  /** Day 2 before terce: Jan's thought naming the funeral's place and hour, once (after the
   *  night's sleep, when nothing else holds him). */
  private morning(): void {
    if (this.done.has('E2.told') || this.done.has('E2') || this.story.dayAt(this.sim.clockHours) !== 2) return;
    const h = this.sim.simTimeHours;
    if (h < 5 || h >= 9 || this.busy?.() || this.conversation.active) return;
    this.done.add('E2.told');
    this.log.push({ key: 'E2', what: 'told', clock: this.sim.clockHours });
    this.onToast?.('jan.e2.morning.01');
  }

  /** The ambient knot's period for an event's member at its place (ambient.ink): what a mourner
   *  or a councillor says there, instead of trade talk. Null = the time of day's. */
  eventPeriod(c: Citizen): string | null {
    for (const r of this.running.values()) {
      if ((r.id !== 'E2' && r.id !== 'E7') || this.sim.clockHours < r.t0 - 0.5) continue;
      const m = r.members.find((q) => q.c === c);
      if (m && this.own(m)) return r.id === 'E2' ? 'funeral' : 'council';
    }
    return null;
  }

  /** Still on the override this event gave it (not let go, not taken by another event). */
  private own(m: Member): boolean { return m.act !== null && this.sim.overrideOf(m.i) === m.act; }

  /** Jan near an event under way and outdoors: what stands between the camera and him and its
   *  leading people is ghosted (renderer.talkPair, as a conversation's); once they are on
   *  screen it is seen (E4's flag, the thoughts; E2 / E7 framed once). */
  private watch(dt: number): void {
    const jan = this.player.jan, conv = this.conversation;
    let pair: Citizen[] | null = null;
    if (!conv.active && !jan.hidden && !this.sim.insideOf(jan)) {
      const jx = jan.currentX ?? 0, jz = jan.currentZ ?? 0;
      for (const r of this.running.values()) {
        if (r.phase === 'call' || r.id === 'E3' || r.id === 'E5' || r.id[0] === 'W') continue;
        const lead = this.leading(r);
        if (!lead.some((c) => Math.hypot((c.currentX ?? 0) - jx, (c.currentZ ?? 0) - jz) < SEE_R)) continue;
        pair = [jan, ...lead];
        if (!r.seen && lead.every((c) => this.onScreen(c))) this.seen(r, lead);
        break;
      }
    }
    if (pair) { this.renderer.talkPair = pair; this.watchPair = pair; }
    else if (this.watchPair) {
      if (this.renderer.talkPair === this.watchPair) this.renderer.talkPair = null;
      this.watchPair = null;
    }
    this.ease(dt);
  }

  /** Up to two of an event's people at their places: the lead, then the cast (ghosting rays
   *  are cast per person, so not the whole crowd). */
  private leading(r: Running): Citizen[] {
    const out: Citizen[] = [];
    for (const role of ['lead', 'cast'] as const) {
      for (const m of r.members) {
        if (out.length >= 2) return out;
        if (m.role === role && !m.c.hidden && this.own(m) && this.sim.atOverride(m.i)) out.push(m.c);
      }
    }
    return out;
  }

  private onScreen(c: Citizen): boolean {
    const p = this.renderer.worldToScreen(c.currentX ?? 0, (c.y ?? 0) + 1, c.currentZ ?? 0);
    return p.x > 30 && p.y > 30 && p.x < window.innerWidth - 30 && p.y < window.innerHeight - 30;
  }

  private seen(r: Running, lead: Citizen[]): void {
    r.seen = true;
    this.log.push({ key: r.key, what: 'seen', clock: this.sim.clockHours });
    // (the council: ready, by the journal's verdict, or not yet)
    const e7 = this.proofReady?.() ? 'jan.e7.watch.ready.01' : 'jan.e7.watch.01';
    const thought = r.id === 'E2' ? 'jan.e2.watch.01' : r.id === 'E4' ? 'jan.e4.seen.01' : r.id === 'E7' ? e7 : null;
    if (r.id === 'E4') this.story.setFlag('e4_seen');
    if (thought) this.onToast?.(thought);
    if ((r.id !== 'E2' && r.id !== 'E7') || this.renderer.cameraOverride) return;
    // the camera eases in on it for a few seconds (between Jan and the lead), then lets go
    const jan = this.player.jan, c = lead[0];
    const x = (c.currentX ?? 0) * 0.7 + (jan.currentX ?? 0) * 0.3, z = (c.currentZ ?? 0) * 0.7 + (jan.currentZ ?? 0) * 0.3;
    const cp = this.renderer.currentPos, zoom = this.renderer.zoom;
    const o = { x: cp.x, z: cp.z, zoom };
    this.frame = { o, from: { ...o }, to: { x, z, zoom: Math.min(zoom, FRAME_ZOOM) }, t: 0 };
    this.renderer.cameraOverride = o;
  }

  /** The framing of seen(): eased in over 1.2 s, held to 4.5 s, then let go (the camera lerps
   *  back to Jan); dropped at once for a conversation or another override. */
  private ease(dt: number): void {
    const f = this.frame;
    if (!f) return;
    const mine = this.renderer.cameraOverride === f.o;
    f.t += dt;
    if (!mine || this.conversation.active || f.t >= 4.5) {
      if (mine) this.renderer.cameraOverride = null;
      this.frame = null;
      return;
    }
    const e = Math.min(1, f.t / 1.2), s = e * e * (3 - 2 * e);
    f.o.x = f.from.x + (f.to.x - f.from.x) * s;
    f.o.z = f.from.z + (f.to.z - f.from.z) * s;
    f.o.zoom = f.from.zoom + (f.to.zoom - f.from.zoom) * s;
  }

  private setInk(name: string, v: boolean): void {
    if (this.inkVars.get(name) === v) return;
    this.inkVars.set(name, v);
    this.story.setVariable(name, v);
  }

  /** What should be running at this clock: start what has begun, end what is over. `seat`: put
   *  those whose event is under way at their places at once (a load, a clock jump). */
  sync(clock: number, seat: boolean): void {
    const day = this.story.dayAt(clock);
    for (const def of this.defs) {
      const key = def.repeat ? `${def.id}.d${day}` : def.id;
      const t0 = this.clockOf(day, def.start), t1 = this.clockOf(day, def.end), tc = this.clockOf(day, def.call);
      // an instance of an earlier day (the clock skipped past midnight): over
      for (const q of [...this.running.values()]) if (q.id === def.id && q.day !== day) this.finish(q, clock >= q.t1);
      const r = this.running.get(key);
      if (r) {
        if (clock >= r.t1 || !def.applies(r.day, r.t0, r.t1)) this.finish(r, clock >= r.t1);
        continue;
      }
      if (this.done.has(key)) continue;
      if (clock >= tc && clock < t1 && def.applies(day, t0, t1)) {
        const q = this.start(def, key, day, t0, t1, clock);
        if (seat) this.seatAll(q, clock);
      } else if (!def.repeat && clock >= t1 && def.id === 'E2' && day >= 2) {
        // the clock went past the funeral (a night's sleep, a jump): it happened without Jan
        this.bury();
        this.markDone(key, 'passed', clock);
      }
    }
    // E2 is only ever on day 2: a game loaded on day 3 has it done
    if (day > 2 && !this.done.has('E2')) { this.bury(); this.markDone('E2', 'passed', clock); }
  }

  // ---------------------------------------------------------------- start / end

  private start(def: Def, key: string, day: number, t0: number, t1: number, clock: number): Running {
    const r: Running = { key, id: def.id, day, t0, t1, members: [], phase: 'call', bubbleIn: 3, bubbleK: 0,
      approaching: false, approached: false, knocked: false, recall: 0, seen: false, openIn: 0, prime: false };
    this.running.set(key, r);
    if (def.id === 'E2') this.castFuneral(r);
    else if (def.id === 'E3') this.castVisit(r);
    else if (def.id === 'E4') this.castFriary(r);
    else if (def.id === 'E5') this.castTavern(r);
    else if (def.id === 'E7') this.castCouncil(r);
    else if (def.id === 'W1') this.castWojt(r);
    else if (def.id === 'W2' || def.id === 'W3') this.castByDay(r, def.id);
    else if (def.id === 'W4' || def.id === 'W5') this.castAtWork(r, def.id === 'W4' ? 'barbara' : 'dorota');
    else this.castVigil(r, def.id === 'V1' ? 'priest' : 'agnieszka');
    this.leaveTimes(r, def);
    this.log.push({ key, what: 'start', clock });
    this.onChange?.(key, true);
    return r;
  }

  /** When each member sets off: early enough to be there at the start (its walk from where it
   *  is now), not before the call. */
  private leaveTimes(r: Running, def: Def): void {
    for (const m of r.members) if (!m.sent) m.leave = Math.max(this.clockOf(r.day, def.call), this.leaveBy(m, r));
  }

  /** The latest clock m can set off from where it is now and be there at the start. */
  private leaveBy(m: Member, r: Running): number {
    return r.t0 - this.sim.travelHours(m.i, m.loc) * LEAVE_SLACK - LEAVE_MARGIN;
  }

  /** After a load has seated everyone for the saved clock: the leave times of those not yet
   *  sent again, from where they are now (restore ran before the clock seated them). */
  refreshLeave(): void {
    for (const r of this.running.values()) {
      const def = this.defs.find((d) => d.id === r.id);
      if (def) this.leaveTimes(r, def);
    }
  }

  /** Let everyone go (back to their day); done if `over` (the event took place). */
  private finish(r: Running, over: boolean): void {
    this.running.delete(r.key);
    for (const m of r.members) this.release(m);
    if (r.approaching) this.stopApproach(r);
    if (r.id === 'E2' && over) this.bury();
    if (over && r.id !== 'E3') this.markDone(r.key, 'end', this.sim.clockHours);
    else this.log.push({ key: r.key, what: over ? 'end' : 'off', clock: this.sim.clockHours });
    if (r.id === 'E3' && this.story.flags.has('e3_done')) this.done.add('E3');
    this.onChange?.(r.key, false);
  }

  private markDone(key: string, what: string, clock: number): void {
    this.done.add(key);
    this.log.push({ key, what, clock });
  }

  /** Let a member go, only if it is still on this event's override (another event that took
   *  it over since keeps it, its look and loops included). */
  private release(m: Member): void {
    if (!m.sent) return;
    if (!this.own(m)) { m.act = null; return; }
    const c = m.c;
    c.gesture = undefined;
    if (c.activityAnim === 'talk' || c.activityAnim === 'listen') c.activityAnim = undefined;
    c.faceYaw = undefined;
    this.sim.clearOverride(m.i, m.act);
    m.act = null;
  }

  /** The funeral's end, or a funeral that took place without Jan: the body is buried. */
  private bury(): void {
    if (this.story.flags.has('e2_buried')) return;
    this.buryAt(this.story.flags.has('burial_holy'));
  }

  /** Buried in the churchyard (holy) or by the wall: the bier goes, the grave shows. */
  private buryAt(holy: boolean): void {
    this.story.setFlag('e2_procession');
    if (holy) this.story.setFlag('buried_holy'); else this.story.setFlag('buried_wall');
    this.story.setFlag('e2_buried');
  }

  /** Everyone of an event under way put at their place now (a load, a jump into it). */
  private seatAll(r: Running, clock: number): void {
    if (clock < r.t0) {
      // still gathering: those who would have set off by now are there already (early)
      for (const m of r.members) if (clock >= m.leave) { this.send(m, r); this.sim.seatOverride(m.i); }
      return;
    }
    const grave = r.id === 'E2' && clock >= this.clockOf(r.day, E2_BURIAL);
    if (grave) this.toGrave(r, true);
    for (const m of r.members) { this.send(m, r); this.sim.seatOverride(m.i); }
    // seated round the grave: he is in it (no knell on a load)
    if (grave && !this.story.flags.has('e2_buried')) this.buryAt(this.story.flags.has('burial_holy'));
  }

  private send(m: Member, r: Running): void {
    m.sent = true;
    m.act = this.sim.override(m.i, m.loc, m.state, m.task, r.t1);
  }

  // ---------------------------------------------------------------- who goes where

  private member(i: number, role: Member['role'], loc: string, state: string, task: string,
    face: { x: number; z: number }, anim: Member['anim']): Member | null {
    const c = this.sim.citizens[i];
    if (!c || c.controlled || i < 0) return null;
    return { i, c, role, loc, state, task, fx: face.x, fz: face.z, leave: 0, sent: false, act: null, anim, nextGesture: 4 + Math.random() * 8 };
  }

  /** Distinct walkable points near the wanted ones (0.5 m cells, none twice). */
  private spots(wanted: { x: number; z: number }[]): { x: number; z: number }[] {
    const nav = this.sim.nav, used = new Set<string>();
    return wanted.map((w) => {
      for (let r = 0; r <= 3; r += 0.5) {
        const n = r === 0 ? 1 : Math.round(r * 8);
        for (let k = 0; k < n; k++) {
          const a = (k / n) * Math.PI * 2;
          const x = w.x + Math.cos(a) * r, z = w.z + Math.sin(a) * r;
          const key = `${Math.round(x * 2)},${Math.round(z * 2)}`;
          if (used.has(key) || !nav.isFree(x, z) || nav.clearance(x, z) < 0.4) continue;
          used.add(key);
          return { x, z };
        }
      }
      return w;
    });
  }

  private pt(p: { x: number; z: number }): string { return `pt:${p.x.toFixed(2)},${p.z.toFixed(2)}`; }

  /** Ambient people for a gathering: the n whose home is nearest (x, z), not the cast, not the
   *  watch on duty, not carried; the same people each time (plan order, by distance). */
  private crowd(x: number, z: number, n: number, ok: (c: Citizen, i: number) => boolean): number[] {
    const sim = this.sim, out: { i: number; d: number }[] = [];
    sim.citizens.forEach((c, i) => {
      if (c.controlled || this.story.cast.has(c.id) || sim.isCarried(i) || sim.isReserved(i) || sim.isSummoned(i)) return;
      const role = sim.life.minds[i]?.role;
      if (role === 'guard_day' || role === 'guard_night') return;
      if (!ok(c, i)) return;
      const p = sim.parcelMap.get(c.homeParcelId);
      if (!p) return;
      out.push({ i, d: Math.hypot(p.x - x, p.z - z) });
    });
    out.sort((a, b) => a.d - b.d || a.i - b.i);
    return out.slice(0, n).map((o) => o.i);
  }

  private castFuneral(r: Running): void {
    const F = this.funeral, B = F.bier;
    const priest = this.cast.index('priest');
    const castIds = ['agnieszka', 'wojt', 'kesselhut', 'wincenty', 'barbara', 'dorota', 'bartosz', 'sedziwoj'];
    const people = [...castIds.map((s) => this.cast.index(s)).filter((i) => i >= 0),
      ...this.crowd(B.x, B.z, MOURNERS, (c) => c.guildRank !== 'apprentice')];
    // rows south of the bier, facing it; the cast in front
    const want: { x: number; z: number }[] = [];
    for (let k = 0; k < people.length; k++) {
      const row = Math.floor(k / 7), col = k % 7;
      want.push({ x: B.x + (col - 3) * 1.1 + (row % 2) * 0.5, z: B.z + 2.0 + row * 1.2 });
    }
    const at = this.spots([F.priest, ...want]);
    const task = 'Mourning the town scribe at the Fara';
    if (priest >= 0) {
      const m = this.member(priest, 'lead', this.pt(at[0]), 'PRAYING', 'Saying the office of the dead', { x: B.x, z: B.z + 6 }, 'talk');
      if (m) r.members.push(m);
    }
    people.forEach((i, k) => {
      const m = this.member(i, k < castIds.length ? 'cast' : 'crowd', this.pt(at[k + 1]), 'PRAYING', task, B, 'listen');
      if (m) r.members.push(m);
    });
  }

  /** The procession: everyone to the grave (holy ground or by the wall); the bier stays until
   *  most are there (tend: buryAt). `seat`: a load into it (no knell). */
  private toGrave(r: Running, seat = false): void {
    if (r.phase === 'grave') return;
    r.phase = 'grave';
    const holy = this.story.flags.has('burial_holy');
    const G = holy ? this.funeral.graveHoly : this.funeral.graveWall;
    this.story.setFlag('e2_procession');
    const n = r.members.length;
    const want = r.members.map((m, k) => {
      if (m.role === 'lead') return { x: G.x, z: G.z - 1.6 };
      const ring = k <= 10 ? 2.4 : 3.5, a = Math.PI * 0.15 + ((k % 11) / Math.min(11, n)) * Math.PI * 1.7;
      return { x: G.x + Math.sin(a) * ring, z: G.z + Math.cos(a) * ring };
    });
    const at = this.spots(want);
    r.members.forEach((m, k) => {
      m.loc = this.pt(at[k]);
      m.fx = G.x; m.fz = G.z;
      m.task = 'At the scribe’s burial';
      if (m.sent && this.own(m)) m.act = this.sim.override(m.i, m.loc, m.state, m.task, r.t1);
    });
    if (!seat) this.audio.knell(9);
    this.log.push({ key: r.key, what: holy ? 'burial_holy' : 'burial_wall', clock: this.sim.clockHours });
  }

  private castVisit(r: Running): void {
    const k = this.cast.index('kesselhut');
    const d = this.sim.buildings.byParcel.get('p_001_player_workshop')?.doors[0];
    if (k < 0 || !d) return;
    const p = this.spots([{ x: d.ax + d.nx * 1.6 + d.nz * 1.2, z: d.az + d.nz * 1.6 - d.nx * 1.2 }])[0];
    const m = this.member(k, 'lead', this.pt(p), 'WAITING', 'Calling on the new scribe', { x: d.x, z: d.z }, 'idle');
    if (m) r.members.push(m);
  }

  private castFriary(r: Running): void {
    const k = this.cast.index('kesselhut'), w = this.cast.index('wincenty');
    const d = this.sim.buildings.resolve('dominican_monastery')?.doors[0];
    if (!d) return;
    const [pw, pk] = this.spots([{ x: d.ax + d.nx * 1.2, z: d.az + d.nz * 1.2 }, { x: d.ax + d.nx * 2.6, z: d.az + d.nz * 2.6 }]);
    const mk = k >= 0 ? this.member(k, 'lead', this.pt(pk), 'ASKING', 'Asking the friars for the scribe’s things', pw, 'talk') : null;
    const mw = w >= 0 ? this.member(w, 'cast', this.pt(pw), 'REFUSING', 'At the friary gate', pk, 'listen') : null;
    if (mk) r.members.push(mk);
    if (mw) r.members.push(mw);
  }

  private castTavern(r: Running): void {
    const b = this.cast.index('bartosz');
    const tavern = this.cast.citizen('dorota')?.workParcelId ?? 'p_276';
    const m = b >= 0 ? this.member(b, 'lead', tavern, 'DRINKING', 'Drinking at Dorota’s', { x: 0, z: 0 }, null) : null;
    if (m) r.members.push(m);
  }

  private castCouncil(r: Running): void {
    const H = COUNCIL.head, C = COUNCIL.centre;
    const w = this.cast.index('wojt'), k = this.cast.index('kesselhut');
    // (the council of 1392: men, patricians, masters and merchants)
    const others = this.crowd(0, 0, COUNCILLORS, (c) => c.gender === 'male' && c.wealthClass === 'patrician'
      && (c.guildRank === 'master' || c.guildRank === 'guildmaster' || c.guildRank === 'foreign_merchant'));
    const people = [k, ...others].filter((i) => i >= 0);
    const want = people.map((_i, n) => {
      const a = -Math.PI * 0.42 + (n / Math.max(1, people.length - 1)) * Math.PI * 0.84;
      return { x: C.x + Math.sin(a) * 2.8, z: C.z + Math.cos(a) * 2.8 };
    });
    const at = this.spots([H, ...want]);
    if (w >= 0) {
      const m = this.member(w, 'lead', this.pt(at[0]), 'PRESIDING', 'Presiding over the council', C, 'talk');
      if (m) r.members.push(m);
    }
    people.forEach((i, n) => {
      const m = this.member(i, i === k ? 'cast' : 'crowd', this.pt(at[n + 1]), 'COUNCIL', 'Sitting in council', H, 'listen');
      if (m) r.members.push(m);
    });
  }

  /** W1: the wójt by day before the town hall's arcade, at the council's head place, facing
   *  the square (the town hall has no interior: inside he could not be talked to). */
  private castWojt(r: Running): void {
    const w = this.cast.index('wojt');
    if (w < 0) return;
    const p = this.spots([COUNCIL.head])[0];
    const m = this.member(w, 'lead', this.pt(p), 'WORKING', 'Hearing petitions before the town hall', COUNCIL.centre, 'idle');
    if (m) r.members.push(m);
  }

  /** W2: Agnieszka in the yard of Mikołaj's lodgings (its yard door, where his table and chest are
   *  brought out: story/items.json lodgings_door); W3: Brother Wincenty before the friary gate. */
  private castByDay(r: Running, id: 'W2' | 'W3'): void {
    const who = id === 'W2' ? 'agnieszka' : 'wincenty';
    const i = this.cast.index(who);
    if (i < 0) return;
    let at = { x: 64.2, z: -24.6 }, face = { x: 62.4, z: -21 };
    if (id === 'W3') {
      const d = this.sim.buildings.resolve('dominican_monastery')?.doors[0];
      if (!d) return;
      at = { x: d.ax + d.nx * 1.4, z: d.az + d.nz * 1.4 };
      face = { x: d.ax + d.nx * 4, z: d.az + d.nz * 4 };
    } else if (this.yard) { at = this.yard.at; face = this.yard.face; }
    const p = this.spots([at])[0];
    const m = this.member(i, 'lead', this.pt(p), 'WORKING', id === 'W2' ? 'Keeping her master’s house' : 'At the friary gate', face, 'idle');
    if (m) r.members.push(m);
  }

  /** W4 / W5: Barbara / Dorota a step out of their workplace's door (the plan citizen's
   *  workParcelId), facing the street: at work, and where Jan can reach them. */
  private castAtWork(r: Running, who: 'barbara' | 'dorota'): void {
    const i = this.cast.index(who), c = this.cast.citizen(who);
    const d = c?.workParcelId ? this.sim.buildings.byParcel.get(c.workParcelId)?.doors[0] : undefined;
    if (i < 0 || !d) return;
    const p = this.spots([{ x: d.ax + d.nx * 1.4, z: d.az + d.nz * 1.4 }])[0];
    const m = this.member(i, 'lead', this.pt(p), 'WORKING', who === 'barbara' ? 'At her workshop door' : 'Serving at the brew-house door',
      { x: d.ax + d.nx * 4, z: d.az + d.nz * 4 }, 'idle');
    if (m) r.members.push(m);
  }

  /** The vigil by the bier: the priest at its head (by day), Agnieszka beside it (at vespers). */
  private castVigil(r: Running, who: 'priest' | 'agnieszka'): void {
    const i = this.cast.index(who), F = this.funeral, B = F.bier;
    if (i < 0) return;
    const p = this.spots([who === 'priest' ? F.priest : { x: B.x + 1.0, z: B.z + 1.3 }])[0];
    const m = this.member(i, 'lead', this.pt(p), 'PRAYING', who === 'priest' ? 'Keeping vigil by the dead scribe' : 'Praying by her master',
      B, 'idle');
    if (m) { m.nextGesture = 2 + Math.random() * 6; r.members.push(m); }
  }

  // ---------------------------------------------------------------- while it runs

  private tend(r: Running, dt: number): void {
    const clock = this.sim.clockHours;
    // (the walk estimated again from where it is now: someone who has gone off to work since
    // the call sets off earlier)
    for (const m of r.members) if (!m.sent && (clock >= m.leave || clock >= this.leaveBy(m, r))) this.send(m, r);
    // E2's passing bell after the prime peal (the town is called to the funeral); not rung late
    if (r.id === 'E2' && !r.prime && clock >= this.clockOf(r.day, 7)) {
      r.prime = true;
      if (clock < this.clockOf(r.day, 7.25)) {
        this.audio.knell(3, AFTER_PEAL);
        this.log.push({ key: r.key, what: 'prime', clock });
      }
    }
    if (r.phase === 'call' && clock >= r.t0) {
      r.phase = 'on';
      // the knell after the terce / nones peal, not under it; not on a load or a jump into it
      if (clock < r.t0 + 0.25) {
        if (r.id === 'E2') this.audio.knell(12, AFTER_PEAL);
        if (r.id === 'E7') this.audio.knell(5, AFTER_PEAL);
      }
      this.log.push({ key: r.key, what: 'begin', clock });
    }
    if (r.id === 'E2' && clock >= this.clockOf(r.day, E2_BURIAL)) {
      this.toGrave(r);
      if (!this.story.flags.has('e2_buried') && this.atGrave(r, clock)) {
        this.buryAt(this.story.flags.has('burial_holy'));
        this.log.push({ key: r.key, what: 'buried', clock });
      }
    }
    const talking = this.conversation.active ? this.conversation.partner : null;
    for (const m of r.members) {
      const c = m.c;
      if (c === talking || !this.own(m) || !this.sim.atOverride(m.i)) continue;
      if (r.phase === 'call' && r.id !== 'E3' && r.id !== 'E5') { c.activityAnim = 'idle'; } else if (m.anim) c.activityAnim = m.anim;
      if (!c.hidden && m.anim) c.faceYaw = Math.atan2(m.fx - (c.currentX ?? 0), m.fz - (c.currentZ ?? 0));
      if (c.gesture) {
        c.gesture.t += dt;
        if (c.gesture.t > (GESTURES[c.gesture.name]?.dur ?? 0)) c.gesture = undefined;
      } else if (r.phase !== 'call' && m.anim) {
        m.nextGesture -= dt;
        if (m.nextGesture <= 0) {
          m.nextGesture = 9 + Math.random() * 14;
          c.gesture = { name: this.gestureFor(r, m), t: 0 };
        }
      }
    }
    if (r.phase !== 'call') this.bubbles(r, dt);
    if (r.id === 'E3') this.visit(r, dt);
  }

  /** E2: most of the mourners at the grave (the priest among them), or long enough after the
   *  procession set off: he is buried now. */
  private atGrave(r: Running, clock: number): boolean {
    if (clock >= this.clockOf(r.day, E2_BURIAL + E2_GRAVE_LATE)) return true;
    let there = 0, n = 0, lead = false;
    for (const m of r.members) {
      if (!this.own(m)) continue;
      n++;
      if (this.sim.atOverride(m.i)) { there++; if (m.role === 'lead') lead = true; }
    }
    return lead && there >= n * E2_AT_GRAVE;
  }

  private gestureFor(r: Running, m: Member): string {
    if (r.id === 'W1' || r.id === 'W2' || r.id === 'W4' || r.id === 'W5') return 'nod';
    if (r.id === 'W3') return 'cross';
    if (r.id === 'V1' || r.id === 'V2') return 'cross';
    if (r.id === 'E2') return m.role === 'lead' ? 'cross' : Math.random() < 0.6 ? 'cross' : 'nod';
    if (r.id === 'E4') return m.role === 'lead' ? (Math.random() < 0.5 ? 'point' : 'shrug') : 'turn_away';
    return m.role === 'lead' ? 'point' : Math.random() < 0.6 ? 'nod' : 'shrug';
  }

  /** What Jan hears: lines over the speakers' heads while they are in view. */
  private bubbles(r: Running, dt: number): void {
    r.bubbleIn -= dt;
    if (r.bubbleIn > 0 || this.conversation.open) return;
    r.bubbleIn = 6 + Math.random() * 3;
    const say = (who: Member | undefined, id: string) => {
      if (!who || who.c.hidden || !this.own(who) || !this.sim.atOverride(who.i)) return;
      this.renderer.triggerSpeechBubble(who.c.id, L(id), who.c.currentX ?? 0, who.c.currentZ ?? 0);
      this.audio.voice(who.c.currentX ?? 0, who.c.currentZ ?? 0, who.c.gender === 'female');
    };
    const lead = r.members.find((m) => m.role === 'lead');
    const k = r.bubbleK++;
    if (r.id === 'E2') {
      if (r.phase === 'grave') say(lead, ['e2.priest.grave.01', 'e2.priest.grave.02'][k % 2]);
      else if (k % 4 === 3) say(r.members.find((m) => m.c === this.cast.citizen('kesselhut')), 'e2.kesselhut.01');
      else say(lead, ['e2.priest.01', 'e2.priest.02', 'e2.priest.03'][k % 3]);
    } else if (r.id === 'E4') {
      const w = r.members.find((m) => m.role === 'cast');
      const order: [Member | undefined, string][] = [[lead, 'e4.kesselhut.01'], [w, 'e4.wincenty.01'], [lead, 'e4.kesselhut.02'], [w, 'e4.wincenty.02']];
      const [who, id] = order[k % order.length];
      say(who, id);
    } else if (r.id === 'E7') {
      say(lead, ['e7.wojt.01', 'e7.wojt.02'][k % 2]);
    }
  }

  /** E3: Kesselhut at the lodging; when Jan comes by he walks up and talks (Ink kesselhut). */
  private visit(r: Running, dt: number): void {
    const m = r.members[0];
    if (!m) return;
    // (he is called from 15:30: once at the lodging the visit is on, before vespers too, so a
    // councillor waiting at the door has his reason when Jan comes home early)
    if (this.sim.clockHours < r.t0 && !this.e3Arrived.has(r.key)) {
      if (!this.sim.atOverride(m.i)) return;
      this.e3Arrived.add(r.key);
    }
    const k = m.i, c = m.c, jan = this.player.jan, conv = this.conversation;
    if (conv.active) {
      if (conv.partner === c) r.approached = true;
      return;
    }
    if (r.approaching) {
      // the conversation came and went (Esc): back to the door; he does not call again
      if (r.approached) { this.stopApproach(r); return; }
      const d = Math.hypot((c.currentX ?? 0) - (jan.currentX ?? 0), (c.currentZ ?? 0) - (jan.currentZ ?? 0));
      const idle = this.sim.controlState(jan.id)?.phase === 'IDLE';
      // (refused, e.g. Jan just turned busy: again in a moment, not every frame)
      r.openIn -= dt;
      if (this.sim.waiting(k) && d < 2.6 && idle && !this.busy?.() && r.openIn <= 0) {
        conv.openWith(c);
        if (!conv.active) r.openIn = 1.5;
        return;
      }
      // Jan walked on: he follows to where Jan stops (now and then)
      r.recall -= dt;
      if (r.recall <= 0 && this.sim.waiting(k) && d > 2.6 && idle) this.callTo(r);
      return;
    }
    if (r.approached || !this.sim.atOverride(k)) return;
    const inside = this.sim.insideOf(jan)?.b.parcelId === 'p_001_player_workshop';
    if (inside) {
      if (!r.knocked) { r.knocked = true; this.onToast?.('e3.knock.01'); }
      return;
    }
    const d = Math.hypot((c.currentX ?? 0) - (jan.currentX ?? 0), (c.currentZ ?? 0) - (jan.currentZ ?? 0));
    if (d < E3_CALL_R && !jan.hidden && this.sim.controlState(jan.id)?.phase === 'IDLE' && !this.busy?.()) this.callTo(r);
  }

  /** Kesselhut to a point beside Jan (a summon: the conversation's hold), as the warden does. */
  private callTo(r: Running): void {
    const m = r.members[0], jan = this.player.jan;
    const yaw = this.renderer.currentRotationAngle + Math.PI / 4;
    const rx = Math.cos(yaw), rz = -Math.sin(yaw);
    let x = (jan.currentX ?? 0) + rx * 1.3, z = (jan.currentZ ?? 0) + rz * 1.3;
    if (!this.sim.nav.isFree(x, z)) { x = (jan.currentX ?? 0) - rx * 1.3; z = (jan.currentZ ?? 0) - rz * 1.3; }
    this.sim.unsummon(m.i);
    this.sim.summon(m.i, x, z, this.sim.simClock + 0.05, 'Calling on the new scribe', 'TRAVELING');
    this.conversation.gameHolds.add(m.c.id);
    r.approaching = true;
    r.recall = 3;
  }

  private stopApproach(r: Running): void {
    const m = r.members[0];
    r.approaching = false;
    if (!m) return;
    if (!(this.conversation.active && this.conversation.partner === m.c)) this.sim.unsummon(m.i);
    this.conversation.gameHolds.delete(m.c.id);
  }

  // ---------------------------------------------------------------- saving, checks

  state(): EventsState { return { done: [...this.done], flagAt: { ...this.flagAt } }; }

  /** Back to a saved state at the saved clock: what was under way starts again, its people
   *  seated at their places (call before the clock seats everyone, so they are seated there;
   *  then refreshLeave, once they are). */
  restore(s: EventsState | undefined, clock: number): void {
    for (const r of [...this.running.values()]) {
      this.running.delete(r.key);
      for (const m of r.members) this.release(m);
      if (r.approaching) this.stopApproach(r);
    }
    for (const o of this.sim.overrideList()) this.sim.clearOverride(o.i);
    this.done = new Set(s?.done ?? []);
    this.flagAt = { ...(s?.flagAt ?? {}) };
    // a save from before the events: the flags that are set count from the save's clock
    for (const f of this.story.flags) if (this.flagAt[f] === undefined) this.flagAt[f] = clock;
    this.inkVars.clear();
    this.syncAt(clock);
  }

  /** The events at a clock not reached by running (a debug jump, a load): seated. (Debug:
   *  `sim.setTime(h)` moves the hour, not the unwrapped clock the events run on; jump with the
   *  `story=...&day=..&hour=..` hash instead, which starts the clock there.) */
  syncAt(clock: number): void {
    this.sync(clock, true);
  }

  /** Checks: what runs, who takes part and whether they are there. */
  debugState() {
    const now = this.sim.clockHours;
    return {
      clock: +now.toFixed(3), day: this.story.dayAt(now), hour: +this.sim.simTimeHours.toFixed(3),
      done: [...this.done], flagAt: { ...this.flagAt },
      running: [...this.running.values()].map((r) => ({
        key: r.key, id: r.id, phase: r.phase, t0: +r.t0.toFixed(3), t1: +r.t1.toFixed(3), seen: r.seen,
        approaching: r.approaching, approached: r.approached,
        members: r.members.map((m) => ({ id: m.c.id, name: m.c.name, role: m.role, loc: m.loc, sent: m.sent,
          there: this.sim.atOverride(m.i), leave: +m.leave.toFixed(3), x: +(m.c.currentX ?? 0).toFixed(1), z: +(m.c.currentZ ?? 0).toFixed(1),
          phase: this.sim.phaseOf(m.i), anim: m.c.activityAnim ?? null })),
      })),
      overrides: this.sim.overrideList().length,
      /** Overrides no running event owns (left behind: should be 0). */
      leaked: this.sim.overrideList().filter((o) => ![...this.running.values()].some((r) => r.members.some((m) => m.i === o.i && this.own(m)))).length,
      log: this.log.slice(-40),
    };
  }
}
