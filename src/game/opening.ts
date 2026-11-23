import type { Citizen } from '../types';
import type { SimulationEngine } from '../engine/simulation';
import type { ThreeIsometricRenderer } from '../engine/three-renderer';
import type { Wagon } from '../engine/wagon';
import { SPAWN_QUADRANT, type Player } from './player';
import type { Conversation } from './conversation';
import type { Lines } from './lines';
import type { GameStory } from './story';

/**
 * E1, the opening (docs/story/case_drowned_scribe.md section 6; docs/rpg_plan.md "Arrival and
 * riding"). A new game starts at 10:00 on day 1, the moment the travelling wagon (wagon.ts)
 * halts outside the Kraków Gate: departing 8:30, it reaches its stand there exactly 90 sim
 * minutes later (track tArrive) and waits until 10:40. Rather than carrying Jan as a passenger
 * and climbing him down (the wagon's riders are its own), the game fades in with Jan standing
 * by the wagon's step, as the other travellers get down: the clock is set to 10:00 (`setTime`
 * puts the wagon at its stand from the clock; controlled Jan keeps the place given to him).
 * The first view is centred between Jan and the wagon (`firstView`), close in, his first
 * thought under his feet so it hides neither him nor the wagon.
 *
 * Then the day warden of the gate (the day-shift guard posted at gate_krakow, cast as
 * `watch_day`, named from speakers.json) walks over and questions him: the dialogue tutorial
 * (story/watch_day.ink). If Jan walks off first, the warden follows him to where he stops;
 * clicking the warden and Talk starts the same conversation. If the player ends it before
 * the end (Esc), the warden calls after Jan once and goes back to his post; talking to him
 * there takes up the questioning again (e1_done is set only at its real end), so the tutorial
 * and the letter scene are never lost.
 */
export const OPENING_HOUR = 10;
/** First view's zoom (world units visible vertically): a wide screen, and a phone held upright. */
export const OPENING_ZOOM = 20;
export const OPENING_PHONE_ZOOM = 30;
/** Jan stands this far from the wagon's step, toward the gate (m). */
const BY_STEP = 1.6;
const FADE_S = 1.4;
/** Seconds after the fade before the warden sets off. */
const HAIL_AT = 2.2;
/** Seconds between the warden's call after Jan and the controls hint. */
const HINT_AFTER_CALL = 5;

export type OpeningPhase = 'fade' | 'wait' | 'hail' | 'talking' | 'resume' | 'done';

export class Opening {
  phase: OpeningPhase = 'fade';
  warden: Citizen | null = null;
  private t = 0;
  private resummon = 0;
  private hintIn = -1;
  private calledOut = false;
  private wardenIdx = -1;
  private fadeEl: HTMLDivElement | null = null;
  private wagonAt = { x: 0, z: 0 };
  /** A toast (line id): Jan's first thought (under his feet), the warden calling after him
   *  (over the warden), the controls hint. */
  onToast: ((lineId: string, opts?: { who?: Citizen; below?: boolean }) => void) | null = null;
  /** The player is busy (the satchel open): the warden waits before he starts. */
  busy: (() => boolean) | null = null;

  private sim: SimulationEngine;
  private renderer: ThreeIsometricRenderer;
  private player: Player;
  private conversation: Conversation;
  private story: GameStory;
  private lines: Lines;

  constructor(d: { sim: SimulationEngine; renderer: ThreeIsometricRenderer; player: Player;
    conversation: Conversation; story: GameStory; lines: Lines }) {
    this.sim = d.sim; this.renderer = d.renderer; this.player = d.player;
    this.conversation = d.conversation; this.story = d.story; this.lines = d.lines;
  }

  /** The day warden of the Kraków Gate: cast and named (before the first frame). */
  castWarden(): Citizen | null {
    const sim = this.sim, minds = sim.life.minds;
    // (never one of the story's cast, M5: they are someone else already)
    const free = (c: Citizen) => !this.story.cast.has(c.id);
    let k = sim.citizens.findIndex((c, i) => free(c) && minds[i]?.role === 'guard_day' && minds[i]?.gate === 'gate_krakow');
    if (k < 0) {
      // any day guard, the nearest the gate
      let best = Infinity;
      sim.citizens.forEach((c, i) => {
        if (minds[i]?.role !== 'guard_day' || !free(c)) return;
        const d = Math.hypot((c.currentX ?? 0) + 160, (c.currentZ ?? 0) + 80);
        if (d < best) { best = d; k = i; }
      });
    }
    if (k < 0) return null;
    const w = sim.citizens[k];
    const name = this.lines.speaker('watch_day')?.name;
    if (name) w.name = name;
    this.story.cast.set(w.id, 'watch_day');
    sim.reserved.add(k);
    this.warden = w;
    this.wardenIdx = k;
    return w;
  }

  /** New game: Jan by the halted wagon at 10:00, the screen black (fades in). Returns the camera quadrant. */
  start(wagon: Wagon, app: HTMLElement): number {
    const jan = this.player.jan;
    this.sim.setTime(OPENING_HOUR);
    wagon.update(OPENING_HOUR); // at its stand now (its position is a function of the clock)
    const st = wagon.stats();
    const step = st.step ?? [-185.25, -77.25];
    this.wagonAt = { x: st.x, z: st.z };
    // The view of M1's start (SPAWN_QUADRANT: along the barbican, no house between the camera
    // and the road). Jan stands out from the wagon's side facing that camera, as far out as
    // the step, so the wagon is behind him, not between.
    const q = SPAWN_QUADRANT;
    const yaw = (q * Math.PI) / 2 + Math.PI / 4;
    let ax = step[0] - st.x, az = step[1] - st.z;
    const off = Math.hypot(ax, az) || 1;
    ax /= off; az /= off;
    if (ax * Math.sin(yaw) + az * Math.cos(yaw) < 0) { ax = -ax; az = -az; }
    const x = st.x + ax * (off + BY_STEP), z = st.z + az * (off + BY_STEP);
    const cell = this.sim.nav.nearestFree(x, z, 4);
    jan.currentX = cell >= 0 ? this.sim.nav.cx(cell) : x;
    jan.currentZ = cell >= 0 ? this.sim.nav.cz(cell) : z;
    this.sim.setTime(OPENING_HOUR); // seats Jan where he now stands
    const fade = document.createElement('div');
    fade.className = 'game-fade';
    app.appendChild(fade);
    this.fadeEl = fade;
    requestAnimationFrame(() => requestAnimationFrame(() => { fade.style.opacity = '0'; }));
    this.phase = 'fade';
    this.t = 0;
    return q;
  }

  /** The first view: between Jan and the wagon, close (the camera is free until he moves). */
  firstView(): { x: number; z: number; zoom: number } {
    const jan = this.player.jan;
    const upright = window.innerWidth < window.innerHeight;
    return {
      x: ((jan.currentX ?? 0) + this.wagonAt.x) / 2,
      z: ((jan.currentZ ?? 0) + this.wagonAt.z) / 2,
      zoom: upright ? OPENING_PHONE_ZOOM : OPENING_ZOOM,
    };
  }

  /** Per frame, after the simulation step. */
  update(dt: number): void {
    if (this.phase === 'done') return;
    this.t += dt;
    const conv = this.conversation, w = this.warden;
    if (this.phase === 'fade' && this.t > FADE_S * 0.6) {
      this.fadeEl?.remove();
      this.fadeEl = null;
      this.phase = 'wait';
      this.onToast?.('jan.e1.arrive.01', { below: true });
    }
    if (!w) { if (this.phase !== 'fade') this.phase = 'done'; return; }
    if (this.hintIn > 0) {
      this.hintIn -= dt;
      if (this.hintIn <= 0) this.onToast?.('hint.talk');
    }
    // the player talked to him first (card), or the questioning is under way
    if (conv.active && conv.partner === w) { this.phase = 'talking'; return; }
    if (this.story.flags.has('e1_done')) { this.finish(); return; }
    if (this.phase === 'talking') {
      // Ended before the end (Esc): he calls after Jan once and goes back to his post; Talk
      // to him there takes it up again (story/watch_day.ink, e1_done unset).
      this.letGo();
      this.phase = 'resume';
      if (!this.calledOut) {
        this.calledOut = true;
        this.onToast?.('watch.day.e1.callout.01', { who: w });
        this.hintIn = HINT_AFTER_CALL;
      }
      return;
    }
    if (conv.active || this.phase === 'resume') return;
    if (this.phase === 'wait' && this.t > FADE_S + HAIL_AT) {
      this.phase = 'hail';
      this.callWarden();
    }
    if (this.phase === 'hail') {
      const jan = this.player.jan;
      const d = Math.hypot((w.currentX ?? 0) - (jan.currentX ?? 0), (w.currentZ ?? 0) - (jan.currentZ ?? 0));
      const janIdle = this.sim.controlState(jan.id)?.phase === 'IDLE';
      // not over the open satchel: he waits until the player has closed it
      if (this.sim.waiting(this.wardenIdx) && d < 2.6 && janIdle && !this.busy?.()) {
        conv.openWith(w);
        this.phase = 'talking';
        return;
      }
      // Jan walked off: follow him once he stops
      this.resummon -= dt;
      if (this.resummon <= 0 && janIdle && d > 2.6 && this.sim.waiting(this.wardenIdx)) this.callWarden();
    }
  }

  /** Warden to a spot beside Jan, across the screen from him (the pair side by side in view). */
  private callWarden(): void {
    const i = this.wardenIdx, jan = this.player.jan;
    const yaw = this.renderer.currentRotationAngle + Math.PI / 4;
    const rx = Math.cos(yaw), rz = -Math.sin(yaw);
    let x = (jan.currentX ?? 0) + rx * 1.3, z = (jan.currentZ ?? 0) + rz * 1.3;
    if (!this.sim.nav.isFree(x, z)) { x = (jan.currentX ?? 0) - rx * 1.3; z = (jan.currentZ ?? 0) - rz * 1.3; }
    this.sim.unsummon(i);
    this.sim.summon(i, x, z, this.sim.simClock + 0.05, 'Questioning a traveller at the gate', 'PATROLLING');
    if (this.warden) this.conversation.gameHolds.add(this.warden.id);
    this.resummon = 3;
  }

  /** The warden back to his post (his day goes on). */
  private letGo(): void {
    if (this.wardenIdx >= 0 && !this.conversation.active) this.sim.unsummon(this.wardenIdx);
    if (this.warden) this.conversation.gameHolds.delete(this.warden.id);
  }

  /** From a save: done, or the questioning still to finish (the warden at his post; talking to
   *  him takes it up, as after Esc; he does not call after Jan again). */
  restore(phase: 'done' | 'resume'): void {
    this.fadeEl?.remove();
    this.fadeEl = null;
    this.hintIn = -1;
    if (this.warden) this.conversation.gameHolds.delete(this.warden.id);
    if (phase === 'done' || !this.warden || this.story.flags.has('e1_done')) { this.phase = 'done'; return; }
    this.phase = 'resume';
    this.calledOut = true;
  }

  private finish(): void {
    if (this.conversation.active) return;
    this.letGo();
    this.phase = 'done';
    this.hintIn = -1;
    this.onToast?.('hint.talk');
  }
}
