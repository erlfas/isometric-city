import type { CityPlan, Citizen } from '../types';
import type { SimulationEngine } from '../engine/simulation';
import type { ThreeIsometricRenderer } from '../engine/three-renderer';
import type { Building } from '../engine/building-anchors';

/**
 * Jan of Sandomierz, the player (docs/rpg_plan.md M1): a citizen of the simulation with
 * `controlled: true`, so life.ts plans nothing for him. Click-to-move goes through
 * sim.driveTo, WASD through sim.steerControlled (camera-relative), and the camera stays on
 * him (renderer.focusCitizen).
 *
 * His own kit, char_scribe (M7, characters/char_scribe.py): a dark blue robe (not black: he
 * must read on dark ground and at night), a brown hood with a liripipe, ink horn and pen case
 * at the belt, the satchel, the wax tablet and stylus; he writes on it (work-anims/write.ts)
 * while the journal is open and when a clue goes into it. A ring on the ground marks him
 * (jan-marker.ts).
 */
export const JAN_ID = 'cit_jan';
export const JAN_HOME = 'p_001_player_workshop';

/** He arrives by the Kraków road: this far outside the Kraków Gate, on the road, ... */
const SPAWN_OUT = 20;
/** ... seen from this quadrant (SE, along the barbican): the first frame has nothing in front
 *  of him to ghost, the gate up to his right (checked by screenshot at matins). */
export const SPAWN_QUADRANT = 1;
export const SPAWN_ZOOM = 30;
/** His walking pace against the town's (sim.setPace; M7 tuning, KEY_FINDINGS 26): at the
 *  town's 2.9 m/s a crossing of the walled town took 70-110 real s (= sim minutes) and the
 *  case's walking ate most of each day. */
export const JAN_PACE = 1.25;

/** Jan as a plan citizen, added to the plan before the simulation is built. */
export function addJan(plan: CityPlan): Citizen {
  const gate = plan.defense.perimeterPoints.find((p) => p.id === 'gate_krakow') ?? { x: -160, z: -80 };
  const l = Math.hypot(gate.x, gate.z) || 1;
  const jan: Citizen = {
    id: JAN_ID,
    name: 'Jan of Sandomierz',
    gender: 'male',
    trade: 'Scribe',
    guildRank: 'scribe',
    wealthClass: 'burgher',
    homeParcelId: JAN_HOME,
    bedNumber: 1,
    workParcelId: JAN_HOME,
    walletGroschen: 40,
    carriedItem: 'Letter of appointment',
    schedule: [],
    controlled: true,
    look: {
      kit: 'char_scribe',
      // deep indigo robe, brown hood (his silhouette in the crowd); no hair under the hood
      choices: { sex: 'm', hat: 'liripipe', gear: 'scribe', beard: 'none', sleeves: 'full' },
      colors: { robe: '#232a40', hood: '#6a4a2e', hose: '#4a3b2c', belt: '#5a3e24', shoes: '#3b2b1d', hair: '#4a3220' },
    },
    currentX: gate.x + (gate.x / l) * SPAWN_OUT,
    currentZ: gate.z + (gate.z / l) * SPAWN_OUT,
  };
  plan.citizens.push(jan);
  plan.parcels.find((p) => p.id === JAN_HOME)?.residents.push(JAN_ID);
  return jan;
}

/** Jan in the saddle (src/game/riding.ts): his walks become rides, WASD steers the horse. */
export interface Rider {
  readonly mounted: boolean;
  /** Ride to a point (or near a building's door, then on foot inside). */
  rideTo(x: number, z: number, building: Building | null, run: boolean): boolean;
}

export class Player {
  readonly jan: Citizen;
  /** Set by riding.ts: while it is mounted, walks are rides and the keys steer the horse. */
  rider: Rider | null = null;
  private keys = new Set<string>();
  private steering = false;

  private sim: SimulationEngine;
  private renderer: ThreeIsometricRenderer;

  constructor(sim: SimulationEngine, renderer: ThreeIsometricRenderer) {
    this.sim = sim;
    this.renderer = renderer;
    const jan = sim.citizens.find((c) => c.id === JAN_ID);
    if (!jan) throw new Error('Jan is not in the plan (addJan before the simulation)');
    this.jan = jan;
    sim.setPace(JAN_ID, JAN_PACE);
    renderer.focusCitizen = jan;
  }

  /** Walk (or run) to a ground point, or into a building (by its door nearest the point).
   *  False if there is no way there on foot. */
  walkTo(x: number, z: number, building: Building | null = null, run = false): boolean {
    this.renderer.recentre();
    if (this.rider?.mounted) return this.rider.rideTo(x, z, building, run);
    return this.sim.driveTo(JAN_ID, { x, z, building, run });
  }

  /** To his own bed (his lodging), lying there until sent elsewhere (M4: sleep). */
  restInBed(): boolean {
    this.renderer.recentre();
    return this.sim.restInBed(JAN_ID);
  }

  /** Movement keys (WASD) held down. */
  key(code: string, down: boolean): void {
    if (down) this.keys.add(code); else this.keys.delete(code);
  }

  releaseKeys(): void { this.keys.clear(); }

  /** WASD held: the wished direction on the ground (unit, relative to the screen), else null. */
  wish(): { dx: number; dz: number } | null {
    const k = this.keys;
    const up = (k.has('KeyW') ? 1 : 0) - (k.has('KeyS') ? 1 : 0);
    const right = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0);
    if (!up && !right) return null;
    // Screen up = the camera's view direction flattened onto the ground.
    const yaw = this.renderer.currentRotationAngle + Math.PI / 4;
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    const rx = -fz, rz = fx;
    const dx = fx * up + rx * right, dz = fz * up + rz * right;
    const l = Math.hypot(dx, dz);
    return { dx: dx / l, dz: dz / l };
  }

  /** Per frame: WASD -> a wished direction relative to the screen (the horse's, when riding:
   *  riding.ts reads wish() itself). */
  update(): void {
    const w = this.rider?.mounted ? null : this.wish();
    if (!w) {
      if (this.steering) { this.steering = false; this.sim.steerControlled(JAN_ID, 0, 0); }
      return;
    }
    if (!this.steering) this.renderer.recentre();
    this.steering = true;
    this.sim.steerControlled(JAN_ID, w.dx, w.dz);
  }

  get x(): number { return this.jan.currentX ?? 0; }
  get z(): number { return this.jan.currentZ ?? 0; }
}
