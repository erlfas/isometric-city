import { L } from '../lines';
import { fill } from '../inventory';

/**
 * The title screen (docs/rpg_plan.md section 1 "Saving", M4): the game's name over the town
 * (dimmed and blurred behind it), and Continue (with the saved day, hour and place), New
 * game (asks once more when a save would be lost; "Keep my game" or Esc takes it back) and
 * Settings (a stub: sound and music on or off). A save that cannot be read, or whose load
 * failed, says so. Plain DOM; every label from lines.en.json (L). main.ts decides what each
 * button does; any debug hash skips this screen (debug-hooks.ts). Once a button has started
 * the game the screen takes no more clicks or keys (it fades out for 0.7 s).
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
  private keep: HTMLButtonElement;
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
          <button type="button" class="ts-keep" hidden></button>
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
    this.keep = el.querySelector('.ts-keep')!;
    this.soundBtn = el.querySelector('.ts-sound')!;
    this.musicBtn = el.querySelector('.ts-music')!;
    this.cont.querySelector('.ts-label')!.textContent = L('ui.title.continue');
    this.cont.querySelector('.ts-info')!.textContent = opts.continueInfo ?? '';
    this.cont.disabled = !opts.continueInfo;
    this.fresh.textContent = L('ui.title.new');
    this.keep.textContent = L('ui.title.keep');
    const set = el.querySelector<HTMLButtonElement>('.ts-settings')!;
    set.textContent = L('ui.title.settings');
    el.querySelector('.ts-back')!.textContent = L('ui.title.back');
    el.querySelector('.ts-note')!.textContent = opts.note ?? '';
    // (a button pressed twice, or Enter again while the screen fades: once only)
    this.cont.addEventListener('click', () => { if (this.open) this.onContinue?.(); });
    this.fresh.addEventListener('click', () => {
      if (!this.open) return;
      if (this.opts.wouldLose && !this.confirming) { this.confirm(true); return; }
      this.onNew?.();
    });
    this.keep.addEventListener('click', () => { if (this.open) this.confirm(false); });
    set.addEventListener('click', () => { if (this.open) this.showSettings(true); });
    el.querySelector('.ts-back')!.addEventListener('click', () => { if (this.open) this.showSettings(false); });
    this.soundBtn.addEventListener('click', () => { if (this.open) { this.onSound?.(); this.labelSettings(); } });
    this.musicBtn.addEventListener('click', () => { if (this.open) { this.onMusic?.(); this.labelSettings(); } });
    for (const ev of ['pointerdown', 'pointerup', 'click', 'touchstart', 'touchend', 'wheel', 'dblclick', 'contextmenu']) {
      el.addEventListener(ev, (e) => e.stopPropagation(), { passive: ev !== 'contextmenu' });
    }
    this.labelSettings();
    requestAnimationFrame(() => (this.cont.disabled ? this.fresh : this.cont).focus());
  }

  get open(): boolean { return this.el.isConnected && !this.el.classList.contains('gone'); }

  /** New game asks once more (on), or the question is taken back (off). */
  private confirm(on: boolean): void {
    this.confirming = on;
    this.fresh.textContent = L(on ? 'ui.title.new.confirm' : 'ui.title.new');
    this.fresh.classList.toggle('confirm', on);
    this.keep.hidden = !on;
    (on ? this.keep : this.fresh).focus();
  }

  private showSettings(on: boolean): void {
    if (this.confirming) this.confirm(false);
    this.menu.hidden = on;
    this.settings.hidden = !on;
    this.labelSettings();
  }

  private labelSettings(): void {
    const state = (v: boolean) => L(v ? 'ui.title.on' : 'ui.title.off');
    this.soundBtn.textContent = fill('ui.title.sound.state', { state: state(this.opts.sound()) });
    this.musicBtn.textContent = fill('ui.title.music.state', { state: state(this.opts.music()) });
  }

  /** Gone (fades out, then leaves the page); no button keeps the focus (Enter does nothing). */
  close(): void {
    this.el.classList.add('gone');
    const a = document.activeElement as HTMLElement | null;
    if (a && this.el.contains(a)) a.blur();
    setTimeout(() => this.el.remove(), 700);
  }

  /** Esc: back from the settings, or New game's question taken back. */
  key(e: KeyboardEvent): void {
    if (e.key !== 'Escape') return;
    if (this.menu.hidden) this.showSettings(false);
    else if (this.confirming) this.confirm(false);
  }

  /** Buttons' middles on screen (tests). */
  centre(which: 'continue' | 'new' | 'settings' | 'keep'): { x: number; y: number; disabled: boolean } {
    const b = which === 'continue' ? this.cont : which === 'new' ? this.fresh : which === 'keep' ? this.keep
      : this.el.querySelector<HTMLButtonElement>('.ts-settings')!;
    const r = b.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, disabled: b.disabled || !!b.hidden };
  }

  get newLabel(): string { return this.fresh.textContent ?? ''; }
  get note(): string { return this.el.querySelector('.ts-note')?.textContent ?? ''; }
}
