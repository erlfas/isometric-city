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
const GLINT_EVERY = 3.2;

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
  private glints = new Map<string, HTMLDivElement>();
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
    if (!text) { if (this.label.style.display !== 'none') this.label.style.display = 'none'; return; }
    if (this.label.textContent !== text) this.label.textContent = text;
    this.label.style.display = '';
    // right of the pointer, or left of it near the screen's right edge
    const w = this.label.offsetWidth;
    const lx = x + 16 + w > window.innerWidth - 6 ? x - 12 - w : x + 16;
    this.label.style.transform = `translate(${Math.round(Math.max(6, lx))}px, ${Math.round(y + 18)}px)`;
  }

  get labelText(): string | null { return this.label.style.display === 'none' ? null : this.label.textContent; }

  /** The touch card over a hotspot: its name and its primary action (Take / Look). */
  showCard(name: string, primary: string | null): void {
    this.cardName.textContent = name;
    this.cardPrimary.style.display = primary ? '' : 'none';
    if (primary) this.cardPrimary.textContent = primary;
    this.card.style.display = '';
  }

  hideCard(): void { this.card.style.display = 'none'; }
  get cardOpen(): boolean { return this.card.style.display !== 'none'; }

  placeCard(x: number, y: number): void {
    if (!this.cardOpen) return;
    const half = this.card.offsetWidth / 2 + 6;
    const cx = Math.min(window.innerWidth - half, Math.max(half, x));
    this.card.style.transform = `translate(${Math.round(cx)}px, ${Math.round(y - 18)}px) translate(-50%, -100%)`;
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

  /** Glints over these screen points (item hotspots near Jan, on screen), by id. */
  updateGlints(points: { id: string; x: number; y: number }[], dt: number): void {
    this.glintT += dt;
    const flash = this.glintT > GLINT_EVERY;
    if (flash) this.glintT = 0;
    const seen = new Set<string>();
    for (const p of points) {
      seen.add(p.id);
      let g = this.glints.get(p.id);
      if (!g) {
        g = document.createElement('div');
        g.className = 'hot-glint';
        this.parent.appendChild(g);
        this.glints.set(p.id, g);
      }
      g.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px) translate(-50%, -50%)`;
      if (flash) {
        g.classList.remove('on');
        void g.offsetWidth;
        g.classList.add('on');
      }
    }
    for (const [id, g] of this.glints) if (!seen.has(id)) { g.remove(); this.glints.delete(id); }
  }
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
