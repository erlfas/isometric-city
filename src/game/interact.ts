import type { Citizen } from '../types';
import type { SimulationEngine } from '../engine/simulation';
import type { ThreeIsometricRenderer } from '../engine/three-renderer';
import type { Player } from './player';
import type { CitizenCard } from './ui/citizen-card';

/**
 * What a left-click / tap does (docs/rpg_plan.md §1, M1): on a citizen, show their card;
 * on a building with a door, walk in through the door nearest the click; on open ground,
 * walk there. Items and examine (right-click) come in M3.
 */
export class Interact {
  /** Walk target marker (world), shown until Jan arrives or is told otherwise. */
  target: { x: number; z: number } | null = null;

  private sim: SimulationEngine;
  private renderer: ThreeIsometricRenderer;
  private player: Player;
  private card: CitizenCard;

  constructor(sim: SimulationEngine, renderer: ThreeIsometricRenderer, player: Player, card: CitizenCard) {
    this.sim = sim; this.renderer = renderer; this.player = player; this.card = card;
  }

  /** Citizen under a screen point (not Jan), or null. */
  citizenAt(sx: number, sy: number, radius: number): Citizen | null {
    const c = this.renderer.citizenAt(this.sim.citizens, sx, sy, radius);
    return c && c !== this.player.jan ? c : null;
  }

  tap(sx: number, sy: number, touch: boolean): void {
    const c = this.citizenAt(sx, sy, touch ? 36 : 28);
    if (c) {
      this.card.show(c);
      if ('vibrate' in navigator) navigator.vibrate?.(15);
      return;
    }
    this.card.hide();
    const ground = this.renderer.screenToGround(sx, sy);
    const b = this.renderer.pickBuilding(sx, sy, this.sim.buildings.all);
    if (b) {
      // The door on the side clicked: nearest to where the ray meets the ground.
      const at = ground ?? { x: b.x, z: b.z };
      if (this.player.walkTo(at.x, at.z, b)) {
        const s = this.sim.controlState(this.player.jan.id);
        this.target = s ? { x: s.destX, z: s.destZ } : null;
      }
      return;
    }
    if (ground && this.player.walkTo(ground.x, ground.z)) {
      const s = this.sim.controlState(this.player.jan.id);
      this.target = s ? { x: s.destX, z: s.destZ } : null;
    }
  }

  /** Per frame: drop the marker once Jan is there (or walking by hand). */
  update(): void {
    if (!this.target) return;
    const s = this.sim.controlState(this.player.jan.id);
    if (!s || s.manual || (s.phase !== 'WALK' && s.phase !== 'ROUTE')) this.target = null;
    else this.target.x = s.destX, this.target.z = s.destZ;
  }
}
