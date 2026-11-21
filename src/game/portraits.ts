import type { Citizen } from '../types';
import type { ThreeIsometricRenderer } from '../engine/three-renderer';

/**
 * Head-and-shoulders portraits for the dialogue panel, rendered offscreen from the citizen's
 * own model as posed (renderer.renderPortrait) and cached as data URLs per citizen id. A
 * portrait is asked for while the conversation is framed (the citizen is then near and drawn
 * on the detailed path) and drawn after the frame's render, when the crowd's matrices are
 * current (`flush`).
 */
export class Portraits {
  private cache = new Map<string, string>();
  private wanted = new Map<string, Citizen>();
  private renderer: ThreeIsometricRenderer;

  constructor(renderer: ThreeIsometricRenderer) {
    this.renderer = renderer;
  }

  get(c: Citizen | null): string | null {
    return c ? this.cache.get(c.id) ?? null : null;
  }

  /** By citizen id. */
  byId(id: string): string | null { return this.cache.get(id) ?? null; }

  /** Render this citizen's portrait at the next flush, unless there is one. */
  request(c: Citizen): void {
    if (!this.cache.has(c.id)) this.wanted.set(c.id, c);
  }

  /** After the frame's render: draw one of those asked for (at most one a frame: each is a
   *  render and a pixel read-back), if it can be drawn now. */
  flush(): string[] {
    for (const [id, c] of this.wanted) {
      const url = this.renderer.renderPortrait(c);
      if (!url) continue;
      this.cache.set(id, url);
      this.wanted.delete(id);
      return [id];
    }
    return [];
  }

  get size(): number { return this.cache.size; }
}
