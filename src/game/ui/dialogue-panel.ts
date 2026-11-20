import { L } from '../lines';

/**
 * The conversation panel at the bottom of the screen (docs/rpg_plan.md section 1): a portrait
 * slot (the speaker's, Jan's while he chooses), the speaker's name and trade, the line, the
 * numbered choices (buttons: click, tap or keys 1-9), and a controls hint under them. A click
 * or tap on the panel (not on a choice) goes on to the next line; the close button ends the
 * conversation like Esc; the "..." button (or the up arrow) shows the last lines said (the
 * backlog). Plain DOM, styled like the citizen card (style.css `.dlg`). Every label comes from
 * story/lines.en.json (L).
 *
 * The panel only shows what it is given; src/game/conversation.ts runs the conversation.
 * Also owns the dimming of the town around the pair (`.dlg-dim`, a vignette centred on them).
 */
export interface PanelChoice { n: number; text: string }
export interface BacklogEntry { name: string; text: string }

/** A click on a choice this soon after the choices appeared is the tail of a double-click (ms). */
const CHOICE_GUARD_MS = 280;

export class DialoguePanel {
  readonly el: HTMLDivElement;
  readonly dim: HTMLDivElement;
  private img: HTMLImageElement;
  private initial: HTMLElement;
  private nameEl: HTMLElement;
  private tradeEl: HTMLElement;
  private textEl: HTMLElement;
  private choicesEl: HTMLElement;
  private hintEl: HTMLElement;
  private nextEl: HTMLElement;
  private logEl: HTMLElement;
  private backBtn: HTMLButtonElement;
  private hasChoices = false;
  private choicesAt = 0;
  private height = 0;
  private focusWas: Element | null = null;

  onAdvance: (() => void) | null = null;
  onChoose: ((n: number) => void) | null = null;
  onClose: (() => void) | null = null;
  /** The backlog button: show / hide the last lines. */
  onBacklog: (() => void) | null = null;

  constructor(parent: HTMLElement = document.body) {
    const dim = document.createElement('div');
    dim.className = 'dlg-dim';
    parent.appendChild(dim);
    this.dim = dim;

    const el = document.createElement('div');
    el.className = 'dlg';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', L('ui.dlg.label'));
    el.tabIndex = -1;
    el.innerHTML = `
      <div class="dlg-portrait"><img alt="" /><span class="dlg-initial"></span></div>
      <div class="dlg-body">
        <div class="dlg-who"><span class="dlg-name"></span><span class="dlg-trade"></span></div>
        <div class="dlg-log"></div>
        <div class="dlg-text" aria-live="polite"></div>
        <div class="dlg-choices" role="group"></div>
        <div class="dlg-hint"></div>
      </div>
      <button type="button" class="dlg-close">✕</button>
      <button type="button" class="dlg-back">…</button>
      <div class="dlg-next" aria-hidden="true">▸</div>`;
    parent.appendChild(el);
    this.el = el;
    this.img = el.querySelector('.dlg-portrait img')!;
    this.initial = el.querySelector('.dlg-initial')!;
    this.nameEl = el.querySelector('.dlg-name')!;
    this.tradeEl = el.querySelector('.dlg-trade')!;
    this.textEl = el.querySelector('.dlg-text')!;
    this.choicesEl = el.querySelector('.dlg-choices')!;
    this.hintEl = el.querySelector('.dlg-hint')!;
    this.nextEl = el.querySelector('.dlg-next')!;
    this.logEl = el.querySelector('.dlg-log')!;
    this.backBtn = el.querySelector('.dlg-back')!;
    const close = el.querySelector<HTMLButtonElement>('.dlg-close')!;
    close.title = L('ui.dlg.close');
    close.setAttribute('aria-label', L('ui.dlg.close'));
    this.backBtn.title = L('ui.dlg.backlog');
    this.backBtn.setAttribute('aria-label', L('ui.dlg.backlog'));
    close.addEventListener('click', (e) => { e.stopPropagation(); this.onClose?.(); });
    this.backBtn.addEventListener('click', (e) => { e.stopPropagation(); this.onBacklog?.(); });
    this.choicesEl.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('button');
      e.stopPropagation();
      if (performance.now() - this.choicesAt < CHOICE_GUARD_MS) return;
      if (b?.dataset.n) this.onChoose?.(Number(b.dataset.n));
    });
    el.addEventListener('click', () => {
      if (this.backlogOpen) { this.onBacklog?.(); return; }
      if (!this.hasChoices) this.onAdvance?.();
    });
    // Taps on the panel are not taps on the town (walking Jan, cards).
    for (const ev of ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'wheel', 'mousedown', 'dblclick']) {
      el.addEventListener(ev, (e) => e.stopPropagation(), { passive: true });
    }
    // The camera frames the pair above the panel: its height, kept by an observer (not read per frame).
    const measure = () => { this.height = this.el.offsetHeight || 0; };
    if (typeof ResizeObserver === 'function') new ResizeObserver(measure).observe(el);
    window.addEventListener('resize', measure);
    this.hide();
  }

  get visible(): boolean { return this.el.classList.contains('open'); }

  show(): void {
    this.el.classList.add('open');
    this.dim.classList.add('open');
    this.height = this.el.offsetHeight || 0;
    // keyboard focus on the panel while it is open; back where it was on close
    this.focusWas = document.activeElement;
    this.el.focus({ preventScroll: true });
  }

  hide(): void {
    this.el.classList.remove('open');
    this.dim.classList.remove('open');
    this.setChoices([]);
    this.setBacklog(null);
    if (this.focusWas instanceof HTMLElement && document.activeElement && this.el.contains(document.activeElement)) {
      this.focusWas.focus({ preventScroll: true });
    }
    this.focusWas = null;
  }

  /** Who is speaking: name, trade and portrait (a data URL, or null for their initial). */
  setSpeaker(name: string, trade: string, portrait: string | null): void {
    this.nameEl.textContent = name;
    this.tradeEl.textContent = trade;
    this.setPortrait(portrait, name);
  }

  setPortrait(portrait: string | null, name: string): void {
    if (portrait) {
      if (this.img.src !== portrait) this.img.src = portrait;
      this.img.style.display = '';
      this.initial.textContent = '';
    } else {
      this.img.style.display = 'none';
      this.initial.textContent = name.charAt(0);
    }
  }

  setText(text: string): void {
    this.textEl.textContent = text;
    // the line comes in like a turned page
    this.textEl.classList.remove('turn');
    void this.textEl.offsetWidth;
    this.textEl.classList.add('turn');
  }

  setChoices(choices: PanelChoice[]): void {
    this.hasChoices = choices.length > 0;
    this.choicesAt = performance.now();
    this.choicesEl.replaceChildren(...choices.map((c) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.n = String(c.n);
      const num = document.createElement('span');
      num.className = 'dlg-num';
      num.textContent = `${c.n}.`;
      const t = document.createElement('span');
      t.className = 'dlg-choice';
      t.textContent = c.text;
      b.append(num, t);
      return b;
    }));
    this.el.classList.toggle('choosing', this.hasChoices);
  }

  setHint(text: string | null): void {
    this.hintEl.textContent = text ?? '';
    this.hintEl.style.display = text ? '' : 'none';
  }

  /** The "go on" mark: shown while a line waits for a click, tap or Space (no choices). */
  setWaiting(on: boolean): void {
    this.nextEl.style.visibility = on && !this.hasChoices ? 'visible' : 'hidden';
  }

  /** The backlog: the last lines of this conversation (oldest first), or null to close it. */
  setBacklog(entries: BacklogEntry[] | null): void {
    const on = !!entries;
    this.el.classList.toggle('backlog', on);
    this.logEl.replaceChildren(...(entries ?? []).map((e) => {
      const p = document.createElement('p');
      const n = document.createElement('span');
      n.className = 'dlg-log-name';
      n.textContent = e.name;
      p.append(n, document.createTextNode(e.text));
      return p;
    }));
    if (on) this.logEl.scrollTop = this.logEl.scrollHeight;
  }

  get backlogOpen(): boolean { return this.el.classList.contains('backlog'); }

  /** The backlog button only once there is something to look back on. */
  setBacklogAvailable(on: boolean): void {
    this.backBtn.style.visibility = on ? 'visible' : 'hidden';
  }

  /** Centre of the dimming vignette (screen px): the pair being framed. */
  setFocus(x: number, y: number): void {
    this.dim.style.setProperty('--fx', `${Math.round(x)}px`);
    this.dim.style.setProperty('--fy', `${Math.round(y)}px`);
  }

  /** Panel height as a fraction of the window (the camera frames the pair above it). */
  heightFraction(): number {
    return Math.min(0.6, this.height / Math.max(1, window.innerHeight));
  }
}
