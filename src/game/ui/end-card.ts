import { L } from '../lines';

/**
 * The end card (RPG M6): after the accusation's final scene (story/council.ink, Ink
 * `ending(name)`), the ending's name and what became of everyone, over the dimmed town, and
 * one button back to the title. Styled like the title screen (style.css .title-screen /
 * .ts-card). Every text is a line (lines.en.json, through L).
 */
export type EndingId = 'justice' | 'word' | 'wrong';

/** Title and epilogue per ending. */
const ENDINGS: Record<EndingId, { title: string; text: string }> = {
  justice: { title: 'end.justice.title', text: 'end.justice.text' },
  word: { title: 'end.word.title', text: 'end.word.text' },
  wrong: { title: 'end.wrong.title', text: 'end.wrong.text' },
};

export function isEnding(name: string): name is EndingId { return name in ENDINGS; }

export class EndCard {
  readonly el: HTMLDivElement;
  readonly ending: EndingId;
  /** The epilogue shown (a line id). */
  readonly textId: string;
  private done = false;
  /** Back to the title (once). */
  onTitle: (() => void) | null = null;

  /** `kept`: the slot holds the game from before the accusation (a note says so); `textId`:
   *  the epilogue the verdict chose (council.ink `end_text`), else the ending's own. */
  constructor(parent: HTMLElement, ending: EndingId, kept: boolean, textId: string | null = null) {
    this.ending = ending;
    const el = document.createElement('div');
    el.className = 'title-screen end-card';
    el.setAttribute('role', 'dialog');
    el.innerHTML = `
      <div class="ts-card ec-card">
        <div class="ts-name ec-title"></div>
        <div class="ec-text"></div>
        <div class="ts-menu"><button type="button" class="ec-title-btn"></button></div>
        <div class="ts-note ec-kept"></div>
      </div>`;
    parent.appendChild(el);
    this.el = el;
    const e = ENDINGS[ending];
    el.setAttribute('aria-label', L(e.title));
    el.querySelector('.ec-title')!.textContent = L(e.title);
    this.textId = textId ?? e.text;
    el.querySelector('.ec-text')!.textContent = L(this.textId);
    el.querySelector('.ec-kept')!.textContent = kept ? L('end.kept') : '';
    const btn = el.querySelector<HTMLButtonElement>('.ec-title-btn')!;
    btn.textContent = L('end.button');
    btn.addEventListener('click', () => this.toTitle());
    el.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === 'Escape') this.toTitle(); });
    requestAnimationFrame(() => btn.focus());
  }

  /** The button's middle on screen (checks). */
  get button(): { x: number; y: number } {
    const r = this.el.querySelector('.ec-title-btn')!.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }

  /** A key pressed anywhere while the card is up (main.ts gives it every key): Enter, Space or
   *  Esc go back to the title; nothing else acts. */
  key(ev: KeyboardEvent): void {
    ev.preventDefault();
    if (!ev.repeat && (ev.key === 'Enter' || ev.key === ' ' || ev.key === 'Escape')) this.toTitle();
  }

  toTitle(): void {
    if (this.done) return;
    this.done = true;
    this.onTitle?.();
  }
}
