import { L } from '../lines';

/**
 * The title screen (docs/rpg_plan.md section 1 "Saving", M4): the game's name over the living
 * town (dimmed and blurred behind it), and Continue (with the saved day, hour and place), New
 * game (asks once more when a save would be lost) and Settings (a stub: sound and music on or
 * off). A save that cannot be read says so. Plain DOM; every label from lines.en.json (L).
 * main.ts decides what each button does; any debug hash skips this screen (debug-hooks.ts).
 */
export interface TitleOptions {
  /** "Day 2, at prime, at my lodging", or null: no save to continue. */
  continueInfo: string | null;
  /** A note under the buttons (a bad save, no storage), or null. */
  note: string | null;
  /** A save exists that New game would replace. */
  wouldLose: boolean;
  sound: () => boolean;
  music: () => boolean;
}

export class TitleScreen {
  readonly el: HTMLDivElement;
  private menu: HTMLElement;
  private settings: HTMLElement;
  private cont: HTMLButtonElement;
  private fresh: HTMLButtonElement;
  private soundBtn: HTMLButtonElement;
  private musicBtn: HTMLButtonElement;
  private confirming = false;
  private opts: TitleOptions;

  onContinue: (() => void) | null = null;
  onNew: (() => void) | null = null;
  onSound: (() => void) | null = null;
  onMusic: (() => void) | null = null;

  constructor(parent: HTMLElement, opts: TitleOptions) {
    this.opts = opts;
    const el = document.createElement('div');
    el.className = 'title-screen';
    el.setAttribute('role', 'dialog');
    el.innerHTML = `
      <div class="ts-card">
        <div class="ts-name"></div>
        <div class="ts-sub"></div>
        <div class="ts-menu">
          <button type="button" class="ts-continue"><span class="ts-label"></span><span class="ts-info"></span></button>
          <button type="button" class="ts-new"></button>
          <button type="button" class="ts-settings"></button>
        </div>
        <div class="ts-panel" hidden>
          <button type="button" class="ts-sound"></button>
          <button type="button" class="ts-music"></button>
          <button type="button" class="ts-back"></button>
        </div>
        <div class="ts-note"></div>
      </div>`;
    parent.appendChild(el);
    this.el = el;
    el.setAttribute('aria-label', L('ui.title.name'));
    el.querySelector('.ts-name')!.textContent = L('ui.title.name');
    el.querySelector('.ts-sub')!.textContent = L('ui.title.sub');
    this.menu = el.querySelector('.ts-menu')!;
    this.settings = el.querySelector('.ts-panel')!;
    this.cont = el.querySelector('.ts-continue')!;
    this.fresh = el.querySelector('.ts-new')!;
    this.soundBtn = el.querySelector('.ts-sound')!;
    this.musicBtn = el.querySelector('.ts-music')!;
    this.cont.querySelector('.ts-label')!.textContent = L('ui.title.continue');
    this.cont.querySelector('.ts-info')!.textContent = opts.continueInfo ?? '';
    this.cont.disabled = !opts.continueInfo;
    this.fresh.textContent = L('ui.title.new');
    const set = el.querySelector<HTMLButtonElement>('.ts-settings')!;
    set.textContent = L('ui.title.settings');
    el.querySelector('.ts-back')!.textContent = L('ui.title.back');
    el.querySelector('.ts-note')!.textContent = opts.note ?? '';
    this.cont.addEventListener('click', () => this.onContinue?.());
    this.fresh.addEventListener('click', () => {
      if (this.opts.wouldLose && !this.confirming) {
        this.confirming = true;
        this.fresh.textContent = L('ui.title.new.confirm');
        this.fresh.classList.add('confirm');
        return;
      }
      this.onNew?.();
    });
    set.addEventListener('click', () => this.showSettings(true));
    el.querySelector('.ts-back')!.addEventListener('click', () => this.showSettings(false));
    this.soundBtn.addEventListener('click', () => { this.onSound?.(); this.labelSettings(); });
    this.musicBtn.addEventListener('click', () => { this.onMusic?.(); this.labelSettings(); });
    for (const ev of ['pointerdown', 'pointerup', 'click', 'touchstart', 'touchend', 'wheel', 'dblclick', 'contextmenu']) {
      el.addEventListener(ev, (e) => e.stopPropagation(), { passive: ev !== 'contextmenu' });
    }
    this.labelSettings();
    requestAnimationFrame(() => (this.cont.disabled ? this.fresh : this.cont).focus());
  }

  get open(): boolean { return this.el.isConnected && !this.el.classList.contains('gone'); }

  private showSettings(on: boolean): void {
    this.menu.hidden = on;
    this.settings.hidden = !on;
    this.labelSettings();
  }

  private labelSettings(): void {
    const onOff = (v: boolean) => L(v ? 'ui.title.on' : 'ui.title.off');
    this.soundBtn.textContent = `${L('ui.title.sound')}: ${onOff(this.opts.sound())}`;
    this.musicBtn.textContent = `${L('ui.title.music')}: ${onOff(this.opts.music())}`;
  }

  /** Gone (fades out, then leaves the page). */
  close(): void {
    this.el.classList.add('gone');
    setTimeout(() => this.el.remove(), 700);
  }

  /** Esc on the settings: back to the menu. */
  key(e: KeyboardEvent): void {
    if (e.key === 'Escape' && this.menu.hidden) this.showSettings(false);
  }

  /** Buttons' middles on screen (tests). */
  centre(which: 'continue' | 'new' | 'settings'): { x: number; y: number; disabled: boolean } {
    const b = which === 'continue' ? this.cont : which === 'new' ? this.fresh : this.el.querySelector<HTMLButtonElement>('.ts-settings')!;
    const r = b.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, disabled: b.disabled };
  }

  get newLabel(): string { return this.fresh.textContent ?? ''; }
}
