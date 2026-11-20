import { L } from '../lines';

/**
 * The items' small screen furniture (docs/rpg_plan.md section 1, Items), plain DOM:
 * - the label by the mouse: the name of what is under it, or the action when an item is in
 *   hand ("Show the letter of appointment to Mszczuj");
 * - on touch, a card over a tapped hotspot with its name and buttons (Take / Look), each 44 px;
 * - the item in hand: the mouse cursor becomes its icon, and a chip at the bottom names it
 *   with a button to put it back (touch has no cursor);
 * - the flight of an icon from where it was picked up to the satchel button;
 * - a glint now and then over the items lying near Jan, so they can be found (phones too).
 */
/** A glint every so many seconds; more often until the first thing is picked up. */
export const GLINT_EVERY = 3.2;
export const GLINT_EVERY_FIRST = 1.6;

export class ItemHud {
  readonly label: HTMLDivElement;
  readonly card: HTMLDivElement;
  readonly chip: HTMLDivElement;
  private cardName: HTMLElement;
  private cardPrimary: HTMLButtonElement;
  private cardLook: HTMLButtonElement;
  private chipImg: HTMLImageElement;
  private chipText: HTMLElement;
  private cursorFor = '';
  private glints = new Map<string, { el: HTMLDivElement; seen: number; x: number; y: number }>();
  private glintT = 0;
  private parent: HTMLElement;
  /** Flights started (checks). */
  flights = 0;
  /** Touch card buttons: the hotspot's action, Look, close. */
  onCardPrimary: (() => void) | null = null;
  onCardLook: (() => void) | null = null;
  onCardClose: (() => void) | null = null;
  onDrop: (() => void) | null = null;

  constructor(parent: HTMLElement) {
    this.parent = parent;
    const label = document.createElement('div');
    label.className = 'hot-label';
    label.style.display = 'none';
    parent.appendChild(label);
    this.label = label;

    const card = document.createElement('div');
    card.className = 'hot-card';
    card.innerHTML = `<button type="button" class="hc-close">✕</button><div class="hc-name"></div>
      <div class="hc-actions"><button type="button" class="hc-primary"></button><button type="button" class="hc-look"></button></div>`;
    card.style.display = 'none';
    parent.appendChild(card);
    this.card = card;
    this.cardName = card.querySelector('.hc-name')!;
    this.cardPrimary = card.querySelector('.hc-primary')!;
    this.cardLook = card.querySelector('.hc-look')!;
    this.cardLook.textContent = L('ui.act.look');
    const close = card.querySelector<HTMLButtonElement>('.hc-close')!;
    close.title = L('ui.act.close');
    close.setAttribute('aria-label', L('ui.act.close'));
    close.addEventListener('click', () => this.onCardClose?.());
    this.cardPrimary.addEventListener('click', () => this.onCardPrimary?.());
    this.cardLook.addEventListener('click', () => this.onCardLook?.());
    for (const ev of ['pointerdown', 'pointerup', 'click', 'touchstart', 'touchend', 'wheel', 'dblclick']) {
      card.addEventListener(ev, (e) => e.stopPropagation());
    }

    const chip = document.createElement('div');
    chip.className = 'hold-chip';
    chip.innerHTML = `<img alt="" /><span class="hold-text"></span><button type="button" class="hold-drop">✕</button>`;
    chip.style.display = 'none';
    parent.appendChild(chip);
    this.chip = chip;
    this.chipImg = chip.querySelector('img')!;
    this.chipText = chip.querySelector('.hold-text')!;
    const drop = chip.querySelector<HTMLButtonElement>('.hold-drop')!;
    drop.title = L('ui.hold.cancel');
    drop.setAttribute('aria-label', L('ui.hold.cancel'));
    drop.addEventListener('click', () => this.onDrop?.());
    for (const ev of ['pointerdown', 'pointerup', 'click', 'touchstart', 'touchend', 'dblclick']) {
      chip.addEventListener(ev, (e) => e.stopPropagation());
    }
  }

  /** The label by the mouse (null hides it). */
  setLabel(text: string | null, x = 0, y = 0): void {
    if (!text) {
      if (this.labelOn) { this.label.style.display = 'none'; this.labelOn = false; }
      return;
    }
    if (!this.labelOn) { this.label.style.display = ''; this.labelOn = true; }
    if (this.labelNow !== text) {
      this.label.textContent = text;
      this.labelNow = text;
      this.labelW = this.label.offsetWidth; // measured once per text, not every frame
    }
    // right of the pointer, or left of it near the screen's right edge
    const w = this.labelW;
    const lx = Math.round(Math.max(6, x + 16 + w > window.innerWidth - 6 ? x - 12 - w : x + 16)), ly = Math.round(y + 18);
    if (lx === this.labelX && ly === this.labelY) return;
    this.labelX = lx; this.labelY = ly;
    this.label.style.transform = `translate(${lx}px, ${ly}px)`;
  }
  private labelOn = false;
  private labelNow = '';
  private labelW = 0;
  private labelX = NaN;
  private labelY = NaN;

  get labelText(): string | null { return this.labelOn ? this.labelNow : null; }

  /** The touch card over a hotspot: its name and its primary action (Take / Look). */
  showCard(name: string, primary: string | null): void {
    this.cardName.textContent = name;
    this.cardPrimary.style.display = primary ? '' : 'none';
    if (primary) this.cardPrimary.textContent = primary;
    this.card.style.display = '';
  }

  hideCard(): void { this.card.style.display = 'none'; }
  get cardOpen(): boolean { return this.card.style.display !== 'none'; }

  /** Keep the card over the hotspot at (x, y); below it instead when above it would cover Jan
   *  (his figure from `janTop` to `janFeet` on screen at `janX`) or leave the screen. */
  placeCard(x: number, y: number, janX: number, janTop: number, janFeet: number): void {
    if (!this.cardOpen) return;
    const w = this.card.offsetWidth, h = this.card.offsetHeight;
    const half = w / 2 + 6;
    const cx = Math.min(window.innerWidth - half, Math.max(half, x));
    const top = y - 18 - h;
    const coversJan = Math.abs(janX - cx) < w / 2 + 14 && janTop < y - 18 && janFeet > top;
    const below = (coversJan || top < 70) && y + 18 + h < window.innerHeight - 8;
    this.card.style.transform = below
      ? `translate(${Math.round(cx)}px, ${Math.round(y + 18)}px) translate(-50%, 0)`
      : `translate(${Math.round(cx)}px, ${Math.round(y - 18)}px) translate(-50%, -100%)`;
  }

  /** The item in hand (null: none): the chip, and the cursor its icon (32 px). */
  setHeld(name: string | null, icon: string | null): void {
    if (!name) {
      this.chip.style.display = 'none';
      document.body.classList.remove('holding-item');
      document.body.style.cursor = '';
      this.cursorFor = '';
      return;
    }
    this.chipText.textContent = name;
    if (icon) this.chipImg.src = icon;
    this.chip.style.display = '';
    document.body.classList.add('holding-item');
    if (icon && this.cursorFor !== icon) {
      this.cursorFor = icon;
      cursorOf(icon).then((url) => {
        if (this.cursorFor === icon) document.body.style.cursor = `url(${url}) 16 16, pointer`;
      });
    }
  }

  get cursor(): string { return document.body.style.cursor; }

  /** An icon flies from a screen point to another (the satchel button), then `done`. */
  fly(icon: string | null, from: { x: number; y: number }, to: { x: number; y: number }, done: () => void): void {
    this.flights++;
    if (!icon) { done(); return; }
    const img = document.createElement('img');
    img.className = 'item-flight';
    img.src = icon;
    this.parent.appendChild(img);
    const mid = { x: (from.x + to.x) / 2, y: Math.min(from.y, to.y) - 120 };
    const at = (p: { x: number; y: number }, s: number) => `translate(${p.x}px, ${p.y}px) translate(-50%, -50%) scale(${s})`;
    const anim = img.animate([
      { transform: at(from, 0.5), opacity: 0.4 },
      { transform: at(from, 1.15), opacity: 1, offset: 0.15 },
      { transform: at(mid, 1.0), opacity: 1, offset: 0.55 },
      { transform: at(to, 0.45), opacity: 0.9 },
    ], { duration: 820, easing: 'ease-in-out' });
    anim.onfinish = () => { img.remove(); done(); };
  }

  /** Glints over the first `n` of these screen points (item hotspots near Jan, on screen), by
   *  id; one every `every` seconds (more often until the first pick-up). */
  updateGlints(points: readonly { id: string; x: number; y: number }[], n: number, dt: number, every = GLINT_EVERY): void {
    this.glintT += dt;
    const flash = this.glintT > every;
    if (flash) this.glintT = 0;
    const stamp = ++this.glintStamp;
    for (let k = 0; k < n; k++) {
      const p = points[k];
      let g = this.glints.get(p.id);
      if (!g) {
        const el = document.createElement('div');
        el.className = 'hot-glint';
        this.parent.appendChild(el);
        this.glints.set(p.id, (g = { el, seen: 0, x: NaN, y: NaN }));
      }
      g.seen = stamp;
      const x = Math.round(p.x), y = Math.round(p.y);
      if (x !== g.x || y !== g.y) {
        g.x = x; g.y = y;
        g.el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
      }
      if (flash) {
        g.el.classList.remove('on');
        void g.el.offsetWidth; // restart the animation
        g.el.classList.add('on');
      }
    }
    for (const [id, g] of this.glints) if (g.seen !== stamp) { g.el.remove(); this.glints.delete(id); }
  }
  private glintStamp = 0;
}

/** A 32 px copy of an icon for the cursor (browsers want small cursor images). */
function cursorOf(icon: string): Promise<string> {
  return new Promise((done) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = c.height = 32;
      c.getContext('2d')!.drawImage(img, 0, 0, 32, 32);
      done(c.toDataURL('image/png'));
    };
    img.onerror = () => done(icon);
    img.src = icon;
  });
}
