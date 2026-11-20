import type { Citizen } from '../types';
import type { SimulationEngine } from '../engine/simulation';
import type { ThreeIsometricRenderer } from '../engine/three-renderer';
import type { Building } from '../engine/building-anchors';
import type { Player } from './player';
import type { CitizenCard } from './ui/citizen-card';

/**
 * What a left-click / tap does (docs/rpg_plan.md §1, M1): on a citizen, show their card;
 * on a building with a door, walk in through the door nearest the click; on open ground,
 * walk there. `run` (double-click / double-tap / Shift+click) runs instead of walking.
 * Buildings dithered to ghosts (between the camera and Jan) are seen through, not picked.
 * Hotspots and the item in hand (M3) go first (`before`: items-play.ts).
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

  /** Building (with a door, not ghosted) drawn at a screen point, or null. */
  buildingAt(sx: number, sy: number): Building | null {
    return this.renderer.pickBuilding(sx, sy, this.sim.buildings.all);
  }

  /** Asked first (src/game/items-play.ts): true if the tap was for a hotspot or the item in
   *  hand, and nothing else should happen. */
  before: ((sx: number, sy: number, touch: boolean) => boolean) | null = null;

  tap(sx: number, sy: number, touch: boolean, run = false): void {
    if (this.before?.(sx, sy, touch)) { this.card.hide(); this.target = null; return; }
    const c = this.citizenAt(sx, sy, touch ? 36 : 28);
    if (c) {
      this.card.show(c);
      if ('vibrate' in navigator) navigator.vibrate?.(15);
      return;
    }
    this.card.hide();
    const ground = this.renderer.screenToGround(sx, sy);
    const b = this.buildingAt(sx, sy);
    // The door on the side clicked: nearest to where the ray meets the ground.
    const at = b ? ground ?? { x: b.x, z: b.z } : ground;
    if (!at) return;
    if (this.player.walkTo(at.x, at.z, b, run)) {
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
