import type { CityPlan } from '../types';
import type { Closure, SimulationEngine } from '../engine/simulation';

/**
 * The town gates shut at compline (21:00) and open at matins (05:00). While shut, Jan
 * cannot pass them (a sim Closure across each gate passage, along the wall line); a wicket
 * opened by dialogue (M2: openWicket) lets him through once. Ambient citizens are not
 * stopped (their routines bring them home before curfew).
 */
export const COMPLINE = 21;
export const MATINS = 5;
/** Half length of the closure line along the wall: past the gate tower into the masonry. */
const HALF = 8;

export const GATE_NAMES: Record<string, string> = {
  gate_krakow: 'the Kraków Gate',
  gate_grodzka: 'the Grodzka Gate',
};

export class Gates {
  readonly lines: Closure[] = [];
  private wasShut = false;

  private sim: SimulationEngine;

  constructor(plan: CityPlan, sim: SimulationEngine) {
    this.sim = sim;
    const per = plan.defense.perimeterPoints;
    per.forEach((g, k) => {
      if (g.type !== 'gate') return;
      // The wall runs from the previous perimeter point to the next one through the gate.
      const a = per[(k - 1 + per.length) % per.length], b = per[(k + 1) % per.length];
      const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const ux = (b.x - a.x) / l, uz = (b.z - a.z) / l;
      this.lines.push(sim.addClosure(g.id, g.x - ux * HALF, g.z - uz * HALF, g.x + ux * HALF, g.z + uz * HALF));
    });
  }

  static shutAt(hour: number): boolean {
    return hour >= COMPLINE || hour < MATINS;
  }

  /** Per frame: shut or open by the clock; a wicket left open lapses at matins. */
  update(): void {
    const shut = Gates.shutAt(this.sim.simTimeHours);
    if (shut === this.wasShut) return;
    this.wasShut = shut;
    for (const c of this.lines) { c.shut = shut; c.passes = 0; }
  }

  /** The watchman opens the wicket: Jan may pass this gate once while it is shut. */
  openWicket(gateId: string): boolean {
    const c = this.lines.find((l) => l.id === gateId);
    if (!c) return false;
    c.passes = 1;
    return true;
  }

  get shut(): boolean { return this.wasShut; }
}
