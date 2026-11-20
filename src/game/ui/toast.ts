import type { Citizen } from '../../types';
import type { ThreeIsometricRenderer } from '../../engine/three-renderer';

/** Seconds a toast stays (then fades over the last 0.6 s). */
const SHOW = 4.5;

/**
 * A short message above Jan's head (the gate watch, later hints): plain DOM, one at a time,
 * kept over him each frame while shown.
 */
export class Toast {
  readonly el: HTMLDivElement;
  private left = 0;
  private who: Citizen;

  constructor(who: Citizen, parent: HTMLElement = document.body) {
    this.who = who;
    const el = document.createElement('div');
    el.className = 'jan-toast';
    el.style.display = 'none';
    parent.appendChild(el);
    this.el = el;
  }

  show(text: string): void {
    this.el.textContent = text;
    this.el.style.display = '';
    this.el.style.opacity = '1';
    this.left = SHOW;
  }

  get text(): string | null { return this.left > 0 ? this.el.textContent : null; }

  update(renderer: ThreeIsometricRenderer, dt: number): void {
    if (this.left <= 0) return;
    this.left -= dt;
    if (this.left <= 0) { this.el.style.display = 'none'; return; }
    const c = this.who;
    const p = renderer.worldToScreen(c.currentX ?? 0, (c.y ?? 0) + 2.4, c.currentZ ?? 0);
    this.el.style.opacity = String(Math.min(1, this.left / 0.6));
    // kept on screen when he stands near its edge (a narrow phone)
    const half = this.el.offsetWidth / 2 + 6;
    const x = Math.min(window.innerWidth - half, Math.max(half, p.x));
    this.el.style.transform = `translate(${Math.round(x)}px, ${Math.round(p.y)}px) translate(-50%, -100%)`;
  }
}
