import { L } from '../lines';

/**
 * The satchel (docs/rpg_plan.md section 1, Items): the leather button bottom left (or I / Tab)
 * and the panel it opens. The selected item turns slowly in 3D (the canvas of item-views.ts)
 * with Jan's description beside it; below, every item as a tile with its icon. Buttons: Use
 * (the cursor becomes the item: then click a person or a thing in the town, or another tile
 * to put the two together) and Look (Jan's closer look, story/items.ink examine); in a
 * conversation's "Show him something..." it is Show and Back instead. Dragging one tile onto
 * another puts them together (mouse or finger). Every target is 44 px or more on touch.
 * Plain DOM; every label from story/lines.en.json (L). The panel only shows what it is told;
 * src/game/items-play.ts runs it.
 */
export type SatchelMode = 'browse' | 'show';
export interface SatchelTile { id: string; name: string; icon: string | null }

/** A drag starts after this many pixels of movement. */
const DRAG_PX = 8;

export class SatchelPanel {
  readonly button: HTMLButtonElement;
  readonly el: HTMLDivElement;
  private viewBox: HTMLElement;
  private nameEl: HTMLElement;
  private descEl: HTMLElement;
  private grid: HTMLElement;
  private primary: HTMLButtonElement;
  private secondary: HTMLButtonElement;
  private hintEl: HTMLElement;
  private mode: SatchelMode = 'browse';
  private selected: string | null = null;
  private tiles: SatchelTile[] = [];
  private held: string | null = null;
  private drag: { id: string; x0: number; y0: number; ghost: HTMLImageElement | null; pointer: number } | null = null;
  private remarkShown = false;

  onToggle: (() => void) | null = null;
  onClose: (() => void) | null = null;
  onSelect: ((id: string) => void) | null = null;
  /** Use (browse) or Show (show mode). */
  onPrimary: ((id: string) => void) | null = null;
  /** Look (browse) or Back (show mode). */
  onSecondary: ((id: string | null) => void) | null = null;
  /** A tile tapped while an item is in hand, or one dragged onto another. */
  onCombine: ((a: string, b: string) => void) | null = null;

  constructor(parent: HTMLElement, view: HTMLCanvasElement) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'satchel-btn';
    b.title = L('ui.satchel.open');
    b.setAttribute('aria-label', L('ui.satchel.open'));
    // a leather scribe's satchel: body, flap, buckle strap, shoulder strap
    b.innerHTML = `<svg viewBox="0 0 48 48" aria-hidden="true">
      <path d="M12 16 Q24 4 36 16" fill="none" stroke="#c5a059" stroke-width="2.4"/>
      <rect x="7" y="16" width="34" height="25" rx="4" fill="#6b4426" stroke="#c5a059" stroke-width="1.6"/>
      <path d="M7 19 Q24 30 41 19 L41 17 Q24 14 7 17 Z" fill="#8a5a32" stroke="#c5a059" stroke-width="1.2"/>
      <rect x="21.5" y="22" width="5" height="9" rx="1" fill="#d9b56a"/>
    </svg>`;
    b.addEventListener('click', (e) => { e.stopPropagation(); this.onToggle?.(); });
    for (const ev of ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'dblclick']) b.addEventListener(ev, (e) => e.stopPropagation());
    parent.appendChild(b);
    this.button = b;

    const el = document.createElement('div');
    el.className = 'satchel';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', L('ui.satchel.title'));
    el.innerHTML = `
      <div class="sat-head"><span class="sat-title"></span><button type="button" class="sat-close">✕</button></div>
      <div class="sat-main">
        <div class="sat-view"></div>
        <div class="sat-info"><div class="sat-name"></div><div class="sat-desc" aria-live="polite"></div></div>
      </div>
      <div class="sat-grid" role="listbox"></div>
      <div class="sat-actions"><button type="button" class="sat-primary"></button><button type="button" class="sat-secondary"></button></div>
      <div class="sat-hint"></div>`;
    parent.appendChild(el);
    this.el = el;
    el.querySelector('.sat-title')!.textContent = L('ui.satchel.title');
    const close = el.querySelector<HTMLButtonElement>('.sat-close')!;
    close.title = L('ui.satchel.close');
    close.setAttribute('aria-label', L('ui.satchel.close'));
    close.addEventListener('click', () => this.onClose?.());
    this.viewBox = el.querySelector('.sat-view')!;
    this.viewBox.appendChild(view);
    this.nameEl = el.querySelector('.sat-name')!;
    this.descEl = el.querySelector('.sat-desc')!;
    this.grid = el.querySelector('.sat-grid')!;
    this.primary = el.querySelector('.sat-primary')!;
    this.secondary = el.querySelector('.sat-secondary')!;
    this.hintEl = el.querySelector('.sat-hint')!;
    this.primary.addEventListener('click', () => { if (this.selected) this.onPrimary?.(this.selected); });
    this.secondary.addEventListener('click', () => this.onSecondary?.(this.selected));
    // Clicks and taps on the panel are not on the town.
    for (const ev of ['pointerdown', 'pointerup', 'click', 'touchstart', 'touchend', 'wheel', 'dblclick', 'contextmenu']) {
      el.addEventListener(ev, (e) => e.stopPropagation(), { passive: ev !== 'contextmenu' });
    }
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    this.grid.addEventListener('pointerdown', (e) => this.down(e));
    // captured: the panel stops pointer events from reaching the town (and the window)
    window.addEventListener('pointermove', (e) => this.move(e), true);
    window.addEventListener('pointerup', (e) => this.up(e), true);
    window.addEventListener('pointercancel', () => this.endDrag(), true);
    this.hide();
  }

  get open(): boolean { return this.el.classList.contains('open'); }
  get showMode(): boolean { return this.open && this.mode === 'show'; }
  get selectedId(): string | null { return this.selected; }

  show(mode: SatchelMode, hint: string): void {
    this.mode = mode;
    this.el.classList.add('open');
    this.el.classList.toggle('showing', mode === 'show');
    this.primary.textContent = L(mode === 'show' ? 'ui.satchel.show' : 'ui.satchel.use');
    this.secondary.textContent = L(mode === 'show' ? 'ui.satchel.cancel' : 'ui.satchel.look');
    this.hintEl.textContent = mode === 'show' ? L('ui.satchel.pick') : hint;
    document.body.classList.add('in-satchel');
  }

  hide(): void {
    this.el.classList.remove('open');
    document.body.classList.remove('in-satchel');
    this.endDrag();
    this.remarkShown = false;
  }

  /** The tiles (in the satchel's order), the item in hand (marked), the one selected. */
  setTiles(tiles: SatchelTile[], held: string | null): void {
    this.tiles = tiles;
    this.held = held;
    this.grid.replaceChildren(...tiles.map((t) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'sat-tile';
      b.dataset.id = t.id;
      b.title = t.name;
      b.setAttribute('aria-label', t.name);
      b.setAttribute('role', 'option');
      if (t.icon) {
        const img = document.createElement('img');
        img.src = t.icon;
        img.alt = '';
        img.draggable = false;
        b.appendChild(img);
      }
      b.classList.toggle('held', t.id === held);
      return b;
    }));
    if (!tiles.length) {
      const p = document.createElement('div');
      p.className = 'sat-empty';
      p.textContent = L('ui.satchel.empty');
      this.grid.appendChild(p);
    }
    this.markSelected();
  }

  /** The item shown in the view: its name and description; the tile marked. */
  select(id: string | null, name: string, desc: string): void {
    this.selected = id;
    this.nameEl.textContent = name;
    if (!this.remarkShown) this.descEl.textContent = desc;
    this.primary.disabled = !id;
    this.secondary.disabled = this.mode === 'browse' && !id;
    this.markSelected();
  }

  /** One of Jan's remarks in place of the description (null: the description again). */
  remark(text: string | null, desc: string): void {
    this.remarkShown = text !== null;
    this.descEl.textContent = text ?? desc;
    this.descEl.classList.toggle('remark', text !== null);
  }

  private markSelected(): void {
    for (const b of this.grid.querySelectorAll<HTMLElement>('.sat-tile')) {
      const on = b.dataset.id === this.selected;
      b.classList.toggle('selected', on);
      b.setAttribute('aria-selected', String(on));
    }
  }

  /** A short bump of the button (something went in). */
  bump(): void {
    this.button.classList.remove('bump');
    void this.button.offsetWidth;
    this.button.classList.add('bump');
  }

  /** The button's middle on screen (the flight's end). */
  buttonCentre(): { x: number; y: number } {
    const r = this.button.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }

  /** A tile's middle on screen (tests drag it). */
  tileCentre(id: string): { x: number; y: number } | null {
    const t = this.grid.querySelector<HTMLElement>(`.sat-tile[data-id="${id}"]`);
    if (!t) return null;
    const r = t.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }

  // ---------------------------------------------------------------- tiles: tap and drag

  private tileAt(x: number, y: number): string | null {
    const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('.sat-tile');
    return el && this.grid.contains(el) ? el.dataset.id ?? null : null;
  }

  private down(e: PointerEvent): void {
    const id = (e.target as HTMLElement).closest<HTMLElement>('.sat-tile')?.dataset.id;
    if (!id || (e.pointerType === 'mouse' && e.button !== 0)) return;
    this.drag = { id, x0: e.clientX, y0: e.clientY, ghost: null, pointer: e.pointerId };
  }

  private move(e: PointerEvent): void {
    const d = this.drag;
    if (!d || e.pointerId !== d.pointer) return;
    if (!d.ghost) {
      if (Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < DRAG_PX || this.mode === 'show') return;
      const icon = this.tiles.find((t) => t.id === d.id)?.icon;
      const g = document.createElement('img');
      g.className = 'sat-ghost';
      if (icon) g.src = icon;
      document.body.appendChild(g);
      d.ghost = g;
    }
    d.ghost.style.transform = `translate(${e.clientX}px, ${e.clientY}px) translate(-50%, -50%)`;
    const over = this.tileAt(e.clientX, e.clientY);
    for (const b of this.grid.querySelectorAll<HTMLElement>('.sat-tile')) b.classList.toggle('drop', b.dataset.id === over && over !== d.id);
  }

  private up(e: PointerEvent): void {
    const d = this.drag;
    if (!d || e.pointerId !== d.pointer) return;
    const dragged = !!d.ghost;
    this.endDrag();
    if (dragged) {
      const over = this.tileAt(e.clientX, e.clientY);
      if (over && over !== d.id) this.onCombine?.(d.id, over);
      return;
    }
    // a tap: with something in hand, put the two together; else select it
    if (this.held && this.held !== d.id && this.mode === 'browse') this.onCombine?.(this.held, d.id);
    else this.onSelect?.(d.id);
  }

  private endDrag(): void {
    this.drag?.ghost?.remove();
    this.drag = null;
    for (const b of this.grid.querySelectorAll<HTMLElement>('.sat-tile.drop')) b.classList.remove('drop');
  }
}
