import type { Citizen } from '../../types';
import type { ThreeIsometricRenderer } from '../../engine/three-renderer';

/**
 * The small card over a tapped citizen: name, trade and "Talk". It never shows needs or
 * schedule (docs/rpg_plan.md §1). Plain DOM, kept over the citizen's head each frame.
 */
export class CitizenCard {
  readonly el: HTMLDivElement;
  private nameEl: HTMLElement;
  private tradeEl: HTMLElement;
  private shown: Citizen | null = null;
  /** "Talk" pressed (M2 starts the conversation). */
  onTalk: ((c: Citizen) => void) | null = null;

  constructor(parent: HTMLElement = document.body) {
    const el = document.createElement('div');
    el.className = 'citizen-card';
    el.innerHTML = `
      <button class="cc-close" title="Close">✕</button>
      <div class="cc-name"></div>
      <div class="cc-trade"></div>
      <button class="cc-talk">Talk</button>`;
    el.style.display = 'none';
    parent.appendChild(el);
    this.el = el;
    this.nameEl = el.querySelector('.cc-name')!;
    this.tradeEl = el.querySelector('.cc-trade')!;
    el.querySelector('.cc-close')!.addEventListener('click', () => this.hide());
    el.querySelector('.cc-talk')!.addEventListener('click', () => {
      const c = this.shown;
      if (c) this.onTalk?.(c);
    });
    // Taps on the card are not taps on the town.
    for (const ev of ['pointerdown', 'pointerup', 'click', 'touchstart', 'touchend', 'wheel']) {
      el.addEventListener(ev, (e) => e.stopPropagation());
    }
  }

  get citizen(): Citizen | null { return this.shown; }

  show(c: Citizen): void {
    this.shown = c;
    this.nameEl.textContent = c.name;
    this.tradeEl.textContent = tradeLabel(c);
    this.el.style.display = '';
  }

  hide(): void {
    this.shown = null;
    this.el.style.display = 'none';
  }

  /** Per frame: over the citizen's head; hidden while they are indoors. */
  update(renderer: ThreeIsometricRenderer): void {
    const c = this.shown;
    if (!c) return;
    if (c.hidden) { this.el.style.visibility = 'hidden'; return; }
    const p = renderer.worldToScreen(c.currentX ?? 0, (c.y ?? 0) + 2.1, c.currentZ ?? 0);
    this.el.style.visibility = '';
    this.el.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px) translate(-50%, -100%)`;
  }
}

/** The trade as the plan names it, capitalised. */
function tradeLabel(c: Citizen): string {
  const t = c.trade || 'Townsman';
  return t.charAt(0).toUpperCase() + t.slice(1);
}
