import type { CityPlan, Citizen } from '../types';
import type { Closure, SimulationEngine } from '../engine/simulation';

/**
 * The town gates shut at compline (21:00) and open at matins (05:00), both ways: while shut,
 * Jan cannot pass them (a sim Closure across each gate passage, along the wall line). Ambient
 * citizens are not stopped (their routines bring them home before curfew).
 *
 * The gate watch always opens the wicket for the town scribe on request (in the fiction he
 * shows his letter of appointment): `openWicket` grants a pass for one full crossing, valid
 * until a given sim time. When Jan comes up against a shut gate (sim.onBarred, once per
 * approach) `request` runs; until the M2 dialogue replaces it (assign `request`), it opens the
 * wicket at once and says so (`onToast`). Pass state is plain data (`passState` /
 * `restorePasses`) for the M4 save.
 */
export const COMPLINE = 21;
export const MATINS = 5;
/** Half length of the closure line along the wall: past the gate tower into the masonry. */
const HALF = 8;
/** Sim hours a wicket stays open for the scribe (1 sim h = 1 real min). */
export const WICKET_HOURS = 1;
/** Line id (story/lines.en.json) of the toast when the watch opens the wicket. */
export const WICKET_LINE = 'gate.wicket.open';

export const GATE_NAMES: Record<string, string> = {
  gate_krakow: 'the Kraków Gate',
  gate_grodzka: 'the Grodzka Gate',
};

/** One open wicket in a save: gate, sim hours left, side the crossing began on (0 = not yet). */
export interface WicketState { id: string; left: number; from: number }

export class Gates {
  readonly lines: Closure[] = [];
  private wasShut = false;
  /** Jan came up against a shut gate. Default (until M2's dialogue with the watch): the
   *  wicket opens straight away, with a toast. Replace to ask the guard instead. */
  request: (gateId: string) => void;
  /** A short message to show near Jan: a line id (src/game/lines.ts looks up its text). */
  onToast: ((lineId: string) => void) | null = null;
  /** Jan went through a wicket (the pass is used up). */
  onPassed: ((gateId: string) => void) | null = null;

  private sim: SimulationEngine;

  constructor(plan: CityPlan, sim: SimulationEngine, player: Citizen) {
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
    this.request = (id) => { if (this.openWicket(id)) this.onToast?.(WICKET_LINE); };
    sim.onBarred = (c, closure) => { if (c === player) this.request(closure.id); };
    sim.onPassed = (c, closure) => { if (c === player) this.onPassed?.(closure.id); };
    this.update();
  }

  static shutAt(hour: number): boolean {
    return hour >= COMPLINE || hour < MATINS;
  }

  /** Per frame: shut or open by the clock (an open wicket is kept). */
  update(): void {
    const shut = Gates.shutAt(this.sim.simTimeHours);
    if (shut === this.wasShut) return;
    this.wasShut = shut;
    for (const c of this.lines) c.shut = shut;
  }

  /**
   * The watch opens the wicket: Jan may cross this gate once (one full crossing; stepping
   * back over the line before he is through does not use it up), until sim clock `until`
   * (default WICKET_HOURS from now). False if there is no such gate or it is open anyway.
   */
  openWicket(gateId: string, until = this.sim.clockHours + WICKET_HOURS): boolean {
    this.update();
    const c = this.lines.find((l) => l.id === gateId);
    if (!c || !c.shut) return false;
    c.pass = { until, from: c.pass?.from ?? 0 };
    return true;
  }

  /** Open wickets, for a save. */
  passState(): WicketState[] {
    const now = this.sim.clockHours;
    return this.lines.filter((c) => c.pass && c.pass.until > now)
      .map((c) => ({ id: c.id, left: c.pass!.until - now, from: c.pass!.from }));
  }

  /** Open wickets from a save (others shut). */
  restorePasses(s: readonly WicketState[]): void {
    const now = this.sim.clockHours;
    for (const c of this.lines) {
      const w = s.find((x) => x.id === c.id);
      c.pass = w ? { until: now + w.left, from: w.from } : null;
      c.barred = false;
    }
  }

  get shut(): boolean { return this.wasShut; }
}
