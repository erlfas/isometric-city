import type { SimulationEngine } from '../engine/simulation';
import type { ThreeIsometricRenderer } from '../engine/three-renderer';
import type { Horses } from '../engine/horses';
import { JAN_HOME, type Player } from './player';
import { COMPLINE, MATINS, type Gates } from './gates';
import type { Riding } from './riding';
import type { GameStory } from './story';
import { L } from './lines';

/**
 * Sleep (docs/rpg_plan.md section 1 "Jan", M4): in his lodging, from vespers to matins, a button offers his bed; Jan
 * walks to it and lies down (sim.restInBed), the screen fades to black, the clock runs on to the
 * next matins (sim.skipTo: the day advances, everyone is seated for the hour), the game saves,
 * and it fades in on Jan in his bed at matins with his waking thought.
 *
 * After the jump, things stay consistent: the gates follow the clock (open at matins), a wicket
 * pass has run out, the wagon and the stable are placed from the clock (wagon.ts, horses.ts: a
 * clock jump re-places every horse and drops the crew's jobs), and Siwek, if Jan had him out,
 * was fetched home in the night (riding.restore with `fetched`, "dark": the stablemaster has
 * words about it; saddled at the yard and never taken, he is simply put away). The item in hand
 * goes back into the satchel.
 *
 * Finding it: at vespers, once a day, Jan thinks of his bed and where his lodging is (if he is
 * not there). The walk to bed is called off by a click elsewhere, WASD, a book or a talk; the
 * button's refusal says why (not here, not yet, not now).
 */
/** Fade out / in (s). */
const FADE_OUT = 1.0, FADE_IN = 1.6;
/** His bed is offered from vespers until matins (sleeping at prime would skip a whole day). */
export const SLEEP_FROM = 18;
/** Give up getting into bed after this long (s). */
const TO_BED_S = 25;

export type SleepPhase = 'idle' | 'tobed' | 'fadeout' | 'fadein';

export class Sleep {
  phase: SleepPhase = 'idle';
  readonly button: HTMLButtonElement;
  private fade: HTMLDivElement;
  private t = 0;
  private holding = false;
  /** Nights slept (checks). */
  nights = 0;
  /** Hours skipped by the last sleep (checks). */
  lastSkip = 0;
  /** Can he go to bed now (nothing open, no conversation)? */
  free: () => boolean = () => true;
  /** Before the jump: the item in hand back, a pick-up called off. */
  beforeSkip: (() => void) | null = null;
  /** After the jump, before the fade in (the save). */
  afterSkip: (() => void) | null = null;
  onToast: ((id: string) => void) | null = null;
  /** Nothing else is being said or shown now (the vespers thought waits for it). */
  canRemark: () => boolean = () => true;
  /** The day of the last vespers thought (kept with the save: not twice an evening). */
  remindedDay = 0;
  /** The button is showing (its style is written only when this changes). */
  private shown = false;
  /** body.in-sleep is set. */
  private marked = false;

  private sim: SimulationEngine;
  private renderer: ThreeIsometricRenderer;
  private player: Player;
  private gates: Gates;
  private riding: Riding;
  private horses: Horses;
  private story: GameStory;

  constructor(d: { sim: SimulationEngine; renderer: ThreeIsometricRenderer; player: Player; gates: Gates;
    riding: Riding; horses: Horses; story: GameStory }, parent: HTMLElement) {
    this.sim = d.sim; this.renderer = d.renderer; this.player = d.player; this.gates = d.gates;
    this.riding = d.riding; this.horses = d.horses; this.story = d.story;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'sleep-btn';
    b.textContent = L('ui.sleep.bed');
    b.style.display = 'none';
    b.addEventListener('click', (e) => { e.stopPropagation(); this.request(); });
    for (const ev of ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'dblclick']) b.addEventListener(ev, (e) => e.stopPropagation());
    parent.appendChild(b);
    this.button = b;
    const f = document.createElement('div');
    f.className = 'game-fade sleep-fade';
    f.style.opacity = '0';
    f.style.display = 'none';
    parent.appendChild(f);
    this.fade = f;
  }

  /** Jan is in his own lodging. */
  get atHome(): boolean { return this.sim.insideParcel(this.player.jan.id) === JAN_HOME; }

  /** Once a day at vespers, out of his lodging: Jan's thought about his bed and where it is
   *  (when nothing else is being said: `canRemark`). */
  private vespers(bedtime: boolean): void {
    const h = this.sim.simTimeHours;
    if (!bedtime || h < SLEEP_FROM || h >= COMPLINE) return;
    const day = this.story.dayAt(this.sim.clockHours);
    if (day === this.remindedDay || !this.canRemark()) return;
    this.remindedDay = day;
    if (!this.atHome) this.onToast?.('jan.sleep.vespers');
  }

  get busy(): boolean { return this.phase !== 'idle'; }

  /** The hour for bed: vespers to matins. */
  get bedtime(): boolean { const h = this.sim.simTimeHours; return h >= SLEEP_FROM || h < MATINS; }

  /** The button (or the debug hook): to bed, then the night. Refused with the reason. */
  request(): boolean {
    if (this.phase !== 'idle') return false;
    if (!this.atHome) { this.onToast?.('ui.sleep.nothere'); return false; }
    if (!this.bedtime) { this.onToast?.('ui.sleep.notyet'); return false; }
    if (!this.free() || !this.player.restInBed()) { this.onToast?.('ui.sleep.busy'); return false; }
    this.phase = 'tobed';
    this.t = 0;
    return true;
  }

  /** Called off on the way to bed (a click elsewhere, WASD, a book opened). */
  cancel(): void { if (this.phase === 'tobed') this.phase = 'idle'; }

  private inBed(): boolean {
    const s = this.sim.controlState(this.player.jan.id);
    return !!s && s.inside === JAN_HOME && s.state === 'SLEEPING' && s.slot === 'sleep' && s.pose === 'lie';
  }

  update(dt: number): void {
    // the books and the satchel's button are put away while he goes to bed and sleeps
    if (this.busy !== this.marked) { this.marked = this.busy; document.body.classList.toggle('in-sleep', this.marked); }
    const bedtime = this.bedtime;
    this.vespers(bedtime);
    // (atHome reads the sim's control state: only asked when the hour is right)
    const show = this.phase === 'idle' && bedtime && this.free() && this.atHome;
    if (show !== this.shown) { this.shown = show; this.button.style.display = show ? '' : 'none'; }
    if (this.phase === 'idle') return;
    this.t += dt;
    if (this.phase === 'tobed') {
      const s = this.sim.controlState(this.player.jan.id);
      // sent elsewhere (a click, WASD), a book or a conversation opened, or he cannot get
      // there: no sleep
      if (!this.free() || !s || s.inside !== JAN_HOME || s.manual || s.state !== 'SLEEPING' || this.t > TO_BED_S) { this.phase = 'idle'; return; }
      if (this.inBed() && this.t > 0.4) {
        this.phase = 'fadeout';
        this.t = 0;
        if (!this.holding) { this.sim.holdClock(); this.holding = true; }
        this.fade.style.display = '';
        this.fade.style.transition = `opacity ${FADE_OUT}s ease`;
        requestAnimationFrame(() => { this.fade.style.opacity = '1'; });
      }
      return;
    }
    if (this.phase === 'fadeout' && this.t >= FADE_OUT + 0.15) {
      this.night();
      this.phase = 'fadein';
      this.t = 0;
      this.fade.style.transition = `opacity ${FADE_IN}s ease`;
      this.fade.style.opacity = '0';
      this.onToast?.('jan.sleep.wake.01');
      return;
    }
    if (this.phase === 'fadein' && this.t >= FADE_IN) {
      this.fade.style.display = 'none';
      this.phase = 'idle';
      if (this.holding) { this.sim.releaseClock(); this.holding = false; }
    }
  }

  /** The night passes (at black). */
  night(): void {
    this.beforeSkip?.();
    const id = this.player.jan.id;
    this.lastSkip = this.sim.skipTo(MATINS);
    this.nights++;
    this.gates.update();
    this.gates.restorePasses([]);
    // Siwek out (or still being brought in): by morning a groom has him home
    // (saddled at the yard and never taken: simply put away, no words about it)
    const r = this.riding.state();
    if (r.lent || this.riding.status !== 'stable') {
      const fetched = r.lent && !this.riding.neverTaken;
      this.riding.restore({ ...r, lent: false, mounted: false, ready: false, ...(fetched ? { fetched: true, fetchedWhy: 'dark' as const } : {}) });
    }
    this.horses.resync();
    // he wakes in his bed (the seat setTime gave him at matins is not his bed)
    this.sim.restInBed(id, true);
    this.story.setClock(this.story.dayAt(this.sim.clockHours), this.sim.simTimeHours);
    this.renderer.recentre();
    this.afterSkip?.();
  }

  /** Checks: put him in bed and sleep at once (no walk, no fade). */
  debugNight(): boolean {
    if (!this.atHome) return false;
    this.night();
    return true;
  }
}
