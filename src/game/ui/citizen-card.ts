import type { Citizen } from '../../types';
import type { ThreeIsometricRenderer } from '../../engine/three-renderer';
import { L } from '../lines';

/**
 * The small card over a tapped citizen: name, trade and "Talk". It never shows needs or
 * schedule (docs/rpg_plan.md §1). Plain DOM, kept over the citizen's head each frame. Talk
 * is greyed out (with the reason as its tooltip) while they cannot stop to talk: `talkable`.
 */
export class CitizenCard {
  readonly el: HTMLDivElement;
  private nameEl: HTMLElement;
  private tradeEl: HTMLElement;
  private talkBtn: HTMLButtonElement;
  private shown: Citizen | null = null;
  /** "Talk" pressed (src/game/conversation.ts starts the conversation). */
  onTalk: ((c: Citizen) => void) | null = null;
  /** Null if they can talk now; else a line id saying why not (the button's tooltip). */
  talkable: ((c: Citizen) => string | null) | null = null;

  constructor(parent: HTMLElement = document.body) {
    const el = document.createElement('div');
    el.className = 'citizen-card';
    el.innerHTML = `
      <button type="button" class="cc-close">✕</button>
      <div class="cc-name"></div>
      <div class="cc-trade"></div>
      <button type="button" class="cc-talk"></button>`;
    el.style.display = 'none';
    parent.appendChild(el);
    this.el = el;
    this.nameEl = el.querySelector('.cc-name')!;
    this.tradeEl = el.querySelector('.cc-trade')!;
    this.talkBtn = el.querySelector('.cc-talk')!;
    this.talkBtn.textContent = L('ui.card.talk');
    const close = el.querySelector<HTMLButtonElement>('.cc-close')!;
    close.title = L('ui.card.close');
    close.setAttribute('aria-label', L('ui.card.close'));
    close.addEventListener('click', () => this.hide());
    this.talkBtn.addEventListener('click', () => {
      const c = this.shown;
      if (c && !this.talkBtn.disabled) this.onTalk?.(c);
    });
    // Taps on the card are not taps on the town.
    for (const ev of ['pointerdown', 'pointerup', 'click', 'touchstart', 'touchend', 'wheel', 'dblclick']) {
      el.addEventListener(ev, (e) => e.stopPropagation());
    }
  }

  get citizen(): Citizen | null { return this.shown; }

  show(c: Citizen): void {
    this.shown = c;
    this.nameEl.textContent = c.name;
    this.tradeEl.textContent = tradeLabel(c);
    this.el.style.display = '';
    this.refreshTalk();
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
    this.refreshTalk();
    const p = renderer.worldToScreen(c.currentX ?? 0, (c.y ?? 0) + 2.1, c.currentZ ?? 0);
    this.el.style.visibility = '';
    this.el.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px) translate(-50%, -100%)`;
  }

  private refreshTalk(): void {
    const c = this.shown;
    const why = c && this.talkable ? this.talkable(c) : null;
    const off = !!why;
    if (this.talkBtn.disabled !== off) this.talkBtn.disabled = off;
    const tip = why ? L(why) : '';
    if (this.talkBtn.title !== tip) this.talkBtn.title = tip;
  }
}

/** The trade as the plan names it (or the story's cast shows it), capitalised (or the generic one). */
export function tradeLabel(c: Citizen): string {
  const t = c.tradeShown || c.trade || L('ui.trade.default');
  return t.charAt(0).toUpperCase() + t.slice(1);
}
