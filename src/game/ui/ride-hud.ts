import { L } from '../lines';

/**
 * The riding bar (src/game/riding.ts), shown while Jan is in the saddle: get down, slower,
 * the gait now, faster. On a phone these are the riding controls (with a tap on the horse to
 * mount, a tap on Jan to get down and a double-tap to ride one gait faster); with a keyboard
 * they mirror M, Ctrl and Shift.
 */
const GAITS = ['ride.gait.walk', 'ride.gait.trot', 'ride.gait.canter'] as const;

export class RideHud {
  readonly el: HTMLDivElement;
  onDown: (() => void) | null = null;
  onSlower: (() => void) | null = null;
  onFaster: (() => void) | null = null;
  private gaitEl: HTMLSpanElement;
  private slower: HTMLButtonElement;
  private faster: HTMLButtonElement;

  constructor(parent: HTMLElement) {
    const el = document.createElement('div');
    el.className = 'ride-hud';
    el.setAttribute('role', 'group');
    el.setAttribute('aria-label', L('ride.hud'));
    const mk = (cls: string, label: string, text: string, fn: () => void) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = cls;
      b.setAttribute('aria-label', L(label));
      b.title = L(label);
      b.textContent = text;
      b.addEventListener('click', (e) => { e.stopPropagation(); fn(); });
      b.addEventListener('pointerdown', (e) => e.stopPropagation());
      el.appendChild(b);
      return b;
    };
    mk('ride-down', 'ride.btn.down', L('ride.btn.down'), () => this.onDown?.());
    this.slower = mk('ride-slower', 'ride.btn.slower', '−', () => this.onSlower?.());
    this.gaitEl = document.createElement('span');
    this.gaitEl.className = 'ride-gait';
    this.gaitEl.setAttribute('aria-live', 'polite');
    el.appendChild(this.gaitEl);
    this.faster = mk('ride-faster', 'ride.btn.faster', '+', () => this.onFaster?.());
    parent.appendChild(el);
    this.el = el;
  }

  show(on: boolean): void { this.el.classList.toggle('open', on); }

  get shown(): boolean { return this.el.classList.contains('open'); }

  setGait(g: number): void {
    this.gaitEl.textContent = L(GAITS[Math.max(0, Math.min(2, g))]);
    this.slower.disabled = g <= 0;
    this.faster.disabled = g >= 2;
  }

  /** Middle of a button on screen (checks): 'down' | 'slower' | 'faster'. */
  centre(which: 'down' | 'slower' | 'faster'): { x: number; y: number; w: number; h: number } | null {
    const b = this.el.querySelector<HTMLElement>(`.ride-${which}`);
    if (!b) return null;
    const r = b.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
  }
}
