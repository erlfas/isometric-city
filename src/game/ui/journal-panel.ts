import { L } from '../lines';

/**
 * The journal (docs/rpg_plan.md section 1 "Journal", M4): a book opened with the button above
 * the satchel's (or J), with three tabs: People (those of the story Jan has met, their portrait,
 * where and when, and what they claimed), Findings (the clues, grouped by the question they
 * answer, each with where it came from) and The Case (the council's proof sets, met or not, and
 * what the evidence amounts to). Plain DOM; every label from story/lines.en.json (L). It shows
 * only what it is given (`render`); src/game/journal-play.ts runs it. Targets 44 px on touch.
 */
export type JournalTab = 'people' | 'findings' | 'case';
export const JOURNAL_TABS: JournalTab[] = ['people', 'findings', 'case'];

export interface JournalView {
  people: { id: string; name: string; trade: string; portrait: string | null; met: string; claims: string[] }[];
  findings: { title: string; entries: { id: string; text: string; source: string; key: boolean }[] }[];
  proof: { id: string; title: string; need: string; met: boolean; from: string | null }[];
  verdict: string;
  verdictKind: string;
  council: string;
}

const TAB_LINES: Record<JournalTab, string> = {
  people: 'ui.journal.tab.people', findings: 'ui.journal.tab.findings', case: 'ui.journal.tab.case',
};

export class JournalPanel {
  readonly button: HTMLButtonElement;
  readonly el: HTMLDivElement;
  private body: HTMLElement;
  private tabs = new Map<JournalTab, HTMLButtonElement>();
  tab: JournalTab = 'findings';

  onToggle: (() => void) | null = null;
  onClose: (() => void) | null = null;
  onTab: ((t: JournalTab) => void) | null = null;

  constructor(parent: HTMLElement) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'journal-btn';
    b.title = L('ui.journal.open');
    b.setAttribute('aria-label', L('ui.journal.open'));
    // a bound book with a clasp and a ribbon
    b.innerHTML = `<svg viewBox="0 0 48 48" aria-hidden="true">
      <rect x="9" y="7" width="30" height="35" rx="2.5" fill="#5a2f22" stroke="#c5a059" stroke-width="1.6"/>
      <rect x="12" y="10" width="24" height="29" rx="1.5" fill="none" stroke="#c5a059" stroke-width="0.9" opacity="0.7"/>
      <path d="M17 18 H31 M17 23 H31 M17 28 H27" stroke="#d9b56a" stroke-width="1.4"/>
      <path d="M33 7 V46 L30.5 43 L28 46 V7" fill="#9c2a22"/>
      <rect x="37" y="20" width="5" height="8" rx="1" fill="#d9b56a"/>
    </svg><span class="journal-dot" aria-hidden="true"></span>`;
    b.addEventListener('click', (e) => { e.stopPropagation(); this.onToggle?.(); });
    for (const ev of ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'dblclick']) b.addEventListener(ev, (e) => e.stopPropagation());
    parent.appendChild(b);
    this.button = b;

    const el = document.createElement('div');
    el.className = 'journal';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', L('ui.journal.title'));
    el.innerHTML = `
      <div class="jr-head"><span class="jr-title"></span><div class="jr-tabs" role="tablist"></div><button type="button" class="jr-close">✕</button></div>
      <div class="jr-body" role="tabpanel"></div>`;
    parent.appendChild(el);
    this.el = el;
    el.querySelector('.jr-title')!.textContent = L('ui.journal.title');
    const close = el.querySelector<HTMLButtonElement>('.jr-close')!;
    close.title = L('ui.journal.close');
    close.setAttribute('aria-label', L('ui.journal.close'));
    close.addEventListener('click', () => this.onClose?.());
    const tabs = el.querySelector('.jr-tabs')!;
    for (const t of JOURNAL_TABS) {
      const tb = document.createElement('button');
      tb.type = 'button';
      tb.className = 'jr-tab';
      tb.dataset.tab = t;
      tb.setAttribute('role', 'tab');
      tb.textContent = L(TAB_LINES[t]);
      tb.addEventListener('click', () => this.onTab?.(t));
      tabs.appendChild(tb);
      this.tabs.set(t, tb);
    }
    this.body = el.querySelector('.jr-body')!;
    for (const ev of ['pointerdown', 'pointerup', 'click', 'touchstart', 'touchend', 'wheel', 'dblclick', 'contextmenu']) {
      el.addEventListener(ev, (e) => e.stopPropagation(), { passive: ev !== 'contextmenu' });
    }
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  get open(): boolean { return this.el.classList.contains('open'); }

  show(): void {
    this.el.classList.add('open');
    document.body.classList.add('in-journal');
  }

  hide(): void {
    this.el.classList.remove('open');
    document.body.classList.remove('in-journal');
  }

  /** A clue written down: one pulse of the button, restarted if one is under way. */
  pulse(): void {
    const b = this.button;
    b.classList.remove('noted');
    void b.offsetWidth; // reflow: the animation starts again
    b.classList.add('noted');
    this.pulses++;
  }
  /** Pulses so far (the checks read it). */
  pulses = 0;

  setUnread(on: boolean): void {
    if (this.button.classList.contains('unread') === on) return;
    this.button.classList.toggle('unread', on);
    this.button.title = L(on ? 'ui.journal.new' : 'ui.journal.open');
  }

  /** Show this tab of this view. */
  render(view: JournalView, tab: JournalTab = this.tab): void {
    const turned = tab !== this.tab || !this.body.firstChild;
    this.tab = tab;
    for (const [t, b] of this.tabs) {
      b.classList.toggle('on', t === tab);
      b.setAttribute('aria-selected', String(t === tab));
    }
    const out: HTMLElement[] = [];
    const div = (cls: string, text?: string) => {
      const d = document.createElement('div');
      d.className = cls;
      if (text !== undefined) d.textContent = text;
      return d;
    };
    if (tab === 'people') {
      if (!view.people.length) out.push(div('jr-none', L('ui.journal.people.none')));
      for (const p of view.people) {
        const row = div('jr-person');
        row.dataset.id = p.id;
        const pic = div('jr-portrait');
        if (p.portrait) {
          const img = document.createElement('img');
          img.src = p.portrait;
          img.alt = '';
          pic.appendChild(img);
        } else pic.textContent = p.name.slice(0, 1);
        const info = div('jr-info');
        info.append(div('jr-name', p.name), div('jr-trade', p.trade), div('jr-src', p.met));
        const ul = document.createElement('ul');
        ul.className = 'jr-claims';
        for (const c of p.claims) { const li = document.createElement('li'); li.textContent = c; ul.appendChild(li); }
        if (!p.claims.length) ul.appendChild(div('jr-none', L('ui.journal.claims.none')));
        info.appendChild(ul);
        row.append(pic, info);
        out.push(row);
      }
    } else if (tab === 'findings') {
      if (!view.findings.some((g) => g.entries.length)) out.push(div('jr-none', L('ui.journal.findings.none')));
      for (const g of view.findings) {
        if (!g.entries.length) continue;
        out.push(div('jr-q', g.title));
        for (const e of g.entries) {
          const row = div(e.key ? 'jr-clue key' : 'jr-clue');
          row.dataset.id = e.id;
          row.append(div('jr-text', e.text), div('jr-src', e.source));
          out.push(row);
        }
      }
    } else {
      for (const p of view.proof) {
        const row = div(p.met ? 'jr-proof met' : 'jr-proof');
        row.dataset.id = p.id;
        const mark = div('jr-mark', p.met ? '✓' : '○');
        mark.setAttribute('aria-hidden', 'true');
        const info = div('jr-info');
        info.append(div('jr-name', p.title), div('jr-need', p.need),
          div('jr-state', L(p.met ? 'case.met' : 'case.open')));
        if (p.from) info.appendChild(div('jr-from', p.from));
        row.append(mark, info);
        out.push(row);
      }
      const v = div(`jr-verdict ${view.verdictKind}`, view.verdict);
      v.dataset.verdict = view.verdictKind;
      out.push(v, div('jr-council', view.council));
    }
    // the two pages of the open book (one on a narrow screen: style.css), entries kept whole
    const cols = div('jr-cols');
    cols.append(...out);
    const top = this.body.scrollTop;
    this.body.replaceChildren(cols);
    this.body.scrollTop = turned ? 0 : top; // a redraw of the same page keeps its place
  }

  /** A tab's middle on screen (tests click it). */
  tabCentre(t: JournalTab): { x: number; y: number } | null {
    const b = this.tabs.get(t);
    if (!b) return null;
    const r = b.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }

  buttonCentre(): { x: number; y: number } {
    const r = this.button.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }

  /** The shown body's text (tests). */
  get text(): string { return this.body.textContent ?? ''; }
}
