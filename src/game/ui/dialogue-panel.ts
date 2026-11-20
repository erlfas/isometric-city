/**
 * The conversation panel at the bottom of the screen (docs/rpg_plan.md section 1): a portrait
 * slot (the speaker's, Jan's while he chooses), the speaker's name and trade, the line, the
 * numbered choices (click, tap or keys 1-9), and a controls hint under them. A click or tap
 * on the panel (not on a choice) goes on to the next line; the close button ends the
 * conversation like Esc. Plain DOM, styled like the citizen card (style.css `.dlg`).
 *
 * The panel only shows what it is given; src/game/conversation.ts runs the conversation.
 * Also owns the dimming of the town around the pair (`.dlg-dim`, a vignette centred on them).
 */
export interface PanelChoice { n: number; text: string }

export class DialoguePanel {
  readonly el: HTMLDivElement;
  readonly dim: HTMLDivElement;
  private img: HTMLImageElement;
  private initial: HTMLElement;
  private nameEl: HTMLElement;
  private tradeEl: HTMLElement;
  private textEl: HTMLElement;
  private choicesEl: HTMLOListElement;
  private hintEl: HTMLElement;
  private nextEl: HTMLElement;
  private hasChoices = false;

  onAdvance: (() => void) | null = null;
  onChoose: ((n: number) => void) | null = null;
  onClose: (() => void) | null = null;

  constructor(parent: HTMLElement = document.body) {
    const dim = document.createElement('div');
    dim.className = 'dlg-dim';
    parent.appendChild(dim);
    this.dim = dim;

    const el = document.createElement('div');
    el.className = 'dlg';
    el.setAttribute('role', 'dialog');
    el.innerHTML = `
      <div class="dlg-portrait"><img alt="" /><span class="dlg-initial"></span></div>
      <div class="dlg-body">
        <div class="dlg-who"><span class="dlg-name"></span><span class="dlg-trade"></span></div>
        <div class="dlg-text"></div>
        <ol class="dlg-choices"></ol>
        <div class="dlg-hint"></div>
      </div>
      <button class="dlg-close" title="End the conversation (Esc)">✕</button>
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
    el.querySelector('.dlg-close')!.addEventListener('click', (e) => { e.stopPropagation(); this.onClose?.(); });
    this.choicesEl.addEventListener('click', (e) => {
      const li = (e.target as HTMLElement).closest('li');
      e.stopPropagation();
      if (li?.dataset.n) this.onChoose?.(Number(li.dataset.n));
    });
    el.addEventListener('click', () => { if (!this.hasChoices) this.onAdvance?.(); });
    // Taps on the panel are not taps on the town (walking Jan, cards).
    for (const ev of ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'wheel', 'mousedown']) {
      el.addEventListener(ev, (e) => e.stopPropagation(), { passive: true });
    }
    this.hide();
  }

  get visible(): boolean { return this.el.classList.contains('open'); }

  show(): void {
    this.el.classList.add('open');
    this.dim.classList.add('open');
  }

  hide(): void {
    this.el.classList.remove('open');
    this.dim.classList.remove('open');
    this.setChoices([]);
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
    this.choicesEl.replaceChildren(...choices.map((c) => {
      const li = document.createElement('li');
      li.dataset.n = String(c.n);
      li.innerHTML = '<span class="dlg-num"></span><span class="dlg-choice"></span>';
      li.querySelector('.dlg-num')!.textContent = `${c.n}.`;
      li.querySelector('.dlg-choice')!.textContent = c.text;
      return li;
    }));
    this.el.classList.toggle('choosing', this.hasChoices);
  }

  setHint(text: string | null): void {
    this.hintEl.textContent = text ?? '';
    this.hintEl.style.display = text ? '' : 'none';
  }

  /** The "go on" mark: shown while a line waits (no choices). */
  setWaiting(on: boolean): void {
    this.nextEl.style.visibility = on && !this.hasChoices ? 'visible' : 'hidden';
  }

  /** Centre of the dimming vignette (screen px): the pair being framed. */
  setFocus(x: number, y: number): void {
    this.dim.style.setProperty('--fx', `${Math.round(x)}px`);
    this.dim.style.setProperty('--fy', `${Math.round(y)}px`);
  }

  /** Panel height as a fraction of the window (the camera frames the pair above it). */
  heightFraction(): number {
    const h = this.el.offsetHeight || 0;
    return Math.min(0.6, h / Math.max(1, window.innerHeight));
  }
}
