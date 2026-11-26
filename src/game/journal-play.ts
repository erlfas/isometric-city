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
 * it is shut brings a mark on its button, a pulse of it, a stylus's scratch and Jan writing; the
 * first one the journal hint, the next two a toast ("Noted in my journal"). That moment waits
 * until Jan's remarks about what he found are over, no conversation is open and the satchel is
 * shut (`canToast`, `update`): drawn over his remark or under a panel it could not be seen. The
 * book opens on the tab with the new entries. Portraits are the conversation's (portraits.ts),
 * kept with the save.
 */
/** Jan writes a clue down on his tablet this long after its toast (ms, real time). */
const WRITE_AFTER_CLUE_MS = 5000;
/** "Noted in my journal" while the journal holds this many clues or fewer (the first brings
 *  the journal hint instead). */
const CLUE_TOASTS = 3;
/** toastDue for a clue past those: no toast, he writes it down. */
const WRITE_ONLY = '(write)';
/** He finishes writing this long after the book shuts on new entries (ms). */
const CLOSE_WRITE_MS = 2500;

export class JournalPlay {
  private holdingClock = false;
  /** A toast (line id) over Jan. */
  onToast: ((id: string) => void) | null = null;
  /** Something else that must close first (the satchel); false if it cannot now. */
  beforeOpen: (() => boolean) | null = null;
  /** The journal hint has been shown (kept with the save). */
  hinted = false;
  /** Nothing else is being said over Jan (his remarks, a conversation): the clue's toast waits
   *  for it, so it is not drawn over his remark about what he found. */
  canToast: () => boolean = () => true;
  /** The clue's toast waiting for its moment. */
  private toastDue: string | null = null;
  /** The tab with the entries not yet read (the book opens on it). */
  private unreadTab: JournalTab | null = null;
  /** Bumped when a portrait is kept (the save writes them only when it changed). */
  picturesSerial = 0;
  /** Entries new to him while the book was open (he finishes writing them when it shuts). */
  private newWhileOpen = false;
  private portraitsSeen = -1;
  private peopleSeen = -1;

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
      if (what === 'clue' && this.open) this.newWhileOpen = true;
      if (what === 'clue' && !this.open) {
        // the hint, then the toast for the first few clues; later he only writes it down (the
        // button's mark says the rest): a toast on every one of the 13 was noise (M7 tuning)
        this.toastDue ??= !this.hinted ? 'hint.journal'
          : d.journal.clues.length <= CLUE_TOASTS ? 'ui.clue.journal' : WRITE_ONLY;
      }
      if (!this.open) this.unreadTab = what === 'clue' ? 'findings' : this.unreadTab === 'findings' ? 'findings' : 'people';
      this.refresh();
    };
  }

  /** Per frame: the clue's toast once Jan has said his piece (the hint stays its full time). */
  update(): void {
    this.updateWriting();
    if (!this.toastDue || this.open || !this.canToast()) return;
    const id = this.toastDue;
    this.toastDue = null;
    if (id === 'hint.journal') this.hinted = true;
    this.noteDown();
    // every clue, toast or not: the button pulses and the stylus scratches (M7 review)
    this.panel.pulse();
    this.audio.itemSound('scratch');
    if (id !== WRITE_ONLY) this.onToast?.(id);
  }

  /** Jan writes on his tablet for a while (a clue noted; debug: journal.write). */
  noteDown(ms = WRITE_AFTER_CLUE_MS): void {
    this.writeUntil = performance.now() + ms;
  }

  /** Until when (performance.now) Jan writes the clue down; whether the loop is his now. */
  private writeUntil = 0;
  private writing = false;

  /** Jan writes on his tablet (work-anims/write.ts) while the book is open and for a few
   *  seconds once a clue's toast is shown: standing, on foot, not talking. He stops as soon as
   *  he walks; a loop someone else set (the conversation's) is left alone. */
  private updateWriting(): void {
    const jan = this.player.jan;
    // a gesture (a reach, the mount) or a conversation ends the writing: its arms are turned in
    const want = !jan.isMoving && !jan.pose && !jan.gesture && !this.player.rider?.mounted && !this.conv.active
      && (this.open || performance.now() < this.writeUntil);
    const free = jan.activityAnim === undefined || jan.activityAnim === 'idle' || jan.activityAnim === 'write';
    if (want && free) {
      jan.activityAnim = 'write';
      this.writing = true;
    } else if (this.writing) {
      if (jan.activityAnim === 'write') jan.activityAnim = 'idle';
      this.writing = false;
      if (!want) this.writeUntil = 0;
    }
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
    // opened before its toast came: nothing to tell him now
    if (this.toastDue === 'hint.journal') this.hinted = true;
    this.toastDue = null;
    // on the page with the new entries (if any), else where it was left
    const first = tab ?? (this.journal.unread && this.unreadTab ? this.unreadTab : this.panel.tab);
    this.unreadTab = null;
    this.newWhileOpen = this.journal.unread;
    this.journal.unread = false;
    this.panel.setUnread(false);
    this.panel.show();
    this.showTab(first);
    return true;
  }

  close(): void {
    if (!this.open) return;
    this.panel.hide();
    if (this.holdingClock) { this.sim.releaseClock(); this.holdingClock = false; }
    this.audio.setJournal(false);
    this.audio.itemSound('flap');
    // the book covered him while he wrote: he is seen finishing once it shuts (M7 review)
    if (this.newWhileOpen) this.noteDown(CLOSE_WRITE_MS);
    this.newWhileOpen = false;
  }

  showTab(t: JournalTab): void {
    this.panel.render(this.view(), t);
  }

  /** Redraw (an entry written in, a portrait drawn) and the button's mark. */
  refresh(): void {
    this.panel.setUnread(this.journal.unread && !this.open);
    if (this.open) this.panel.render(this.view());
  }

  /** Per frame, after the render: keep the portraits of those met that the conversation drew
   *  (looked for only when a portrait was drawn or someone was met). */
  afterRender(): void {
    const n = this.portraits.size, m = this.journal.people.length;
    if (n === this.portraitsSeen && m === this.peopleSeen) return;
    this.portraitsSeen = n; this.peopleSeen = m;
    let got = false;
    for (const p of this.journal.people) {
      if (this.pictures.has(p.speaker)) continue;
      const url = this.portraits.byId(p.citizen);
      if (url) { this.pictures.set(p.speaker, url); got = true; }
    }
    if (got) { this.picturesSerial++; this.refresh(); }
  }

  /** Portraits from the save (data URLs only). */
  loadPictures(p: Record<string, string>): void {
    for (const [k, v] of Object.entries(p)) if (typeof v === 'string' && v.startsWith('data:image/')) this.pictures.set(k, v);
    this.picturesSerial++;
    this.portraitsSeen = -1;
    this.refresh();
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
      toastWaiting: this.toastDue, hinted: this.hinted, writing: this.writing, pulses: this.panel.pulses,
      story: this.story.clues.size,
    };
  }
}
