import type { Citizen } from '../types';
import type { SimulationEngine } from '../engine/simulation';
import type { ThreeIsometricRenderer } from '../engine/three-renderer';
import type { Soundscape } from '../engine/audio';
import { GESTURES } from '../engine/gestures';
import type { Player } from './player';
import { readingMs, type Lines } from './lines';
import { ambientGroup, period, type GameStory, type StoryLine } from './story';
import type { Portraits } from './portraits';
import type { BacklogEntry, DialoguePanel, PanelChoice } from './ui/dialogue-panel';
import { tradeLabel } from './ui/citizen-card';

/**
 * A conversation between Jan and one citizen (docs/rpg_plan.md section 1, M2).
 *
 * Talking (`talkTo`, the citizen card's Talk): the other person is held where they stand
 * (sim.summon to their own spot: their routine waits) and Jan walks up beside them, on the
 * side across the screen from them, so the pair stand side by side in the view. Someone the
 * game cannot hold (called to the wagon, leading a horse, riding) is not talked to: a toast
 * says why, and the card greys Talk out (`availability`). The postilion can be talked to
 * while the wagon stands. Tapping elsewhere on the way, or Esc, calls the walk off.
 * When he is there the conversation opens:
 * - Jan stops; the clock stands (sim.holdClock), the town sound ducks 6 dB, a page turns per line;
 * - the two face each other (Citizen.faceYaw, eased by the crowd); whoever speaks plays the
 *   shared talking loop, the other listens; `# gesture:` tags play one-offs (gestures.ts);
 * - the camera eases over EASE s to zoom ZOOM, framing both full figures above the panel,
 *   the town around dimmed (the panel's vignette), whatever stands between the camera and
 *   the two ghosted (renderer.talkPair, gates too); the camera's pan, zoom and turn are
 *   locked (main.ts); at the end it eases back to the player's view;
 * - lines come from the story (story.ts) as ids and are shown from lines.ts. Pacing: story
 *   conversations wait on every line for a click, tap or Space (the pulsing mark), as does
 *   any line with a `# hint:`; ambient chatter goes on by itself after the voice (its `ended`)
 *   or a reading time. `# pace:click|auto` sets it per knot. A second click within
 *   ADVANCE_GUARD of a new line is ignored (a double-click does not skip one);
 * - choices are numbered (keys 1-9); story conversations add the standing "Show him
 *   something..." option (M3): the satchel opens over the panel (`onShowRequest`), the item
 *   picked gets its reaction (items.ink show_aside, its own flow) and the choices come back; a
 *   story choice labelled choice.show.* opens it too and its branch reads `shown`; the up
 *   arrow or the "..." button shows the last lines (backlog); Esc ends it. It also ends if
 *   the other person is taken away (indoors, onto the wagon) or ends up too far from Jan;
 * - an item used on someone (cursor-as-item, `talkTo(c, item)`): the conversation is its
 *   reaction (items.ink show_to).
 * Portraits (portraits.ts) are drawn once the pair is framed and cached.
 */
/** Zoom while talking (world units visible vertically). 10 until M7: the pair took a fifth of
 *  the room above the panel (140 of 650 px at 1600x900); at 7 about 200 px, the kits' hats,
 *  tools and Jan's tablet read and nothing looks crude (KEY_FINDINGS 26). */
export const ZOOM = 7;
/** The zoom before M7: the widest the pair's width may push it (a portrait phone, 3.5 m apart). */
const WIDE_ZOOM = 10;
/** The framing zoom with others framed with the pair (the council's bench). */
const GROUP_ZOOM = 14;
/** Camera ease in (s). */
const EASE = 0.5;
/** Jan stands this far from the person he talks to (m). */
const APART = 1.3;
/** Give up walking up to someone after this long (s), plus APPROACH_PER_M a metre of the way. */
const APPROACH_GIVEUP = 20;
const APPROACH_PER_M = 0.9;
/** The conversation ends if the two end up farther apart than this (m; or than they began, plus a little). */
const TOO_FAR = 3.5;
/** A second advance this soon after a new line is the tail of a double-click (ms). */
export const ADVANCE_GUARD_MS = 280;
/** Taps on the town this soon after Talk are the rest of the click on it (ms). */
const TALK_TAP_GUARD_MS = 400;
/** Lines kept for the backlog. */
const BACKLOG = 6;
const SIN_PITCH = 0.5774, COS_PITCH = 0.8165;

export type ConvState = 'idle' | 'approach' | 'open';
export type Pace = 'click' | 'auto';

interface Shown { id: string; speaker: string; who: 'jan' | 'other' | 'none' }

export class Conversation {
  state: ConvState = 'idle';
  partner: Citizen | null = null;
  /** Story knot (or ambient) this conversation runs. */
  private knot = '';
  private args: (string | number)[] = [];
  private storyTalk = false;
  private releaseHold = false;
  private approachT = 0;
  private approachLimit = APPROACH_GIVEUP;
  private approachDest = { x: 0, z: 0 };
  private ease = 0;
  private from = { x: 0, z: 0, zoom: 30 };
  /** Seconds the line has left before it goes on by itself; < 0: it waits (click pacing, or a voice not yet playing). */
  private lineLeft = -1;
  private lineAt = 0;
  private lineToken = 0;
  private pace: Pace = 'click';
  private shown: Shown | null = null;
  private choicesShown: PanelChoice[] = [];
  /** Per choice shown: the story's choice index, the standing "Show him something...", or a
   *  story choice that opens the satchel ({ show: index }). */
  private choiceMap: (number | 'show' | { show: number })[] = [];
  private aside: StoryLine[] = [];
  private inAside = false;
  private inAsideReturn = false;
  /** The next line, read ahead from the story (its voice is fetched while this one plays). */
  private ahead: StoryLine | null = null;
  private hint: string | null = null;
  private holdingClock = false;
  private startApart = 0;
  private talkAt = -1e9;
  private backlog: BacklogEntry[] = [];
  /** Every line id shown in this conversation, in order (tests). */
  readonly history: string[] = [];
  /** Named places a `# gesture:point@<place>` turns to. */
  places: Record<string, { x: number; z: number }> = {};
  /** Citizens the game itself has called over (the opening's warden): talked to though summoned,
   *  and not let go at the end (their caller does that). */
  readonly gameHolds = new Set<string>();
  /** A carried citizen who can talk all the same (the postilion while the wagon stands). */
  carriedTalkable: ((c: Citizen) => boolean) | null = null;
  /** The conversation has ended (by the story, Esc, the close button, or the partner leaving). */
  onClosed: ((partner: Citizen, knot: string) => void) | null = null;
  /** A conversation has opened (story: with a story speaker, not ambient chatter). */
  onOpened: ((partner: Citizen, story: boolean) => void) | null = null;
  /** A one-line toast (line id) near Jan. */
  onToast: ((lineId: string) => void) | null = null;
  /** "Show him something..." (or a story choice labelled choice.show.*): open the satchel to
   *  pick an item; `done(item)` with the item picked, or null when the player backs out (the
   *  choices come back). False if it could not open (an empty satchel). */
  onShowRequest: ((done: (item: string | null) => void) => boolean) | null = null;
  /** An item used on the partner (cursor-as-item): the conversation is its reaction. */
  private withItem: string | null = null;
  /** Waiting for the satchel to give an item to show. */
  private showing = false;

  private sim: SimulationEngine;
  private renderer: ThreeIsometricRenderer;
  private audio: Soundscape;
  private player: Player;
  private story: GameStory;
  private lines: Lines;
  private panel: DialoguePanel;
  private portraits: Portraits;

  constructor(d: { sim: SimulationEngine; renderer: ThreeIsometricRenderer; audio: Soundscape; player: Player;
    story: GameStory; lines: Lines; panel: DialoguePanel; portraits: Portraits }) {
    this.sim = d.sim; this.renderer = d.renderer; this.audio = d.audio; this.player = d.player;
    this.story = d.story; this.lines = d.lines; this.panel = d.panel; this.portraits = d.portraits;
    d.panel.onAdvance = () => this.advance();
    d.panel.onChoose = (n) => this.choose(n);
    d.panel.onClose = () => this.close();
    d.panel.onBacklog = () => this.toggleBacklog();
    d.story.onGesture = (name) => { const c = this.speakerCitizen(); if (c) this.gesture(c, name, null); };
  }

  get active(): boolean { return this.state !== 'idle'; }
  get open(): boolean { return this.state === 'open'; }

  /** A tap on the town now is the tail of the click on Talk (or of a double-click on it). */
  get tapGuard(): boolean { return performance.now() - this.talkAt < TALK_TAP_GUARD_MS; }

  /** The knot a citizen's conversation starts at: their story speaker's, else `ambient`. */
  knotFor(c: Citizen, item: string | null = null): { knot: string; args: (string | number)[]; story: boolean } {
    const sp = this.story.cast.get(c.id);
    const knot = sp ? this.lines.speaker(sp)?.knot : undefined;
    // An item used on them: story/items.ink show_to decides (a story speaker's reaction, or
    // the generic one by trade group).
    if (item) return { knot: 'show_to', args: [knot ? sp! : '', ambientGroup(c), item], story: !!knot };
    if (knot) return { knot, args: [], story: true };
    return { knot: 'ambient', args: [ambientGroup(c), this.eventPeriod?.(c) ?? period(this.sim.simTimeHours)], story: false };
  }

  /** A story event's period for its member there (events.ts: `funeral`, `council`), else null. */
  eventPeriod: ((c: Citizen) => string | null) | null = null;
  /** Others framed with the pair, never ghosted, their portraits drawn (events.ts: the council's
   *  bench with the wójt presiding, so Kesselhut is in shot when he speaks). */
  framedWith: ((c: Citizen) => Citizen[]) | null = null;
  private extras: Citizen[] = [];

  /** Null if Jan can talk to them now; else a line id saying why not (toast, the card's tooltip). */
  availability(c: Citizen): string | null {
    const i = this.sim.indexOf(c.id);
    // (someone indoors is not out of reach, only inside, where there are no conversations)
    if (c.hidden && i >= 0 && c !== this.player.jan) return 'talk.indoors';
    if (c === this.player.jan || i < 0) return 'talk.unreachable';
    if (this.sim.isCarried(i)) return this.carriedTalkable?.(c) ? null : 'talk.busy.team';
    if (this.sim.isSummoned(i) && !this.gameHolds.has(c.id) && this.partner !== c) return 'talk.busy.errand';
    return null;
  }

  /** Walk Jan up to a citizen (who waits) and talk; with an item, to show or give it (the
   *  conversation is its reaction). False if he cannot (a toast says why). */
  talkTo(c: Citizen, item: string | null = null): boolean {
    if (this.state === 'open') return false;
    this.talkAt = performance.now();
    if (this.state === 'approach' && this.partner === c && this.withItem === item) return true;
    this.cancelApproach(false);
    const why = this.availability(c);
    if (why) { this.onToast?.(why); return false; }
    this.withItem = item;
    this.partner = c;
    this.releaseHold = this.hold(c);
    const jan = this.player.jan;
    const spot = this.standPoint(c);
    const d = Math.hypot((jan.currentX ?? 0) - spot.x, (jan.currentZ ?? 0) - spot.z);
    if (d < 0.6) { this.begin(); return true; }
    if (!this.player.walkTo(spot.x, spot.z)) {
      if (this.apart() < TOO_FAR) { this.begin(); return true; }
      this.unhold();
      this.partner = null;
      this.onToast?.('talk.unreachable');
      return false;
    }
    const s = this.sim.controlState(jan.id);
    this.approachDest = { x: s?.destX ?? spot.x, z: s?.destZ ?? spot.z };
    this.state = 'approach';
    this.approachT = 0;
    this.approachLimit = APPROACH_GIVEUP + d * APPROACH_PER_M;
    return true;
  }

  /** Open the conversation now, wherever the two stand (the opening; tests). */
  openWith(c: Citizen, item: string | null = null): void {
    if (this.state === 'open' || this.availability(c)) return;
    this.cancelApproach(false);
    this.withItem = item;
    this.partner = c;
    this.releaseHold = this.hold(c);
    this.begin();
  }

  // ---------------------------------------------------------------- flow

  private begin(): void {
    const c = this.partner!;
    const k = this.knotFor(c, this.withItem);
    this.withItem = null;
    this.showing = false;
    this.knot = k.knot; this.args = k.args; this.storyTalk = k.story;
    this.pace = k.story ? 'click' : 'auto';
    this.state = 'open';
    this.history.length = 0;
    this.backlog = [];
    this.aside = []; this.inAside = false; this.inAsideReturn = false; this.ahead = null;
    this.hint = null;
    this.shown = null;
    const jan = this.player.jan;
    this.sim.stopControlled(jan.id); // stopped where he stands, walking or steered
    this.player.releaseKeys();
    if (!this.holdingClock) { this.sim.holdClock(); this.holdingClock = true; }
    this.audio.setDialogue(true);
    document.body.classList.add('in-dialogue');
    // (others framed with the pair: the council's bench while the wójt presides, events.ts)
    this.extras = (this.framedWith?.(c) ?? []).filter((o) => o !== jan && o !== c && !o.hidden);
    this.renderer.talkPair = [jan, c, ...this.extras];
    this.renderer.activeBubbles.length = 0; // the town's chatter bubbles give way
    this.startApart = this.apart();
    this.ease = 0;
    this.from = { x: this.renderer.currentPos.x, z: this.renderer.currentPos.z, zoom: this.renderer.zoom };
    this.panel.setChoices([]);
    this.panel.setHint(null);
    this.panel.setBacklogAvailable(false);
    this.panel.show();
    this.story.setClock(this.story.dayAt(this.sim.clockHours), this.sim.simTimeHours);
    // clues found from here on came from them (journal.ts)
    this.story.source = { kind: 'person', id: this.story.cast.get(c.id) ?? '', name: c.name };
    this.onOpened?.(c, k.story);
    this.story.begin(this.knot, this.args);
    this.step();
  }

  /** The next line said, from the read-ahead or the story; Jan's thoughts on the way become
   *  toasts over him (`# thought`). */
  private pull(): StoryLine | null {
    for (;;) {
      let l: StoryLine | null;
      if (this.ahead) { l = this.ahead; this.ahead = null; } else l = this.story.next();
      if (!l || !l.thought) return l;
      this.history.push(l.id);
      this.onToast?.(l.id);
    }
  }

  /** Next line (or the choices, or the end). */
  private step(): void {
    if (this.state !== 'open') return;
    if (this.aside.length) {
      this.showLine(this.aside.shift()!);
      this.preload(this.aside[0] ?? null);
      return;
    }
    if (this.inAside) { this.inAside = false; this.inAsideReturn = true; this.showChoices(); return; }
    const line = this.pull();
    if (line) {
      if (this.story.story.canContinue) this.ahead = this.story.next();
      this.showLine(line);
      if (!this.ahead && !this.story.story.canContinue && this.story.choices.length) this.showChoices();
      else this.preload(this.ahead);
      return;
    }
    if (this.story.choices.length) { this.showChoices(); return; }
    this.close();
  }

  private showLine(l: StoryLine): void {
    const line = this.lines.get(l.id);
    const speaker = l.speaker ?? line.speaker;
    const who: Shown['who'] = speaker === 'jan' ? 'jan' : speaker ? 'other' : 'none';
    this.shown = { id: l.id, speaker, who };
    this.history.push(l.id);
    this.choicesShown = [];
    this.panel.setChoices([]);
    if (l.pace) this.pace = l.pace;
    if (l.hint) this.pace = 'click'; // the tutorial waits for the player
    let name = '';
    if (who !== 'none') name = this.showSpeaker(who, speaker);
    this.panel.setText(line.text);
    this.backlog.push({ name: name ? `${name}: ` : '', text: line.text });
    if (this.backlog.length > BACKLOG) this.backlog.shift();
    this.panel.setBacklogAvailable(this.backlog.length > 1);
    if (this.panel.backlogOpen) this.panel.setBacklog(null);
    if (l.hint) this.hint = l.hint;
    this.panel.setHint(this.hint ? this.lines.hintText(this.hint) : null);
    if (l.hint) this.hint = null; // a hint shows with its own line only
    if (l.gesture && who !== 'none') this.gesture(who === 'jan' ? this.player.jan : this.partner!, l.gesture.name, l.gesture.at);
    // speaking loop on whoever speaks
    const jan = this.player.jan, other = this.partner!;
    if (who === 'jan') { jan.activityAnim = 'talk'; other.activityAnim = 'listen'; }
    else if (who === 'other') { other.activityAnim = 'talk'; jan.activityAnim = 'listen'; }
    this.audio.pageTurn();
    this.lineAt = performance.now();
    const token = ++this.lineToken;
    const auto = this.pace === 'auto';
    this.lineLeft = auto ? readingMs(line.text) / 1000 : -1;
    // A recorded voice: the timer starts when it plays; auto pacing goes on when it ends
    // (its length is the fallback if `ended` never comes).
    const voice = this.lines.voiceFor(line, (who === 'jan' ? jan : other).gender);
    if (voice) {
      const ok = this.audio.playVoice(voice.file, {
        playing: () => { if (token === this.lineToken && auto) this.lineLeft = voice.durationMs / 1000 + 1.5; },
        ended: () => { if (token === this.lineToken && auto) this.lineLeft = Math.min(this.lineLeft, 0.4); },
        failed: () => { if (token === this.lineToken && auto) this.lineLeft = readingMs(line.text) / 1000; },
      });
      if (ok && auto) this.lineLeft = -1; // until it plays
    }
    this.panel.setWaiting(true);
  }

  /** Name and trade (and portrait) of whoever speaks; returns the name. */
  private showSpeaker(who: 'jan' | 'other', speakerId: string): string {
    const sp = this.lines.speaker(speakerId);
    // another of the story's cast speaking in this conversation (the council's verdict): their
    // own portrait, once one has been drawn
    let c = who === 'jan' ? this.player.jan : this.partner!;
    if (who === 'other' && sp && !sp.ambient && this.story.cast.get(c.id) !== speakerId) {
      for (const [id, s] of this.story.cast) {
        if (s !== speakerId) continue;
        const o = this.sim.citizens[this.sim.indexOf(id)];
        if (o) { this.portraits.request(o); if (this.portraits.get(o)) c = o; }
        break;
      }
    }
    const ambient = !sp || sp.ambient;
    const name = ambient ? c.name : sp.name;
    const trade = ambient ? tradeLabel(c) : sp.trade;
    this.panel.setSpeaker(name, trade, this.portraits.get(c));
    return name;
  }

  /** Fetch the voice of the line to come. */
  private preload(l: StoryLine | null): void {
    if (!l) return;
    const line = this.lines.get(l.id);
    const sp = l.speaker ?? line.speaker;
    const c = sp === 'jan' ? this.player.jan : this.partner;
    const v = this.lines.voiceFor(line, c?.gender);
    if (v) this.audio.preloadVoice(v.file);
  }

  private showChoices(): void {
    const opts = this.story.choices;
    const out: PanelChoice[] = [];
    this.choiceMap = [];
    // A story choice labelled choice.show.* opens the satchel itself (its branch reads `shown`):
    // then the standing option is not added beside it.
    let inkShow = false;
    for (const o of opts) {
      out.push({ n: out.length + 1, text: this.lines.text(o.id) });
      const show = o.id.startsWith('choice.show.');
      inkShow ||= show;
      this.choiceMap.push(show ? { show: o.index } : o.index);
    }
    if (this.storyTalk && !inkShow) {
      // The standing option of every story conversation: the satchel, then the reaction.
      out.push({ n: out.length + 1, text: this.lines.text(this.showId()) });
      this.choiceMap.push('show');
    }
    this.choicesShown = out;
    this.panel.setChoices(out);
    this.panel.setWaiting(false);
    // The line asked stays with its speaker; choices offered with no line before them
    // (after "Show him something...") are Jan's: his name and portrait.
    if (this.inAsideReturn || !this.shown) {
      const jan = this.player.jan;
      this.shown = { id: '', speaker: 'jan', who: 'jan' };
      const sp = this.lines.speaker('jan');
      this.panel.setSpeaker(sp?.name ?? jan.name, sp?.trade ?? tradeLabel(jan), this.portraits.get(jan));
    }
    this.inAsideReturn = false;
    this.lineLeft = -1;
  }

  private showId(): string {
    return this.partner?.gender === 'female' ? 'choice.show.her' : 'choice.show.him';
  }

  /** Click / tap / Space: the next line (not while choosing; not straight after a new line
   *  unless `force`, the tests' way past the double-click guard). */
  advance(force = false): void {
    if (this.state !== 'open' || this.choicesShown.length) return;
    if (this.panel.backlogOpen) { this.panel.setBacklog(null); return; }
    if (!force && performance.now() - this.lineAt < ADVANCE_GUARD_MS) return;
    this.audio.stopVoice();
    this.step();
  }

  /** Choice n (1-based, as numbered on the panel). False if there is no such choice. */
  choose(n: number): boolean {
    if (this.state !== 'open' || !this.choicesShown.length) return false;
    const pick = this.choiceMap[n - 1];
    if (pick === undefined) return false;
    this.choicesShown = [];
    this.panel.setChoices([]);
    if (this.panel.backlogOpen) this.panel.setBacklog(null);
    if (pick === 'show' || typeof pick === 'object') {
      // The satchel opens over the panel; the item picked is shown (or nothing: the choices again).
      const c = this.partner!;
      const who = this.story.cast.get(c.id) ?? '';
      this.showing = true;
      const opened = this.onShowRequest?.((item) => {
        if (!this.showing || this.state !== 'open' || this.partner !== c) return;
        this.showing = false;
        if (!item) { this.showChoices(); return; }
        if (typeof pick === 'object') {
          this.story.setShown(item);
          this.story.choose(pick.show);
        } else if (who && this.story.hasKnot(`${this.knot}_opts`)) {
          // A story speaker with a choice hub (M6): the reaction runs in the conversation's own
          // flow (it may offer choices of its own, a promise, a question) and goes back to the
          // hub (items.ink show_hub), so what the item changed shows in the choices at once.
          this.story.begin('show_hub', [who, ambientGroup(c), item]);
        } else {
          this.aside = this.story.aside('show_aside', [who, ambientGroup(c), item]);
          this.inAside = true;
        }
        this.step();
      }) ?? false;
      if (opened) return true;
      this.showing = false;
      // nothing to show (or no satchel): Jan says so, and the choices come back
      this.aside = this.story.aside('show_something', [who]);
      this.inAside = true;
      this.step();
      return true;
    }
    this.story.choose(pick);
    this.step();
    return true;
  }

  /** The satchel is open to pick something to show. */
  get pickingToShow(): boolean { return this.showing; }

  /** The last lines (up arrow, the "..." button), or back to the conversation. */
  toggleBacklog(on = !this.panel.backlogOpen): void {
    if (this.state !== 'open') return;
    this.panel.setBacklog(on && this.backlog.length > 1 ? [...this.backlog] : null);
  }

  /** End the conversation (Esc, the close button, the story's end, the partner gone). */
  close(): void {
    if (this.state === 'approach') { this.cancelApproach(true); return; }
    if (this.state !== 'open') return;
    const c = this.partner!, jan = this.player.jan;
    this.state = 'idle';
    this.showing = false;
    this.lineToken++;
    this.panel.hide();
    this.audio.setDialogue(false);
    if (this.holdingClock) { this.sim.releaseClock(); this.holdingClock = false; }
    document.body.classList.remove('in-dialogue');
    this.renderer.talkPair = null;
    this.extras = [];
    this.renderer.cameraOverride = null;
    this.renderer.recentre(); // back on Jan (the opening's phone view may have freed the camera)
    // Both back to their own: no facing held, no gesture, no talking loop (Jan stands; the
    // other's routine sets theirs when it goes on).
    for (const p of [jan, c]) {
      p.gesture = undefined;
      this.gestureAt.delete(p.id);
      if (p.activityAnim === 'talk' || p.activityAnim === 'listen') p.activityAnim = p === jan ? 'idle' : undefined;
    }
    jan.faceYaw = undefined;
    if (!this.sim.isCarried(this.sim.indexOf(c.id))) c.faceYaw = undefined;
    this.unhold();
    this.partner = null;
    this.shown = null;
    this.ahead = null;
    this.aside = [];
    this.choicesShown = [];
    this.story.source = null;
    this.onClosed?.(c, this.knot);
  }

  /**
   * Keys while talking: Space / Enter go on, 1-9 (top row or keypad) choose, the arrows open
   * and close the backlog, Esc ends (or closes the backlog). True if the key was used (the
   * caller then prevents its default); browser keys (F-keys, Ctrl/Alt/Meta combinations) are
   * never taken.
   */
  key(e: KeyboardEvent): boolean {
    if (e.ctrlKey || e.altKey || e.metaKey || /^F\d+$/.test(e.key)) return false;
    if (this.state === 'approach') {
      if (e.key === 'Escape') { this.cancelApproach(true); return true; }
      return false;
    }
    if (this.state !== 'open') return false;
    if (e.key === 'Escape') {
      if (this.panel.backlogOpen) this.panel.setBacklog(null); else this.close();
      return true;
    }
    if (e.key === ' ' || e.key === 'Enter') {
      // a choice button with the keyboard focus: the browser clicks it
      const t = e.target as HTMLElement | null;
      if (t?.tagName === 'BUTTON' && this.panel.el.contains(t)) return false;
      if (!e.repeat) this.advance();
      return true;
    }
    const m = /^(?:Digit|Numpad)([1-9])$/.exec(e.code);
    if (m) { if (!e.repeat) this.choose(Number(m[1])); return true; }
    if (e.key === 'ArrowUp') { this.toggleBacklog(true); return true; }
    if (e.key === 'ArrowDown') { this.toggleBacklog(false); return true; }
    return false;
  }

  // ---------------------------------------------------------------- staging

  /** Per frame, after the simulation step and before the camera and the crowd. */
  update(dt: number): void {
    if (this.state === 'approach') { this.updateApproach(dt); return; }
    if (this.state !== 'open') return;
    const jan = this.player.jan, c = this.partner!;
    // the other person taken away (indoors, onto the wagon) or gone too far: it ends
    const i = this.sim.indexOf(c.id);
    if (c.hidden || (this.sim.isCarried(i) && !this.carriedTalkable?.(c))
      || this.apart() > Math.max(TOO_FAR, this.startApart + 0.6)) { this.close(); return; }
    const jx = jan.currentX ?? 0, jz = jan.currentZ ?? 0, cx = c.currentX ?? 0, cz = c.currentZ ?? 0;
    jan.faceYaw = this.facing(jan, Math.atan2(cx - jx, cz - jz));
    if (!this.sim.isCarried(i)) c.faceYaw = this.facing(c, Math.atan2(jx - cx, jz - cz));
    // the talking loop on whoever speaks (set every frame: the sim may reset it on a step)
    const speaking = this.choicesShown.length ? 'none' : this.shown?.who ?? 'none';
    jan.activityAnim = speaking === 'jan' ? 'talk' : 'listen';
    c.activityAnim = speaking === 'other' ? 'talk' : 'listen';
    for (const p of [jan, c]) {
      if (!p.gesture) continue;
      p.gesture.t += dt;
      if (p.gesture.t > (GESTURES[p.gesture.name]?.dur ?? 0)) { p.gesture = undefined; this.gestureAt.delete(p.id); }
    }
    // camera: ease in to the frame, then hold it
    this.ease = Math.min(1, this.ease + dt / EASE);
    const f = this.frame();
    const s = this.ease * this.ease * (3 - 2 * this.ease);
    this.renderer.cameraOverride = {
      x: this.from.x + (f.x - this.from.x) * s,
      z: this.from.z + (f.z - this.from.z) * s,
      zoom: this.from.zoom + (f.zoom - this.from.zoom) * s,
    };
    if (this.ease >= 1) { this.portraits.request(jan); this.portraits.request(c); for (const o of this.extras) this.portraits.request(o); }
    const mid = this.renderer.worldToScreen((jx + cx) / 2, 0.9, (jz + cz) / 2);
    this.panel.setFocus(mid.x, mid.y);
    // the line's time (auto pacing only; click pacing waits)
    if (!this.choicesShown.length && this.lineLeft > 0) {
      this.lineLeft -= dt;
      if (this.lineLeft <= 0) { this.lineLeft = -1; this.audio.stopVoice(); this.step(); }
    }
  }

  /** After the frame's render: portraits drawn now go into the panel. */
  afterRender(): void {
    if (this.state !== 'open') return;
    const done = this.portraits.flush();
    if (!done.length) return;
    const jan = this.player.jan;
    if (this.shown?.who === 'jan') this.panel.setPortrait(this.portraits.get(jan), jan.name);
    else if (this.shown?.who === 'other') this.panel.setPortrait(this.portraits.get(this.partner), this.partner!.name);
  }

  private apart(): number {
    const jan = this.player.jan, c = this.partner;
    if (!c) return Infinity;
    return Math.hypot((jan.currentX ?? 0) - (c.currentX ?? 0), (jan.currentZ ?? 0) - (c.currentZ ?? 0));
  }

  /** Look-at point and zoom that frame both full figures above the panel. */
  private frame(): { x: number; z: number; zoom: number } {
    const jan = this.player.jan, c = this.partner!;
    let mx = ((jan.currentX ?? 0) + (c.currentX ?? 0)) / 2, mz = ((jan.currentZ ?? 0) + (c.currentZ ?? 0)) / 2;
    // others framed too (the council): the middle of everyone, and wide enough for the bench
    if (this.extras.length) {
      const all = [jan, c, ...this.extras];
      mx = all.reduce((s, p) => s + (p.currentX ?? 0), 0) / all.length;
      mz = all.reduce((s, p) => s + (p.currentZ ?? 0), 0) / all.length;
    }
    const top = 64 / Math.max(1, window.innerHeight);     // the header
    const panel = this.panel.heightFraction() + 46 / Math.max(1, window.innerHeight);
    const room = Math.max(0.2, 1 - panel - top);
    // 1.95 m figures (hats) take up to 70% of the room left above the panel
    let zoom = Math.max(this.extras.length ? GROUP_ZOOM : ZOOM, (1.95 * COS_PITCH) / (room * 0.7));
    const yaw = this.renderer.currentRotationAngle + Math.PI / 4;
    // and the pair's width across the screen plus a figure's breadth (a portrait phone shows
    // zoom x 390/844 m across: 3.2 m at 7), never wider than the zoom before M7
    const across = Math.abs(((jan.currentX ?? 0) - (c.currentX ?? 0)) * Math.cos(yaw) - ((jan.currentZ ?? 0) - (c.currentZ ?? 0)) * Math.sin(yaw));
    const aspect = Math.max(1, window.innerWidth) / Math.max(1, window.innerHeight);
    if (!this.extras.length) zoom = Math.max(zoom, Math.min(WIDE_ZOOM, (across + 1.0) / aspect));
    // feet a little above the panel's top edge
    const feet = 1 - panel - room * 0.12;
    const k = ((feet - 0.5) * zoom) / SIN_PITCH;
    return { x: mx - Math.sin(yaw) * k, z: mz - Math.cos(yaw) * k, zoom };
  }

  /** The heading to face: the other person, or the gesture's (pointing somewhere, turning away). */
  private facing(p: Citizen, toOther: number): number {
    const g = p.gesture;
    if (!g) return toOther;
    const def = GESTURES[g.name];
    const at = this.gestureAt.get(p.id);
    if (at) return Math.atan2(at.x - (p.currentX ?? 0), at.z - (p.currentZ ?? 0));
    return toOther + (def?.turn?.(g.t) ?? 0);
  }

  private gestureAt = new Map<string, { x: number; z: number }>();

  private gesture(p: Citizen, name: string, at: string | null): void {
    if (!GESTURES[name]) return;
    p.gesture = { name, t: 0 };
    const place = at ? this.places[at] : undefined;
    if (place) this.gestureAt.set(p.id, place); else this.gestureAt.delete(p.id);
  }

  private speakerCitizen(): Citizen | null {
    if (!this.shown) return null;
    return this.shown.who === 'jan' ? this.player.jan : this.shown.who === 'other' ? this.partner : null;
  }

  // ---------------------------------------------------------------- walking up

  private updateApproach(dt: number): void {
    const jan = this.player.jan, c = this.partner!;
    this.approachT += dt;
    const s = this.sim.controlState(jan.id);
    if (c.hidden) { this.cancelApproach(true); this.onToast?.('talk.indoors'); return; }
    // the player sent Jan elsewhere (a tap, WASD): the talk is off
    if (!s || s.manual || Math.hypot(s.destX - this.approachDest.x, s.destZ - this.approachDest.z) > 0.6) {
      this.cancelApproach(false);
      return;
    }
    const d = this.apart();
    const arrived = s.phase === 'IDLE';
    if ((arrived && d < 2.6) || d < 1.5) { this.begin(); return; }
    if (this.approachT > this.approachLimit || (arrived && d >= 2.6)) {
      if (arrived && d < 4) { this.begin(); return; }
      // he cannot get near enough: the other goes on with their day
      this.cancelApproach(true);
      this.onToast?.('talk.giveup');
    }
  }

  /** Call the walk off (the other person goes on); `stopJan` also stops him where he is. */
  private cancelApproach(stopJan: boolean): void {
    if (this.state !== 'approach') return;
    this.state = 'idle';
    if (stopJan) this.sim.stopControlled(this.player.jan.id);
    this.unhold();
    this.partner = null;
    this.withItem = null;
  }

  /** Where Jan stands to talk: beside them across the screen, on his side, on free ground. */
  private standPoint(c: Citizen): { x: number; z: number } {
    const jan = this.player.jan;
    const cx = c.currentX ?? 0, cz = c.currentZ ?? 0;
    const yaw = this.renderer.currentRotationAngle + Math.PI / 4;
    const rx = Math.cos(yaw), rz = -Math.sin(yaw); // screen right on the ground
    const side = ((jan.currentX ?? 0) - cx) * rx + ((jan.currentZ ?? 0) - cz) * rz >= 0 ? 1 : -1;
    const fx = -rz, fz = rx;
    const tries: [number, number][] = [[side, 0], [-side, 0], [side * 0.7, 0.7], [side * 0.7, -0.7], [0, 1], [0, -1]];
    for (const [a, b] of tries) {
      const x = cx + (rx * a + fx * b) * APART, z = cz + (rz * a + fz * b) * APART;
      if (this.sim.nav.isFree(x, z)) return { x, z };
    }
    return { x: cx + rx * side * APART, z: cz + rz * side * APART };
  }

  /** Hold someone where they stand while Jan talks to them. True if this held them (and so
   *  must let them go); false for those the game holds itself (gameHolds) or the wagon carries. */
  private hold(c: Citizen): boolean {
    const i = this.sim.indexOf(c.id);
    if (i < 0 || this.gameHolds.has(c.id) || this.sim.isCarried(i)) return false;
    const [x, z] = this.sim.posOf(i);
    return this.sim.summon(i, x, z, this.sim.simClock, 'Talking with the scribe', c.state ?? 'IDLE');
  }

  private unhold(): void {
    const c = this.partner;
    if (!c || !this.releaseHold) return;
    this.releaseHold = false;
    this.sim.unsummon(this.sim.indexOf(c.id));
  }

  /** For tests (__lublin.game.dialogue()). */
  debugState() {
    return {
      state: this.state,
      partner: this.partner?.id ?? null,
      knot: this.knot,
      line: this.shown?.id ?? null,
      speaker: this.shown?.speaker ?? null,
      choices: this.choicesShown.map((c, k) => ({ n: c.n, id: this.choiceIds()[k] ?? null, text: c.text })),
      history: [...this.history],
      clockHeld: this.sim.clockHeld,
      ease: +this.ease.toFixed(2),
      portraits: this.portraits.size,
      flags: [...this.story.flags],
      /** The satchel is open to pick something to show. */
      showing: this.showing,
      pace: this.pace,
      /** Seconds before the line goes on by itself; -1 = it waits for the player. */
      lineLeft: +this.lineLeft.toFixed(2),
      backlog: this.panel.backlogOpen ? this.backlog.length : 0,
      cameraOverride: this.renderer.cameraOverride ? { ...this.renderer.cameraOverride } : null,
      talkPair: this.renderer.talkPair?.map((p) => p.id) ?? null,
    };
  }

  private choiceIds(): string[] {
    const ids = this.story.choices.map((c) => c.id);
    if (this.storyTalk && !ids.some((id) => id.startsWith('choice.show.'))) ids.push(this.showId());
    return ids;
  }
}
