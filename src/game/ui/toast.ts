import type { Citizen } from '../../types';
import type { ThreeIsometricRenderer } from '../../engine/three-renderer';

/** Seconds a toast stays (then fades over the last 0.6 s). */
const SHOW = 4.5;

/**
 * A short message above Jan's head (the gate watch, hints, why a talk cannot start), or over
 * someone else (the warden calling after him), or under Jan's feet (his first thought, which
 * must not hide the wagon behind him): plain DOM, one at a time, kept in place each frame.
 */
export class Toast {
  readonly el: HTMLDivElement;
  private left = 0;
  private jan: Citizen;
  private who: Citizen;
  private below = false;

  constructor(jan: Citizen, parent: HTMLElement = document.body) {
    this.jan = jan;
    this.who = jan;
    const el = document.createElement('div');
    el.className = 'jan-toast';
    el.style.display = 'none';
    parent.appendChild(el);
    this.el = el;
  }

  /** `hold` (s): no other toast replaces this one for that long (a hint must be read); one
   *  that comes meanwhile is shown after it (the latest only). */
  show(text: string, opts: { who?: Citizen; below?: boolean; hold?: number } = {}): void {
    if (this.held > 0 && this.left > 0) { this.next = { text, opts }; return; }
    this.who = opts.who ?? this.jan;
    this.below = !!opts.below;
    this.el.textContent = text;
    this.el.style.display = '';
    this.el.style.opacity = '1';
    this.held = opts.hold ?? 0;
    this.left = Math.max(SHOW, this.held + 0.6);
  }
  private held = 0;
  private next: { text: string; opts: { who?: Citizen; below?: boolean; hold?: number } } | null = null;

  get text(): string | null { return this.left > 0 ? this.el.textContent : null; }

  /** Seconds since the last toast went (0 while one shows). */
  get quietFor(): number { return this.left > 0 ? 0 : this.quiet; }
  private quiet = Infinity;

  /** Gone now (something else is shown where it stands: a hotspot's card). */
  hide(): void {
    if (this.left > 0) this.quiet = 0;
    this.left = 0;
    this.held = 0;
    this.next = null;
    this.el.style.display = 'none';
  }

  /** `lift` (px): something else shows over Jan's head (his remark): a toast over him goes
   *  above it instead of on it. */
  update(renderer: ThreeIsometricRenderer, dt: number, lift = 0): void {
    if (this.held > 0) {
      this.held -= dt;
      if (this.held <= 0 && this.next) { const n = this.next; this.next = null; this.show(n.text, n.opts); }
    }
    if (this.left <= 0) { this.quiet += dt; return; }
    this.left -= dt;
    if (this.left <= 0) { this.el.style.display = 'none'; this.quiet = 0; return; }
    const c = this.who;
    const p = renderer.worldToScreen(c.currentX ?? 0, (c.y ?? 0) + (this.below ? -0.15 : 2.4), c.currentZ ?? 0);
    this.el.style.opacity = String(Math.min(1, this.left / 0.6));
    // kept on screen when they stand near its edge (a narrow phone)
    const half = this.el.offsetWidth / 2 + 6;
    const x = Math.min(window.innerWidth - half, Math.max(half, p.x));
    const up = this.below ? '0%' : '-100%';
    const y = this.below || this.who !== this.jan ? p.y : p.y - lift;
    this.el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, ${up})`;
  }
}
