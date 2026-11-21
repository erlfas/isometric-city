import type { SimulationEngine } from '../engine/simulation';
import type { Soundscape } from '../engine/audio';
import type { Player } from './player';
import type { GameStory } from './story';
import { L, type Lines } from './lines';
import { fill, type Inventory } from './inventory';
import type { Hotspots } from './hotspots';
import type { Conversation } from './conversation';
import type { Portraits } from './portraits';
import { timeText, type ClueEntry, type Journal } from './journal';
import type { JournalPanel, JournalTab, JournalView } from './ui/journal-panel';
import { tradeLabel } from './ui/citizen-card';

/**
 * The journal in play (M4): opening and closing the book (its button, J, Esc), and turning the
 * journal's entries into what its pages show. Like the satchel: while it is open the clock holds
 * (sim.holdClock, counted), the town's sound ducks (audio.setJournal), the camera stays put
 * (main.ts camFree) and Jan stops; it is refused with a toast while talking or walking up to
 * someone, and the satchel closes when it opens (one book in hand at a time). A clue noted while
 * it is shut brings a toast ("Noted in my journal") and a mark on its button; the first one also
 * the journal hint. Portraits are the conversation's (portraits.ts), kept with the save.
 */
export class JournalPlay {
  private holdingClock = false;
  /** A toast (line id) over Jan. */
  onToast: ((id: string) => void) | null = null;
  /** Something else that must close first (the satchel); false if it cannot now. */
  beforeOpen: (() => boolean) | null = null;
  private hinted = false;

  private sim: SimulationEngine;
  private audio: Soundscape;
  private player: Player;
  private story: GameStory;
  private lines: Lines;
  private inv: Inventory;
  private hot: Hotspots;
  private conv: Conversation;
  private portraits: Portraits;
  readonly journal: Journal;
  readonly panel: JournalPanel;
  /** Data URL portraits of those met (kept with the save: the town's are drawn only when near). */
  readonly pictures = new Map<string, string>();

  constructor(d: { sim: SimulationEngine; audio: Soundscape; player: Player; story: GameStory; lines: Lines;
    inventory: Inventory; hotspots: Hotspots; conversation: Conversation; portraits: Portraits; journal: Journal; panel: JournalPanel }) {
    this.sim = d.sim; this.audio = d.audio; this.player = d.player; this.story = d.story; this.lines = d.lines;
    this.inv = d.inventory; this.hot = d.hotspots; this.conv = d.conversation; this.portraits = d.portraits;
    this.journal = d.journal; this.panel = d.panel;
    d.panel.onToggle = () => this.toggle();
    d.panel.onClose = () => this.close();
    d.panel.onTab = (t) => this.showTab(t);
    d.journal.onChange = (what) => {
      if (what === 'clue' && !this.open) {
        this.onToast?.(this.hinted ? 'ui.clue.journal' : 'hint.journal');
        this.hinted = true;
      }
      this.refresh();
    };
  }

  get open(): boolean { return this.panel.open; }

  /** The player asks for it (J, its button): not while talking or walking up to someone. */
  request(tab?: JournalTab): boolean {
    if (this.open) return false;
    if (this.conv.active) { this.onToast?.('ui.journal.busy'); return false; }
    if (this.beforeOpen && !this.beforeOpen()) return false;
    return this.show(tab);
  }

  toggle(): void { if (this.open) this.close(); else this.request(); }

  private show(tab?: JournalTab): boolean {
    if (!this.holdingClock) { this.sim.holdClock(); this.holdingClock = true; }
    this.audio.setJournal(true);
    this.audio.itemSound('flap');
    this.player.releaseKeys();
    this.sim.stopControlled(this.player.jan.id);
    this.journal.unread = false;
    this.panel.setUnread(false);
    this.panel.show();
    this.showTab(tab ?? this.panel.tab);
    return true;
  }

  close(): void {
    if (!this.open) return;
    this.panel.hide();
    if (this.holdingClock) { this.sim.releaseClock(); this.holdingClock = false; }
    this.audio.setJournal(false);
    this.audio.itemSound('flap');
  }

  showTab(t: JournalTab): void {
    this.panel.render(this.view(), t);
  }

  /** Redraw (an entry written in, a portrait drawn) and the button's mark. */
  refresh(): void {
    this.panel.setUnread(this.journal.unread && !this.open);
    if (this.open) this.panel.render(this.view());
  }

  /** Per frame, after the render: keep the portraits of those met that the conversation drew. */
  afterRender(): void {
    for (const p of this.journal.people) {
      if (this.pictures.has(p.speaker)) continue;
      const c = this.sim.citizens.find((x) => x.id === p.citizen);
      const url = this.portraits.get(c ?? null);
      if (url) { this.pictures.set(p.speaker, url); this.refresh(); }
    }
  }

  private sourceText(e: ClueEntry): string {
    const s = e.source;
    let who = '';
    if (s?.kind === 'person') who = s.id ? this.lines.speaker(s.id)?.name ?? s.name ?? '' : s.name ?? '';
    else if (s?.kind === 'item') who = this.inv.name(s.id);
    else if (s?.kind === 'hotspot') {
      const h = this.hot.byId.get(s.id);
      who = h ? (h.item ? this.inv.name(h.item) : L(h.def.name ?? h.id)) : s.id;
    }
    const where = this.journal.placeName(e.place);
    return fill(where ? 'ui.journal.source' : 'ui.journal.source.nowhere', { who, where, day: String(e.day), time: timeText(e.hour) });
  }

  /** What the pages show now. */
  view(): JournalView {
    const j = this.journal;
    const people = j.people.map((p) => {
      const sp = this.lines.speaker(p.speaker);
      const c = this.sim.citizens.find((x) => x.id === p.citizen);
      return {
        id: p.speaker,
        name: sp?.name ?? c?.name ?? p.speaker,
        trade: sp?.trade ?? (c ? tradeLabel(c) : ''),
        portrait: this.pictures.get(p.speaker) ?? null,
        met: fill(p.place ? 'ui.journal.met' : 'ui.journal.met.nowhere', { where: j.placeName(p.place), day: String(p.day), time: timeText(p.hour) }),
        claims: p.claims.map((id) => L(id)),
      };
    });
    const findings = j.data.questions.map((q) => ({
      title: L(q.title),
      entries: j.clues.filter((c) => j.clueDef(c.id)?.question === q.id).map((c) => ({
        id: c.id, text: L(j.clueDef(c.id)!.text), source: this.sourceText(c), key: !!j.clueDef(c.id)!.key,
      })),
    }));
    const proof = j.proof().map((r) => ({
      id: r.set.id, title: L(r.set.title), need: L(r.set.need), met: r.met,
      from: r.by.length ? fill('case.from', { clues: r.by.map((c) => fill('case.ref', { text: L(j.clueDef(c)?.text ?? c) })).join('; ') }) : null,
    }));
    const v = j.verdict();
    const VERDICT: Record<string, string> = {
      none: 'case.verdict.none', motive: 'case.verdict.motive', partial: 'case.verdict.partial',
      full: 'case.verdict.full', best: 'case.verdict.best',
    };
    return { people, findings, proof, verdict: L(VERDICT[v]), verdictKind: v, council: L('case.council') };
  }

  debugState() {
    return {
      open: this.open, tab: this.panel.tab, unread: this.journal.unread, clockHeld: this.sim.clockHeld,
      clues: this.journal.clues.map((c) => ({ ...c })), people: this.journal.people.map((p) => ({ ...p, claims: [...p.claims] })),
      proof: this.journal.proof().map((r) => ({ id: r.set.id, met: r.met, by: r.by })), verdict: this.journal.verdict(),
      text: this.open ? this.panel.text : '', pictures: [...this.pictures.keys()],
      unreadMark: this.panel.button.classList.contains('unread'),
      story: this.story.clues.size,
    };
  }
}
