import type { CityPlan, Citizen } from '../types';
import type { SimulationEngine, Vehicle } from '../engine/simulation';
import type { ThreeIsometricRenderer } from '../engine/three-renderer';
import type { Building, Door } from '../engine/building-anchors';
import type { Horse, Horses } from '../engine/horses';
import type { StableCrew } from '../engine/stable-crew';
import type { Player, Rider } from './player';
import { Gates } from './gates';
import { RideMap, GATE_R, type GateLine } from './ride-map';

/**
 * Riding (stable plan M6): Jan borrows the council's grey palfrey, Siwek, from the stable and
 * rides him outside the walls only.
 *
 * Getting him: the stablemaster's conversation (story/stablemaster.ink, Ink `horse("lend")`)
 * lends him free; a groom fetches him, ties him at the yard's post and saddles him (the
 * crew's request, stable-crew.ts), and he is ready. `horse("return")` hands him back (a groom
 * leads him home from wherever he stands). Debug: hash `ride=1` (Jan beside him saddled at the
 * yard post), `ride=mounted`.
 *
 * Mounting: a click / tap on the horse walks Jan to its near (left) side (the off side if that
 * is walled), then MOUNT_S s: hands to the pommel, foot in the stirrup (gesture `mount`), up
 * and over into the ride pose. In the saddle Jan is CARRIED (simulation.ts): each frame he is
 * put on the saddle (hips at it, as the wagon's postilion), his body tipping with the horse's
 * pitch (Citizen.ridePitch). Getting down (M, the HUD's button, a tap on Jan, clicking a door,
 * the card's Talk) is the same move backwards, ending on the near side.
 *
 * In the saddle: a click plans a horse route (ride-map.ts: rideable = clearance >= THRESHOLD,
 * outside the walls, off the footbridge and the quarry benches) at the gait chosen; a
 * double-click / double-tap one gait faster. WASD steers (camera-relative) at the gait chosen;
 * Shift / the HUD's + raise it (walk -> trot -> canter), Ctrl / - lower it. The horse turns at
 * a rate falling with speed, slows for corners and at the end, stops for people in its way
 * (vehicleSweep; after BLOCK_S s it presses on) and never steps onto a cell that is not
 * rideable (it slides along the edge or stops). Speeds are the gaits' (horses.ts) shown sped
 * up like everyone's walking (TRAVEL). A target too narrow for a horse, or one the horse cannot
 * reach, is refused with a toast (get down and walk); one inside the walls is ridden to the
 * nearest gate and stopped short there, with a toast to get down and tie him (at the gate's
 * hitching post if there is one). Riding into a gate by hand: the same toast, once per approach.
 *
 * The camera: zoomed out 15% at a trot and 25% at a canter, eased over CAM_EASE s, pulled a
 * little ahead (renderer.rideZoom / rideLead). The simulation's full-steering margin around the
 * view grows to the horse's speed x 5 s while he rides (sim.viewMargin). Citizens avoid the
 * horse (sim.riders: a capsule, as the wagon), ridden or standing.
 *
 * Leaving him: got down within POST_R of a hitching post (plan.props), he steps to it and is
 * tied; anywhere else he stands ground-tied, cropping the grass. A click remounts. Left alone
 * at curfew (compline to matins, CURFEW_GRACE h) or for LEAVE_H h, while Jan is away, a groom
 * walks out and leads him home (stable-crew fetchHome): then he must be asked for again.
 *
 * State for the save (story M4): state() / restore(s), plain data.
 */
export const HORSE_NAME = 'Siwek';
/** The post in the stable yard where the groom saddles him (plan.props). */
const YARD_POST = 'prop_stable_2';
/** The citizens' shown speed-up (simulation TRAVEL_SCALE): gaits run at it too. */
const TRAVEL = 2.2;
/** Real gait speeds (horses.ts GAIT_SPEED): walk, trot, canter. */
const GAIT_V = [1.6, 3.5, 6.0];
const ACC = 4.5, BRAKE = 6.5;      // shown m/s^2
const TURN = [2.4, 1.7, 1.15];     // rad/s at the walk, trot, canter
const MOUNT_S = 1.2;
const CAM_ZOOM = [1, 1.15, 1.25];
const CAM_EASE = 0.8;
const LEAD_S = 0.45, LEAD_MAX = 6;
/** Getting down this near a hitching post ties him to it (m, horse to post). */
const POST_R = 3.2;
/** Left alone this long (sim h), or this long into the curfew, while Jan is FETCH_AWAY m off: fetched. */
const LEAVE_H = 6, CURFEW_GRACE = 0.25, FETCH_AWAY = 15;
/** Waiting for people in the way (s), then pressing on for GHOST_S. */
const BLOCK_S = 4, GHOST_S = 2.5;
/** The gate toast again once he is this far from every gate. */
const GATE_RESET = 25;
const BASE_MARGIN = 30;

export type RideStatus = 'stable' | 'saddling' | 'ready' | 'approach' | 'mounting' | 'mounted' | 'dismounting' | 'left' | 'fetching';

/** The horse in a save (plain data). `lent` false: in the stable's care (`fetched`: a groom
 *  brought him back, the stablemaster has words about it). */
export interface RideState {
  lent: boolean; mounted: boolean; x: number; z: number; heading: number;
  tiedTo?: string; fetched?: boolean;
}

interface Post { id: string; x: number; z: number; place: { x: number; z: number; yaw: number } | null; gate: string | null }
type After = { kind: 'door'; b: Building; door: Door } | { kind: 'gate'; k: number } | null;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const wrapPi = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const sstep = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export class Riding implements Rider {
  status: RideStatus = 'stable';
  /** Gait chosen: 0 walk, 1 trot, 2 canter. */
  gait = 0;
  readonly horse: Horse | null;
  map: RideMap | null = null;
  /** A short message near Jan (a line id). */
  onToast: ((lineId: string) => void) | null = null;
  /** The status changed (the HUD, the story's horse_state). */
  onStatus: ((s: RideStatus) => void) | null = null;
  /** Nothing moves now (a conversation, the satchel): the horse stands. */
  paused: () => boolean = () => false;
  /** Where the horse is riding to (the target ring). */
  target: { x: number; z: number } | null = null;
  /** A groom brought him back (the stablemaster's line). */
  fetched = false;
  /** Frames the horse stood on a cell that is not rideable while ridden (checks). */
  offMap = 0;
  /** His hoofbeats so far (main.ts counts horses.onHoof for him; checks). */
  hoofs = 0;
  /** Steering by hand from a script (checks): a world direction instead of WASD. */
  wishOverride: { dx: number; dz: number } | null = null;

  private sim: SimulationEngine;
  private renderer: ThreeIsometricRenderer;
  private player: Player;
  private horses: Horses;
  private crew: StableCrew;
  private plan: CityPlan;
  private gates: GateLine[];
  private posts: Post[];
  private hx = 0; private hz = 0; private yaw = 0; private v = 0;
  private route: Float32Array | null = null;
  private wp = 1;
  private after: After = null;
  private stuckT = 0; private replans = 0;
  private blockedT = 0; private ghostT = 0;
  private side = { x: 0, z: 0 };
  private animT = 0;
  private then: (() => void) | null = null;
  private wantDown: (() => void) | null | undefined = undefined;
  private back: RideStatus = 'ready';
  private approachDest = { x: 0, z: 0 };
  private leftAt = 0;
  private tiedTo: string | null = null;
  private settle: { x: number; z: number; yaw: number } | null = null;
  private gateWarned = false;
  private returned = false;
  private hinted = false;
  private capsule: Vehicle = { ax: 0, az: 0, bx: 0, bz: 0, r: 0.45, vx: 0, vz: 0 };
  private near: number[] = [];
  private janIdx: number;

  constructor(d: { sim: SimulationEngine; renderer: ThreeIsometricRenderer; player: Player; horses: Horses; crew: StableCrew;
    plan: CityPlan; gates: Gates }) {
    this.sim = d.sim; this.renderer = d.renderer; this.player = d.player; this.horses = d.horses; this.crew = d.crew;
    this.plan = d.plan;
    this.horse = d.horses.horses.find((h) => h.name === HORSE_NAME) ?? null;
    this.janIdx = d.sim.indexOf(d.player.jan.id);
    this.gates = d.gates.lines.map((c) => ({ id: c.id, ax: c.ax, az: c.az, bx: c.bx, bz: c.bz,
      x: (c.ax + c.bx) / 2, z: (c.az + c.bz) / 2 }));
    this.posts = (d.plan.props ?? []).filter((p) => p.model === 'hitching_post').map((p) => {
      let gate: string | null = null;
      for (const g of this.gates) if (Math.hypot(p.x - g.x, p.z - g.z) < 20) gate = g.id;
      return { id: p.id, x: p.x, z: p.z, place: null, gate };
    });
    d.player.rider = this;
  }

  get jan(): Citizen { return this.player.jan; }
  /** Jan is on the horse (or getting up or down): carried, the keys and clicks are the horse's. */
  get mounted(): boolean { return this.status === 'mounting' || this.status === 'mounted' || this.status === 'dismounting'; }
  /** Lent and out (not in the stable's care). */
  get out(): boolean { return this.status !== 'stable' && this.status !== 'fetching'; }
  /** For the Ink's horse_state (story/shared.ink). */
  get storyState(): 'stable' | 'saddling' | 'out' | 'fetched' {
    switch (this.status) {
      case 'stable': return this.fetched ? 'fetched' : 'stable';
      case 'fetching': return this.returned ? 'stable' : 'fetched';
      case 'saddling': return 'saddling';
      default: return 'out';
    }
  }

  /** Left this many sim hours longer (checks of the LEAVE_H rule). */
  debugAge(hours: number): void { this.leftAt -= hours; }

  get speed(): number { return this.v; }
  get heading(): number { return this.yaw; }
  get pos(): { x: number; z: number } { return { x: this.hx, z: this.hz }; }

  /** The clearance map, built the first time it is needed. */
  ensureMap(): RideMap {
    if (this.map) return this.map;
    const seeds = this.posts.filter((p) => p.id.startsWith('prop_stable_')).map((p) => ({ x: p.x, z: p.z }));
    if (!seeds.length && this.horse) seeds.push({ x: this.horse.x, z: this.horse.z });
    this.map = new RideMap(this.sim.nav, this.plan, this.gates, seeds);
    for (const p of this.posts) p.place = this.tiePlace(p);
    console.log(`[riding] clearance map in ${this.map.buildMs.toFixed(0)} ms; posts tied at: ${this.posts.filter((p) => p.place).map((p) => p.id).join(', ')}`);
    return this.map;
  }

  /** Where a horse tied at a post stands: 1.5 m off it on rideable ground, facing it. */
  private tiePlace(p: { x: number; z: number }): { x: number; z: number; yaw: number } | null {
    const m = this.map!;
    let best: { x: number; z: number; yaw: number } | null = null, bc = -1;
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      const x = p.x + Math.sin(a) * 1.6, z = p.z + Math.cos(a) * 1.6;
      if (!m.at(x, z)) continue;
      const c = m.clearance(x, z);
      if (c > bc) { bc = c; best = { x, z, yaw: Math.atan2(p.x - x, p.z - z) }; }
    }
    return best;
  }

  private setStatus(s: RideStatus): void {
    if (this.status === s) return;
    this.status = s;
    this.onStatus?.(s);
  }

  private say(id: string): void { this.onToast?.(id); }

  // ---------------------------------------------------------------- lending (the stablemaster)

  /** The stablemaster lends him (Ink horse("lend")): a groom saddles him at the yard post. */
  lend(): void {
    const h = this.horse;
    if (!h || this.status !== 'stable') return;
    this.ensureMap();
    this.fetched = false;
    this.returned = false;
    this.crew.reserved.add(h);
    const post = this.posts.find((p) => p.id === YARD_POST && p.place) ?? this.posts.find((p) => p.place && p.id.startsWith('prop_stable_'));
    const at = post?.place ?? { x: h.x, z: h.z, yaw: h.yaw };
    this.setStatus('saddling');
    this.crew.saddle(h, at, () => {
      if (this.status !== 'saddling') return;
      this.takeHorse(at.x, at.z, at.yaw, 'stand');
      this.tiedTo = post?.id ?? null;
      this.leftAt = this.sim.clockHours;
      this.setStatus('ready');
      this.say('ride.ready');
    });
  }

  /** Handed back (Ink horse("return")): a groom leads him home from where he stands. */
  giveBack(): void {
    const h = this.horse;
    if (!h || !this.out) return;
    if (this.mounted) this.getDownNow();
    this.returned = true;
    this.fetchHome();
  }

  /** The horse is ours from here on: held as ridden, standing at (x, z). */
  private takeHorse(x: number, z: number, yaw: number, act: 'stand' | 'graze'): void {
    const h = this.horse!;
    this.horses.ride(h, act);
    this.hx = x; this.hz = z; this.yaw = yaw; this.v = 0;
    this.horses.drive(h, x, z, yaw, 0, TRAVEL);
  }

  private fetchHome(): void {
    const h = this.horse!;
    this.route = null; this.target = null; this.after = null; this.settle = null;
    this.horses.tie(h);
    this.horses.drive(h, this.hx, this.hz, this.yaw, 0, TRAVEL);
    this.setStatus('fetching');
    this.crew.fetchHome(h, () => this.home());
  }

  /** In the stable's care again (led home). */
  private home(): void {
    const h = this.horse;
    if (h) this.crew.reserved.delete(h);
    this.fetched = !this.returned;
    this.returned = false;
    this.tiedTo = null;
    this.sim.riders = [];
    this.setStatus('stable');
  }

  // ---------------------------------------------------------------- picking

  /** The horse drawn under a screen point (its body from tail to head). */
  horseAt(sx: number, sy: number, touch: boolean): boolean {
    const h = this.horse;
    if (!h || !h.vis || h.inStall) return false;
    const fx = Math.sin(h.yaw), fz = Math.cos(h.yaw);
    const a = this.renderer.worldToScreen(h.x + fx * 1.0, 1.3, h.z + fz * 1.0);
    const b = this.renderer.worldToScreen(h.x - fx * 0.9, 1.1, h.z - fz * 0.9);
    const ex = b.x - a.x, ey = b.y - a.y, l2 = ex * ex + ey * ey;
    const t = l2 > 0 ? clamp(((sx - a.x) * ex + (sy - a.y) * ey) / l2, 0, 1) : 0;
    const d = Math.hypot(sx - a.x - ex * t, sy - a.y - ey * t);
    const ppm = window.innerHeight / Math.max(1, this.renderer.zoom);
    return d < Math.max(touch ? 30 : 22, ppm * 0.6);
  }

  /** A click / tap on the town (before the citizen card and the walk). True if it was ours. */
  tap(sx: number, sy: number, touch: boolean, run: boolean): boolean {
    if (!this.horse) return false;
    const onHorse = this.horseAt(sx, sy, touch);
    if (this.status === 'mounting' || this.status === 'dismounting') return true;
    if (this.status === 'mounted') {
      // on Jan (or his horse): get down
      if (onHorse || this.renderer.citizenAt([this.jan], sx, sy, touch ? 36 : 28)) { this.dismount(); return true; }
      const c = this.renderer.citizenAt(this.sim.citizens, sx, sy, touch ? 36 : 28);
      if (c && c !== this.jan && !c.hidden) return false; // their card (Talk gets him down first)
      const ground = this.renderer.screenToGround(sx, sy);
      const b = this.renderer.pickBuilding(sx, sy, this.sim.buildings.all);
      const at = b ? ground ?? { x: b.x, z: b.z } : ground;
      if (at) this.rideTo(at.x, at.z, b, run);
      return true;
    }
    if (!onHorse) return false;
    switch (this.status) {
      case 'ready': case 'left': this.mount(); break;
      case 'approach': break;
      case 'saddling': this.say('ride.saddling'); break;
      case 'fetching': this.say('ride.gone'); break;
      default: this.say('ride.not_lent');
    }
    return true;
  }

  /** M (get up / down), Shift (faster), Ctrl (slower). True if the key was used. */
  key(e: KeyboardEvent): boolean {
    if (e.altKey || e.metaKey || e.repeat) return false;
    if (e.code === 'KeyM' && !e.ctrlKey) {
      if (this.status === 'mounted') { this.dismount(); return true; }
      if ((this.status === 'ready' || this.status === 'left') && this.horse
        && Math.hypot(this.player.x - this.hx, this.player.z - this.hz) < 8) { this.mount(); return true; }
      return false;
    }
    if (this.status !== 'mounted') return false;
    if (e.key === 'Shift') { this.faster(); return true; }
    if (e.key === 'Control') { this.slower(); return true; }
    return false;
  }

  faster(): void { this.setGait(this.gait + 1); }
  slower(): void { this.setGait(this.gait - 1); }

  setGait(g: number): void {
    this.gait = clamp(Math.round(g), 0, 2);
    this.onStatus?.(this.status);
  }

  // ---------------------------------------------------------------- mounting

  /** Walk to his near side and get up. False if Jan cannot get to him. */
  mount(): boolean {
    const h = this.horse;
    if (!h || (this.status !== 'ready' && this.status !== 'left')) return false;
    this.ensureMap();
    const s = this.sidePoint();
    if (!s) { this.say('ride.unreachable'); return false; }
    this.side = s;
    const j = this.sim.controlState(this.jan.id);
    if (j && !j.inside && j.phase !== 'SCRIPT' && Math.hypot(this.player.x - s.x, this.player.z - s.z) < 0.7) { this.startMount(); return true; }
    this.back = this.status;
    if (!this.sim.driveTo(this.jan.id, { x: s.x, z: s.z })) { this.say('ride.unreachable'); return false; }
    const c = this.sim.controlState(this.jan.id);
    this.approachDest = { x: c?.destX ?? s.x, z: c?.destZ ?? s.z };
    this.renderer.recentre();
    this.setStatus('approach');
    return true;
  }

  /** Where Jan stands to get up or down: the near (left) side, else the off side, on walkable ground. */
  private sidePoint(): { x: number; z: number } | null {
    const nav = this.sim.nav;
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), lx = fz, lz = -fx;
    for (const s of [1, -1]) {
      const x = this.hx + lx * 0.95 * s + fx * 0.15, z = this.hz + lz * 0.95 * s + fz * 0.15;
      if (nav.isFree(x, z) && nav.clearance(x, z) >= 0.5) return { x, z };
    }
    const c = nav.nearestFree(this.hx, this.hz, 3);
    return c >= 0 ? { x: nav.cx(c), z: nav.cz(c) } : null;
  }

  private startMount(): void {
    this.sim.stopControlled(this.jan.id);
    this.player.releaseKeys();
    this.sim.carry(this.janIdx);
    this.tiedTo = null;
    this.settle = null;
    this.horses.setAct(this.horse!, 'stand');
    this.animT = 0;
    this.jan.gesture = { name: 'mount', t: 0 };
    this.setStatus('mounting');
  }

  /** Get down (then `then`, e.g. walk in or talk). Slows to a stop first. False if not riding. */
  dismount(then: (() => void) | null = null): boolean {
    if (this.status !== 'mounted') return false;
    this.route = null; this.after = null; this.target = null;
    if (this.v > 0.3) { this.wantDown = then; return true; }
    this.startDismount(then);
    return true;
  }

  private startDismount(then: (() => void) | null): void {
    this.wantDown = undefined;
    const s = this.sidePoint();
    this.side = s ?? { x: this.hx, z: this.hz };
    this.then = then;
    this.v = 0;
    this.animT = 0;
    this.setStatus('dismounting');
  }

  /** Off the horse at once (a save restored, the stable given him back). */
  private getDownNow(): void {
    const s = this.sidePoint() ?? { x: this.hx, z: this.hz };
    this.sim.release(this.janIdx, s.x, s.z);
    this.clearRider();
    this.leave(true);
  }

  private clearRider(): void {
    const j = this.jan;
    j.pose = undefined; j.ridePitch = undefined; j.gesture = undefined; j.stepBob = undefined; j.faceYaw = undefined;
  }

  /** He stands where Jan left him: at a post if one is near, else cropping the grass. */
  private leave(quiet = false): void {
    this.v = 0;
    this.leftAt = this.sim.clockHours;
    const post = this.nearPost();
    if (post?.place) {
      this.tiedTo = post.id;
      this.settle = post.place;
      this.horses.setAct(this.horse!, 'stand');
      if (!quiet) this.say('ride.tied.post');
    } else {
      this.tiedTo = null;
      this.horses.setAct(this.horse!, 'graze');
      if (!quiet) this.say('ride.tied.ground');
    }
    this.setStatus('left');
  }

  private nearPost(): Post | null {
    let best: Post | null = null, bd = POST_R;
    for (const p of this.posts) {
      const d = Math.hypot(p.x - this.hx, p.z - this.hz);
      if (d < bd && p.place) { bd = d; best = p; }
    }
    return best;
  }

  // ---------------------------------------------------------------- riding somewhere

  /** Ride to a point (near a building's door, then in on foot). False (with a toast) if a horse
   *  cannot get there; a point inside the walls is ridden to the nearest gate instead. */
  rideTo(x: number, z: number, building: Building | null = null, run = false): boolean {
    if (this.status !== 'mounted') return false;
    const m = this.ensureMap();
    if (run) this.setGait(Math.max(this.gait + 1, 1));
    let tx = x, tz = z;
    let after: After = null;
    if (building && building.doors.length) {
      const door = [...building.doors].sort((p, q) => Math.hypot(p.ax - x, p.az - z) - Math.hypot(q.ax - x, q.az - z))[0];
      tx = door.ax; tz = door.az;
      after = { kind: 'door', b: building, door };
    }
    if (m.townAt(tx, tz, 0) || m.gateAt(tx, tz) >= 0) {
      // inside the walls: up to the gate nearest it, and no further
      let k = 0, bd = Infinity;
      this.gates.forEach((g, i) => { const d = Math.hypot(g.x - tx, g.z - tz); if (d < bd) { bd = d; k = i; } });
      const g = this.gates[k];
      if (!g) return false;
      let nx = -(g.bz - g.az), nz = g.bx - g.ax;
      const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
      if (m.townAt(g.x + nx * 8, g.z + nz * 8, 0)) { nx = -nx; nz = -nz; }
      tx = g.x + nx * (GATE_R + 2); tz = g.z + nz * (GATE_R + 2);
      after = { kind: 'gate', k };
      const c = m.nearestOk(tx, tz, 8);
      if (c < 0) { this.say(this.gateLine(k)); return false; }
      tx = m.cx(c); tz = m.cz(c);
    } else if (!m.at(tx, tz)) {
      const c = m.nearestOk(tx, tz, after ? 6 : 2.5);
      if (c < 0) { this.say('ride.narrow'); return false; }
      tx = m.cx(c); tz = m.cz(c);
    }
    const r = m.route(this.hx, this.hz, tx, tz);
    if (!r) { this.say('ride.narrow'); return false; }
    this.route = r; this.wp = 1; this.after = after;
    this.stuckT = 0; this.replans = 0;
    this.target = { x: tx, z: tz };
    this.renderer.recentre();
    return true;
  }

  private gateLine(k: number): string {
    const g = this.gates[k];
    return this.posts.some((p) => p.gate === g?.id && p.place) ? 'ride.gate.post' : 'ride.gate.tie';
  }

  // ---------------------------------------------------------------- per frame

  /** Per frame, after the simulation's step (dt real s). */
  update(dt: number): void {
    const h = this.horse;
    if (!h) return;
    switch (this.status) {
      case 'stable': case 'saddling': break;
      case 'fetching':
        // home already (a clock jump put him in his place)
        if (!h.held && !this.crew.busyWith(h)) this.home();
        break;
      case 'ready': case 'left': this.standing(dt); this.maybeFetch(); break;
      case 'approach': this.standing(dt); this.approach(); break;
      case 'mounting': case 'dismounting': this.standing(dt); this.animate(dt); break;
      case 'mounted': this.ride(dt); break;
    }
    this.camera(dt);
    // citizens give the horse room, ridden or standing
    if (this.out && h.holder === 'rider') {
      const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), cap = this.capsule;
      cap.ax = this.hx - fx * 0.9; cap.az = this.hz - fz * 0.9;
      cap.bx = this.hx + fx * 1.1; cap.bz = this.hz + fz * 1.1;
      cap.vx = fx * this.v; cap.vz = fz * this.v;
      if (this.sim.riders[0] !== cap) this.sim.riders = [cap];
    } else if (this.sim.riders.length) this.sim.riders = [];
  }

  /** The horse standing (tied, ground-tied, waiting): held where it is; a step or two to its post. */
  private standing(dt: number): void {
    const h = this.horse!;
    const s = this.settle;
    if (s) {
      const dx = s.x - this.hx, dz = s.z - this.hz, d = Math.hypot(dx, dz);
      if (d > 0.04) {
        const step = Math.min(d, 1.2 * TRAVEL * dt);
        if (d > 0.3) this.yaw += clamp(wrapPi(Math.atan2(dx, dz) - this.yaw), -2.5 * dt, 2.5 * dt);
        this.hx += (dx / d) * step; this.hz += (dz / d) * step;
        this.horses.drive(h, this.hx, this.hz, this.yaw, step / Math.max(dt, 1e-3), TRAVEL);
        return;
      }
      this.yaw += clamp(wrapPi(s.yaw - this.yaw), -2 * dt, 2 * dt);
      if (Math.abs(wrapPi(s.yaw - this.yaw)) < 0.03) { this.yaw = s.yaw; this.settle = null; }
    }
    this.horses.drive(h, this.hx, this.hz, this.yaw, 0, TRAVEL);
  }

  /** Left alone at curfew or too long, Jan away: a groom comes for him. */
  private maybeFetch(): void {
    const away = Math.hypot(this.player.x - this.hx, this.player.z - this.hz) > FETCH_AWAY || !!this.sim.controlState(this.jan.id)?.inside;
    if (!away) return;
    const left = this.sim.clockHours - this.leftAt;
    if (left > LEAVE_H || (Gates.shutAt(this.sim.simTimeHours) && left > CURFEW_GRACE)) {
      this.say('ride.fetched');
      this.fetchHome();
    }
  }

  private approach(): void {
    const s = this.sim.controlState(this.jan.id);
    if (!s || s.manual || Math.hypot(s.destX - this.approachDest.x, s.destZ - this.approachDest.z) > 0.6) {
      this.setStatus(this.back); // sent elsewhere
      return;
    }
    if (s.phase !== 'IDLE') return;
    if (Math.hypot(this.player.x - this.side.x, this.player.z - this.side.z) < 1.2) this.startMount();
    else { this.setStatus(this.back); this.say('ride.unreachable'); }
  }

  /** Getting up (forwards) or down (backwards). */
  private animate(dt: number): void {
    const h = this.horse!, j = this.jan;
    this.animT += dt;
    const up = this.status === 'mounting';
    const u = clamp(this.animT / MOUNT_S, 0, 1), w = up ? u : 1 - u;
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    const px = h.x - fx * 0.12, pz = h.z - fz * 0.12, ys = 1.5 * h.scale + h.y;
    const S = this.side, gy = this.sim.groundHeight(S.x, S.z);
    const mx = S.x + (px - S.x) * 0.35, mz = S.z + (pz - S.z) * 0.35;
    const flank = Math.atan2(px - S.x, pz - S.z);
    if (w < 0.62) {
      // at his side, facing the saddle: hands to the pommel and the mane, the left foot into
      // the stirrup (feet on the ground), then up in the stirrup, turning to the front
      const k = sstep(0.4, 0.62, w), lean = sstep(0, 0.4, w) * 0.15;
      const x = S.x + (mx - S.x) * (lean + k * 0.85), z = S.z + (mz - S.z) * (lean + k * 0.85);
      const yaw = flank + wrapPi(this.yaw - flank) * k * 0.6;
      j.gesture = { name: 'mount', t: clamp(w / 0.62, 0, 1) * 0.9 + 0.15 };
      this.sim.setCarried(this.janIdx, x, gy + 0.4 * k, z, yaw, undefined, true);
      j.faceYaw = yaw;
    } else {
      // over and into the saddle
      j.gesture = undefined;
      const k = sstep(0.62, 0.95, w);
      const x = mx + (px - mx) * k, z = mz + (pz - mz) * k;
      this.sim.setCarried(this.janIdx, x, ys + 0.3 * (1 - k), z, this.yaw, 'ride', true);
      j.ridePitch = h.pitch;
    }
    if (u < 1) return;
    if (up) {
      j.gesture = undefined;
      this.v = 0;
      this.setStatus('mounted');
      if (!this.hinted) { this.hinted = true; this.say('hint.ride'); }
    } else {
      this.sim.release(this.janIdx, S.x, S.z);
      this.clearRider();
      const then = this.then;
      this.then = null;
      this.leave();
      then?.();
    }
  }

  /** In the saddle: steer (WASD) or follow the route, move on rideable ground, carry Jan. */
  private ride(dt: number): void {
    const h = this.horse!, m = this.map!;
    const sc = h.scale;
    const vG = (g: number) => GAIT_V[g] * sc * TRAVEL;
    const band = this.v > (vG(1) + vG(2)) / 2 ? 2 : this.v > (vG(0) + vG(1)) / 2 ? 1 : 0;
    let want = 0, head = this.yaw;
    const wish = this.paused() ? null : this.wishOverride ?? this.player.wish();
    if (wish) {
      if (this.route) { this.route = null; this.after = null; this.target = null; }
      head = Math.atan2(wish.dx, wish.dz);
      want = vG(this.gait);
      if (Math.abs(wrapPi(head - this.yaw)) > 1.0) want = Math.min(want, vG(0));
    } else if (this.route && !this.paused()) {
      const r = this.route, n = r.length / 2;
      // on to the next waypoint once at this one, or once the next is in straight sight from
      // here (never cutting a corner over ground a horse cannot take)
      while (this.wp < n - 1) {
        const d0 = Math.hypot(r[this.wp * 2] - this.hx, r[this.wp * 2 + 1] - this.hz);
        if (d0 < 0.6 || (d0 < Math.max(2, this.v * 0.35) && m.lineOk(this.hx, this.hz, r[this.wp * 2 + 2], r[this.wp * 2 + 3]))) this.wp++;
        else break;
      }
      const tx = r[this.wp * 2], tz = r[this.wp * 2 + 1];
      const d = Math.hypot(tx - this.hx, tz - this.hz);
      let left = d;
      for (let k = this.wp + 1; k < n; k++) left += Math.hypot(r[k * 2] - r[k * 2 - 2], r[k * 2 + 1] - r[k * 2 - 1]);
      head = Math.atan2(tx - this.hx, tz - this.hz);
      want = vG(this.gait);
      if (this.wp < n - 1) {
        // slow for the corner ahead
        const a1 = head, a2 = Math.atan2(r[this.wp * 2 + 2] - tx, r[this.wp * 2 + 3] - tz);
        const th = Math.abs(wrapPi(a2 - a1));
        const vc = vG(0) + (want - vG(0)) * Math.max(0, 1 - th / 1.2);
        want = Math.min(want, Math.sqrt(vc * vc + 2 * BRAKE * 0.6 * d));
      }
      want = Math.min(want, Math.sqrt(2 * BRAKE * 0.5 * left));
      const err = Math.abs(wrapPi(head - this.yaw));
      if (err > 0.9) want = Math.min(want, vG(0) * 0.7);
      if (err > 1.2 && d < 2.5) want = Math.min(want, 0.8); // turn on the spot rather than circle it
      if (left < 0.5 || (this.wp >= n - 1 && d < 0.9 && this.v < 1.2)) { this.route = null; this.target = null; want = 0; }
    }
    // people in the way: steer round them; right in front, stop (those standing about are asked
    // to step aside) and wait, then press on
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    this.ghostT = Math.max(0, this.ghostT - dt);
    if (want > 0.05 && this.ghostT <= 0) {
      let push = 0, stop = false;
      for (const j of this.sim.peopleAround(this.hx, this.hz, 6 + this.v * 0.6, this.near)) {
        const [px, pz] = this.sim.posOf(j);
        const dx = px - this.hx, dz = pz - this.hz;
        const ahead = dx * fx + dz * fz, lat = dx * fz - dz * fx; // lat > 0: on his left
        if (ahead < -0.4 || ahead > 2.5 + this.v * 0.8 || Math.abs(lat) > 1.4) continue;
        push += (lat >= 0 ? -1 : 1) * ((1.4 - Math.abs(lat)) / 1.4) * (1 - Math.max(0, ahead) / (3 + this.v * 0.8));
        if (ahead < 1.9 + this.v * 0.25 && Math.abs(lat) < 0.8) stop = true;
      }
      if (push) head = this.yaw + clamp(push, -1, 1) * 0.9;
      const len = Math.max(2.5, (this.v * this.v) / (2 * BRAKE) + 1.2);
      const ask = this.sim.vehicleSweep(this.hx + fx * 1.1, this.hz + fz * 1.1, fx, fz, len, 0.6) > 0;
      if (stop || ask) {
        this.blockedT += dt;
        if (stop) want = 0; else want = Math.min(want, GAIT_V[0] * sc * TRAVEL * 0.6);
        if (this.blockedT > BLOCK_S) { this.ghostT = GHOST_S; this.blockedT = 0; }
      } else this.blockedT = 0;
    }
    // turn (slower the faster he goes), then speed
    const turn = (TURN[band] ?? TURN[0]) * dt;
    this.yaw = wrapPi(this.yaw + clamp(wrapPi(head - this.yaw), -turn, turn));
    this.v = want > this.v ? Math.min(want, this.v + ACC * dt) : Math.max(want, this.v - BRAKE * dt);
    // move on rideable ground only (slide along its edge, or stop)
    const sx = Math.sin(this.yaw), sz = Math.cos(this.yaw);
    let nx = this.hx + sx * this.v * dt, nz = this.hz + sz * this.v * dt;
    if (this.v > 0 && !m.at(nx, nz)) {
      this.edge(nx, nz);
      if (m.at(nx, this.hz)) { nz = this.hz; this.v *= 0.6; }
      else if (m.at(this.hx, nz)) { nx = this.hx; this.v *= 0.6; }
      else { nx = this.hx; nz = this.hz; this.v = 0; }
    }
    const moved = Math.hypot(nx - this.hx, nz - this.hz);
    this.hx = nx; this.hz = nz;
    if (!m.at(this.hx, this.hz)) this.offMap++;
    if (Math.min(...this.gates.map((g) => Math.hypot(g.x - this.hx, g.z - this.hz)), Infinity) > GATE_RESET) this.gateWarned = false;
    // stuck on a route: plan again from here, then give up
    if (this.route && want > 0.5 && moved < want * dt * 0.3 && this.blockedT === 0) {
      this.stuckT += dt;
      if (this.stuckT > 1.2) {
        this.stuckT = 0;
        const t = this.target;
        const r = t && this.replans++ < 3 ? m.route(this.hx, this.hz, t.x, t.z) : null;
        if (r) { this.route = r; this.wp = 1; } else { this.route = null; this.target = null; this.after = null; this.say('ride.narrow'); }
      }
    } else this.stuckT = Math.max(0, this.stuckT - dt);
    this.horses.drive(h, this.hx, this.hz, this.yaw, this.v, TRAVEL);
    this.carry();
    // stopped: what comes after the ride
    if (!this.route && this.v < 0.15) {
      if (this.wantDown !== undefined) { this.startDismount(this.wantDown); return; }
      const a = this.after;
      if (a) {
        this.after = null;
        if (a.kind === 'gate') { this.gateWarned = true; this.say(this.gateLine(a.k)); }
        else this.dismount(() => { this.player.walkTo(a.door.ax, a.door.az, a.b); });
      }
    }
  }

  /** Pressing into the gate's mouth or the town: the toast, once per approach. */
  private edge(x: number, z: number): void {
    if (this.gateWarned) return;
    const m = this.map!;
    const k = m.gateAt(x, z, GATE_R + 1);
    if (k < 0 && !m.townAt(x, z)) return;
    let g = k;
    if (g < 0) {
      let bd = Infinity;
      this.gates.forEach((q, i) => { const d = Math.hypot(q.x - x, q.z - z); if (d < bd) { bd = d; g = i; } });
      if (bd > GATE_RESET) return;
    }
    this.gateWarned = true;
    this.say(this.gateLine(g));
  }

  /** Jan on the saddle this frame: hips at it, a rise to the trot, tipping with the horse. */
  private carry(): void {
    const h = this.horse!;
    const fx = Math.sin(h.yaw), fz = Math.cos(h.yaw);
    const vt = GAIT_V[1] * h.scale * TRAVEL, vw = GAIT_V[0] * h.scale * TRAVEL;
    const bob = Math.max(0, Math.sin(h.u * Math.PI * 4)) * 0.05 * clamp((this.v - vw) / (vt - vw), 0, 1);
    this.sim.setCarried(this.janIdx, h.x - fx * 0.12, 1.5 * h.scale + h.y, h.z - fz * 0.12, h.yaw, 'ride', true, bob);
    this.jan.ridePitch = h.pitch;
  }

  /** Zoom out with the gait, ease ahead of him; the full-steering margin for his speed. */
  private camera(dt: number): void {
    const r = this.renderer;
    const riding = this.status === 'mounted';
    const h = this.horse!;
    const vG = (g: number) => GAIT_V[g] * h.scale * TRAVEL;
    const band = !riding ? 0 : this.v > (vG(1) + vG(2)) / 2 ? 2 : this.v > (vG(0) + vG(1)) / 2 ? 1 : 0;
    const k = 1 - Math.exp(-dt * (3 / CAM_EASE));
    r.rideZoom += (CAM_ZOOM[band] - r.rideZoom) * k;
    if (Math.abs(r.rideZoom - CAM_ZOOM[band]) < 1e-3) r.rideZoom = CAM_ZOOM[band];
    const lead = riding ? Math.min(LEAD_MAX, this.v * LEAD_S) : 0;
    r.rideLead.x += (Math.sin(this.yaw) * lead - r.rideLead.x) * k;
    r.rideLead.z += (Math.cos(this.yaw) * lead - r.rideLead.z) * k;
    if (!riding && Math.abs(r.rideLead.x) + Math.abs(r.rideLead.z) < 1e-3) { r.rideLead.x = 0; r.rideLead.z = 0; }
    this.sim.viewMargin = riding ? Math.max(BASE_MARGIN, this.v * 5) : BASE_MARGIN;
  }

  // ---------------------------------------------------------------- save (story M4)

  state(): RideState {
    const h = this.horse;
    const base = { x: +this.hx.toFixed(2), z: +this.hz.toFixed(2), heading: +this.yaw.toFixed(3) };
    if (!h || this.status === 'stable' || this.status === 'fetching') {
      const fetched = this.status === 'fetching' ? !this.returned : this.fetched;
      return { lent: false, mounted: false, ...base, ...(fetched ? { fetched: true } : {}) };
    }
    if (this.status === 'saddling') {
      const post = this.posts.find((p) => p.id === YARD_POST && p.place);
      const at = post?.place ?? { x: h.x, z: h.z, yaw: h.yaw };
      return { lent: true, mounted: false, x: +at.x.toFixed(2), z: +at.z.toFixed(2), heading: +at.yaw.toFixed(3), ...(post ? { tiedTo: post.id } : {}) };
    }
    const mounted = this.status === 'mounting' || this.status === 'mounted';
    const tied = this.settle ? this.tiedTo : this.tiedTo;
    const at = this.settle ?? { x: this.hx, z: this.hz, yaw: this.yaw };
    return { lent: true, mounted, x: +at.x.toFixed(2), z: +at.z.toFixed(2), heading: +at.yaw.toFixed(3),
      ...(!mounted && tied ? { tiedTo: tied } : {}) };
  }

  restore(s: RideState): void {
    const h = this.horse;
    if (!h) return;
    // whatever was going on ends
    if (this.mounted) { const j = this.sim.posOf(this.janIdx); this.sim.release(this.janIdx, j[0], j[1]); this.clearRider(); }
    this.crew.cancel(h);
    this.route = null; this.after = null; this.target = null; this.settle = null; this.wantDown = undefined;
    this.then = null; this.v = 0; this.returned = false;
    if (!s.lent) {
      this.crew.reserved.delete(h);
      this.horses.putAway(h, this.sim.simTimeHours);
      this.fetched = !!s.fetched;
      this.tiedTo = null;
      this.sim.riders = [];
      this.status = 'stable';
      this.onStatus?.('stable');
      return;
    }
    this.ensureMap();
    this.crew.reserved.add(h);
    this.fetched = false;
    this.tiedTo = s.tiedTo && this.posts.some((p) => p.id === s.tiedTo) ? s.tiedTo : null;
    this.takeHorse(s.x, s.z, s.heading, this.tiedTo ? 'stand' : 'graze');
    this.leftAt = this.sim.clockHours;
    if (s.mounted) {
      this.sim.carry(this.janIdx);
      this.status = 'mounted';
      this.carry();
    } else this.status = 'left';
    this.onStatus?.(this.status);
  }

  // ---------------------------------------------------------------- debug

  /** Hash ride=1: Siwek saddled at the yard post, Jan at his side (ride=mounted: in the saddle). */
  debugGive(mounted = false): boolean {
    const h = this.horse;
    if (!h) return false;
    this.ensureMap();
    const post = this.posts.find((p) => p.id === YARD_POST && p.place);
    if (!post?.place) return false;
    this.restore({ lent: true, mounted: false, x: post.place.x, z: post.place.z, heading: post.place.yaw, tiedTo: post.id });
    this.status = 'ready';
    this.onStatus?.('ready');
    const s = this.sidePoint();
    if (s) this.sim.placeControlled(this.jan.id, s.x, s.z);
    if (mounted) {
      this.side = s ?? { x: this.hx, z: this.hz };
      this.sim.carry(this.janIdx);
      this.tiedTo = null;
      this.status = 'mounted';
      this.onStatus?.('mounted');
      this.carry();
    }
    return true;
  }

  /** Put him down at a rideable point at once (checks: a long ride skipped). */
  teleport(x: number, z: number): boolean {
    const m = this.ensureMap();
    const c = m.nearestOk(x, z, 4);
    if (c < 0 || !this.out) return false;
    this.hx = m.cx(c); this.hz = m.cz(c); this.v = 0; this.route = null; this.target = null; this.settle = null;
    this.horses.drive(this.horse!, this.hx, this.hz, this.yaw, 0, TRAVEL);
    if (this.status === 'mounted') this.carry();
    return true;
  }

  /** The hitching posts: where a horse tied there stands (null: no room for one), the gate they serve. */
  debugPosts() {
    this.ensureMap();
    return this.posts.map((p) => ({ id: p.id, x: p.x, z: p.z, rideable: !!p.place, place: p.place, gate: p.gate }));
  }

  debugState() {
    const h = this.horse;
    return {
      status: this.status, gait: this.gait, v: +this.v.toFixed(2), x: this.hx, z: this.hz,
      yaw: +this.yaw.toFixed(3), route: this.route ? this.route.length / 2 : 0, wp: this.wp, target: this.target,
      after: this.after?.kind ?? null, tiedTo: this.tiedTo, fetched: this.fetched, offMap: this.offMap,
      clearance: this.map ? +this.map.clearance(this.hx, this.hz).toFixed(2) : null,
      rideable: this.map ? this.map.at(this.hx, this.hz) : null,
      holder: h?.holder ?? null, tack: h?.tack ?? 0, act: h?.act ?? null, horseAt: h ? { x: +h.x.toFixed(2), z: +h.z.toFixed(2) } : null,
      rideZoom: +this.renderer.rideZoom.toFixed(3), viewMargin: this.sim.viewMargin, riders: this.sim.riders.length,
      crew: h ? this.crew.busyWith(h) : null, gateWarned: this.gateWarned, leftAt: this.leftAt, hoofs: this.hoofs,
      lastRoute: this.map ? { ...this.map.last, ms: +this.map.last.ms.toFixed(1) } : null,
    };
  }
}
