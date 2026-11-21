import type { Citizen } from '../types';
import type { SimulationEngine } from '../engine/simulation';
import type { ThreeIsometricRenderer } from '../engine/three-renderer';
import type { Soundscape } from '../engine/audio';
import { GESTURES } from '../engine/gestures';
import type { Player } from './player';
import type { Conversation } from './conversation';
import type { GameStory } from './story';
import type { Cast } from './cast';
import { L } from './lines';

/**
 * The story's timed and flag-triggered events (RPG M5; docs/story/case_drowned_scribe.md
 * section 6), run on the sim clock on top of the citizens' days (life.ts): the story takes its
 * people out of their routine with `sim.override` (a place, a state, until when) and lets them
 * go afterwards (`sim.clearOverride`: back to their day).
 *
 * - E2, the funeral (day 2, terce): the priest, the cast and a dozen mourners gather at the bier
 *   before the Fara's south porch (9:00, the knell), the priest says the office; at 9:45 the
 *   body is carried to the grave (in the churchyard if Jan has shown the priest how Mikołaj died,
 *   flag `burial_holy`; otherwise outside it, by the wall) and buried (flags `e2_buried` and
 *   `buried_holy` | `buried_wall`: the bier goes, the grave shows); all go home at 10:30.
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
 * - E7, the council (day 3 at nones, then daily): the wójt, Kesselhut and six councillors sit
 *   before the town hall's arcade until 16:30 (`council_now`; the accusation is M6).
 *
 * Each event has a window in day hours: participants set off early enough to be there at its
 * start (their walk estimated by `sim.travelHours`), stand at their places facing what matters
 * (the bier, the grave, the wójt), play listen / talk loops and one-off gestures, and are let
 * go at its end. An event becomes *done* by its own rule (fixed ones at their end, E3 when Ink
 * sets `e3_done`, the repeating ones per day). A fixed event the clock jumped over (a night's
 * sleep, a debug hour) is done without anyone walking (E2's flags set).
 *
 * Saved: the done events and when the trigger flags were set (`state()` / `restore()`); what is
 * under way is derived again from the clock, and its people are seated at their places.
 */

/** The case's events, and the vigil by the body before the funeral: V1 the priest by day (so he
 *  can be talked to: the Fara has no interior and he would be out of reach in it), V2 Agnieszka
 *  praying by the body at vespers (case section 4). */
export type EventId = 'E2' | 'E3' | 'E4' | 'E5' | 'E7' | 'V1' | 'V2';
export const EVENT_IDS: EventId[] = ['E2', 'E3', 'E4', 'E5', 'E7', 'V1', 'V2'];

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
}

interface Def {
  id: EventId;
  /** Day hours: earliest call, start, end. */
  call: number; start: number; end: number;
  /** Once (done at its end, or by its flag) or every day it applies. */
  repeat: boolean;
  applies(day: number, t0: number, t1: number): boolean;
}

/** The funeral's places (world x, z): the bier before the Fara's south porch, the two graves. */
export const FUNERAL = {
  bier: { x: 133.3, z: 33.9 },
  priest: { x: 133.3, z: 32.3 },
  graveHoly: { x: 121.5, z: 33.0 },
  graveWall: { x: 112.5, z: 26.5 },
};
/** The council before the town hall's arcade: the wójt's place and where the ring faces. */
export const COUNCIL = { head: { x: -1.6, z: 6.0 }, centre: { x: -1.6, z: 8.6 } };

const E2_BURIAL = 9.75;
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

  constructor(d: { sim: SimulationEngine; renderer: ThreeIsometricRenderer; audio: Soundscape; player: Player;
    conversation: Conversation; story: GameStory; cast: Cast }) {
    this.sim = d.sim; this.renderer = d.renderer; this.audio = d.audio; this.player = d.player;
    this.conversation = d.conversation; this.story = d.story; this.cast = d.cast;
    const flagBy = (f: string, t: number) => this.flagAt[f] !== undefined && this.flagAt[f] < t;
    this.defs = [
      { id: 'E2', call: 6.8, start: 9, end: 10.5, repeat: false, applies: (day) => day === 2 },
      { id: 'E3', call: 15.5, start: 18, end: 20.5, repeat: false,
        applies: (_day, t0) => flagBy('asked_leaves', t0) && !this.story.flags.has('e3_done') },
      // (he lives inside the walls and Jan's lodging is outside them: told in E3, he goes the
      // next evening; a walk across the town takes the sim an hour or two)
      { id: 'E4', call: 16, start: 18, end: 19.5, repeat: false,
        applies: (_day, t0) => !this.running.has('E3') && (flagBy('kesselhut_knows_friars', t0)
          || (this.clueAt('C12') !== null && this.clueAt('C12')! + 24 <= t0)) },
      // he leaves the mill at 17:00 whatever his walk: the mill is empty from then
      { id: 'E5', call: 17, start: 17, end: 21, repeat: true, applies: (_day, t0) => flagBy('bartosz_pressed', t0) },
      { id: 'E7', call: 14.0, start: 15, end: 16.5, repeat: true, applies: (day) => day >= 3 },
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
    this.setInk('funeral_now', this.running.has('E2'));
    this.setInk('e3_now', this.running.has('E3'));
    const e7 = [...this.running.values()].some((r) => r.id === 'E7' && this.sim.clockHours >= r.t0);
    this.setInk('council_now', e7);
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
      approaching: false, approached: false, knocked: false, recall: 0, seen: false };
    this.running.set(key, r);
    if (def.id === 'E2') this.castFuneral(r);
    else if (def.id === 'E3') this.castVisit(r);
    else if (def.id === 'E4') this.castFriary(r);
    else if (def.id === 'E5') this.castTavern(r);
    else if (def.id === 'E7') this.castCouncil(r);
    else this.castVigil(r, def.id === 'V1' ? 'priest' : 'agnieszka');
    for (const m of r.members) m.leave = Math.max(this.clockOf(day, def.call), t0 - this.sim.travelHours(m.i, m.loc) - 0.15);
    this.log.push({ key, what: 'start', clock });
    this.onChange?.(key, true);
    return r;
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

  private release(m: Member): void {
    const c = m.c;
    c.gesture = undefined;
    if (c.activityAnim === 'talk' || c.activityAnim === 'listen') c.activityAnim = undefined;
    c.faceYaw = undefined;
    this.sim.clearOverride(m.i);
  }

  /** The funeral's end, or a funeral that took place without Jan: the body is buried. */
  private bury(): void {
    if (this.story.flags.has('e2_buried')) return;
    this.buryAt(this.story.flags.has('burial_holy'));
  }

  /** Buried in the churchyard (holy) or by the wall: the bier goes, the grave shows. */
  private buryAt(holy: boolean): void {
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
    if (r.id === 'E2' && clock >= this.clockOf(r.day, E2_BURIAL)) this.toGrave(r);
    for (const m of r.members) { this.send(m, r); this.sim.seatOverride(m.i); }
  }

  private send(m: Member, r: Running): void {
    m.sent = true;
    this.sim.override(m.i, m.loc, m.state, m.task, r.t1);
  }

  // ---------------------------------------------------------------- who goes where

  private member(i: number, role: Member['role'], loc: string, state: string, task: string,
    face: { x: number; z: number }, anim: Member['anim']): Member | null {
    const c = this.sim.citizens[i];
    if (!c || c.controlled || i < 0) return null;
    return { i, c, role, loc, state, task, fx: face.x, fz: face.z, leave: 0, sent: false, anim, nextGesture: 4 + Math.random() * 8 };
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
      if (c.controlled || this.story.cast.has(c.id) || sim.isCarried(i) || sim.overrideOf(i)) return;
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
    const B = FUNERAL.bier;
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
    const at = this.spots([FUNERAL.priest, ...want]);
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

  /** The burial: everyone round the grave (holy ground or by the wall), the bier gone. */
  private toGrave(r: Running): void {
    if (r.phase === 'grave') return;
    r.phase = 'grave';
    const holy = this.story.flags.has('burial_holy');
    const G = holy ? FUNERAL.graveHoly : FUNERAL.graveWall;
    if (!this.story.flags.has('e2_buried')) this.buryAt(holy);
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
      if (m.sent) this.sim.override(m.i, m.loc, m.state, m.task, r.t1);
    });
    this.audio.knell(9);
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
    const others = this.crowd(0, 0, COUNCILLORS, (c) => c.wealthClass === 'patrician'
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

  /** The vigil by the bier: the priest at its head (by day), Agnieszka beside it (at vespers). */
  private castVigil(r: Running, who: 'priest' | 'agnieszka'): void {
    const i = this.cast.index(who), B = FUNERAL.bier;
    if (i < 0) return;
    const p = this.spots([who === 'priest' ? FUNERAL.priest : { x: B.x + 1.0, z: B.z + 1.3 }])[0];
    const m = this.member(i, 'lead', this.pt(p), 'PRAYING', who === 'priest' ? 'Keeping vigil by the dead scribe' : 'Praying by her master',
      B, 'idle');
    if (m) { m.nextGesture = 2 + Math.random() * 6; r.members.push(m); }
  }

  // ---------------------------------------------------------------- while it runs

  private tend(r: Running, dt: number): void {
    const clock = this.sim.clockHours;
    for (const m of r.members) if (!m.sent && clock >= m.leave) this.send(m, r);
    if (r.phase === 'call' && clock >= r.t0) {
      r.phase = 'on';
      if (r.id === 'E2') this.audio.knell(12);
      if (r.id === 'E7') this.audio.knell(5);
      this.log.push({ key: r.key, what: 'begin', clock });
    }
    if (r.id === 'E2' && clock >= this.clockOf(r.day, E2_BURIAL)) this.toGrave(r);
    const jan = this.player.jan;
    const jx = jan.currentX ?? 0, jz = jan.currentZ ?? 0;
    const talking = this.conversation.active ? this.conversation.partner : null;
    let near = false;
    for (const m of r.members) {
      const c = m.c;
      if (c === talking || !this.sim.atOverride(m.i)) continue;
      if (Math.hypot((c.currentX ?? 0) - jx, (c.currentZ ?? 0) - jz) < SEE_R) near = true;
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
    if (near && !r.seen && r.phase !== 'call') {
      r.seen = true;
      const thought = r.id === 'E2' ? 'jan.e2.watch.01' : r.id === 'E4' ? 'jan.e4.seen.01' : r.id === 'E7' ? 'jan.e7.watch.01' : null;
      if (r.id === 'E4') this.story.setFlag('e4_seen');
      if (thought && !this.conversation.active) this.onToast?.(thought);
    }
    if (r.id === 'E3') this.visit(r, dt);
  }

  private gestureFor(r: Running, m: Member): string {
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
      if (!who || who.c.hidden || !this.sim.atOverride(who.i)) return;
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
    if (!m || this.sim.clockHours < r.t0) return;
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
      if (this.sim.waiting(k) && d < 2.6 && idle && !this.busy?.()) { conv.openWith(c); return; }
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
   *  seated at their places (call before the clock seats everyone, so they are seated there). */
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

  /** The events at a clock not reached by running (a debug jump, a load): seated. */
  syncAt(clock: number): void {
    this.sync(clock, true);
    // E2's bier and grave follow its phase: hotspots read the flags (refreshed by onFlag)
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
      log: this.log.slice(-40),
    };
  }
}
