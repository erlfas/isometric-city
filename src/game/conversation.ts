import type { Citizen } from '../types';
import type { SimulationEngine } from '../engine/simulation';
import type { ThreeIsometricRenderer } from '../engine/three-renderer';
import type { Soundscape } from '../engine/audio';
import { GESTURES } from '../engine/gestures';
import type { Player } from './player';
import type { Lines } from './lines';
import { ambientGroup, period, type GameStory, type StoryLine } from './story';
import type { Portraits } from './portraits';
import type { DialoguePanel, PanelChoice } from './ui/dialogue-panel';

/**
 * A conversation between Jan and one citizen (docs/rpg_plan.md section 1, M2).
 *
 * Talking (`talkTo`, the citizen card's Talk): the other person is held where they stand
 * (sim.summon to their own spot: their routine waits) and Jan walks up beside them, on the
 * side across the screen from them, so the pair stand side by side in the view. When he is
 * there the conversation opens:
 * - the clock stands (sim.clockHeld), the town sound ducks 6 dB, a page turns per line;
 * - the two face each other (Citizen.faceYaw, eased by the crowd); whoever speaks plays the
 *   shared talking loop, the other listens; `# gesture:` tags play one-offs (gestures.ts);
 * - the camera eases over EASE s to zoom ZOOM, framing both full figures above the panel,
 *   the town around dimmed (the panel's vignette); at the end it eases back to the player's
 *   view (the renderer's own lerp once cameraOverride is dropped);
 * - lines come from the story (story.ts) as ids and are shown from lines.ts; each stays for
 *   its voice or reading time, or until a click / tap / Space; choices are numbered (keys
 *   1-9); story conversations add the standing "Show him something..." option; Esc ends it.
 * Portraits (portraits.ts) are drawn once the pair is framed and cached.
 */
/** Zoom while talking (world units visible vertically; plan section 5: 14 if 10 looks crude). */
export const ZOOM = 10;
/** Camera ease in (s). */
const EASE = 0.5;
/** Jan stands this far from the person he talks to (m). */
const APART = 1.3;
/** Give up walking up to someone after this long (s). */
const APPROACH_GIVEUP = 25;
const SIN_PITCH = 0.5774, COS_PITCH = 0.8165;

export type ConvState = 'idle' | 'approach' | 'open';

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
  private ease = 0;
  private from = { x: 0, z: 0, zoom: 30 };
  private lineLeft = 0;
  private shown: Shown | null = null;
  private choicesShown: PanelChoice[] = [];
  private choiceMap: (number | 'show')[] = [];
  private aside: StoryLine[] = [];
  private inAside = false;
  private animWas: [string | undefined, string | undefined] = [undefined, undefined];
  private hint: string | null = null;
  /** Every line id shown in this conversation, in order (tests). */
  readonly history: string[] = [];
  /** Named places a `# gesture:point@<place>` turns to. */
  places: Record<string, { x: number; z: number }> = {};
  /** The conversation has ended (by the story, Esc or the close button). */
  onClosed: ((partner: Citizen, knot: string) => void) | null = null;
  /** A one-line toast (line id) near Jan. */
  onToast: ((lineId: string) => void) | null = null;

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
    d.story.onGesture = (name) => { const c = this.speakerCitizen(); if (c) this.gesture(c, name, null); };
  }

  get active(): boolean { return this.state !== 'idle'; }
  get open(): boolean { return this.state === 'open'; }

  /** The knot a citizen's conversation starts at: their story speaker's, else `ambient`. */
  knotFor(c: Citizen): { knot: string; args: (string | number)[]; story: boolean } {
    const sp = this.story.cast.get(c.id);
    const knot = sp ? this.lines.speaker(sp)?.knot : undefined;
    if (knot) return { knot, args: [], story: true };
    return { knot: 'ambient', args: [ambientGroup(c), period(this.sim.simTimeHours)], story: false };
  }

  /** Walk Jan up to a citizen (who waits) and talk. False if he cannot get there. */
  talkTo(c: Citizen): boolean {
    if (this.state === 'open' || !this.canTalk(c)) return false;
    this.cancelApproach();
    const releaseHold = this.hold(c);
    const jan = this.player.jan;
    const spot = this.standPoint(c);
    const d = Math.hypot((jan.currentX ?? 0) - spot.x, (jan.currentZ ?? 0) - spot.z);
    this.partner = c;
    this.releaseHold = releaseHold;
    if (d < 0.6) { this.begin(); return true; }
    if (!this.player.walkTo(spot.x, spot.z)) {
      if (Math.hypot((jan.currentX ?? 0) - (c.currentX ?? 0), (jan.currentZ ?? 0) - (c.currentZ ?? 0)) < 3.5) { this.begin(); return true; }
      this.unhold();
      this.partner = null;
      this.onToast?.('talk.unreachable');
      return false;
    }
    this.state = 'approach';
    this.approachT = 0;
    return true;
  }

  /** Not Jan, outdoors, on foot (not riding the wagon or a horse). */
  canTalk(c: Citizen): boolean {
    const i = this.sim.indexOf(c.id);
    return c !== this.player.jan && !c.hidden && i >= 0 && !this.sim.isCarried(i);
  }

  /** Open the conversation now, wherever the two stand (the opening; tests). */
  openWith(c: Citizen, alreadyHeld = false): void {
    if (this.state === 'open' || !this.canTalk(c)) return;
    this.cancelApproach();
    this.partner = c;
    const held = this.hold(c);
    this.releaseHold = held || alreadyHeld;
    this.begin();
  }

  // ---------------------------------------------------------------- flow

  private begin(): void {
    const c = this.partner!;
    const k = this.knotFor(c);
    this.knot = k.knot; this.args = k.args; this.storyTalk = k.story;
    this.state = 'open';
    this.history.length = 0;
    this.aside = []; this.inAside = false;
    this.hint = null;
    const jan = this.player.jan;
    this.sim.steerControlled(jan.id, 0, 0);
    this.player.releaseKeys();
    this.sim.clockHeld = true;
    this.audio.setDialogue(true);
    document.body.classList.add('in-dialogue');
    this.animWas = [jan.activityAnim, c.activityAnim];
    this.ease = 0;
    this.from = { x: this.renderer.currentPos.x, z: this.renderer.currentPos.z, zoom: this.renderer.zoom };
    this.panel.setChoices([]);
    this.panel.setHint(null);
    this.panel.show();
    this.story.setClock(1 + Math.floor((10 + this.sim.clockHours) / 24), this.sim.simTimeHours);
    this.story.begin(this.knot, this.args);
    this.step();
  }

  /** Next line (or the choices, or the end). */
  private step(): void {
    if (this.state !== 'open') return;
    if (this.aside.length) { this.showLine(this.aside.shift()!); return; }
    if (this.inAside) { this.inAside = false; this.inAsideReturn = true; this.showChoices(); return; }
    const line = this.story.next();
    if (line) {
      this.showLine(line);
      if (!this.story.story.canContinue && this.story.choices.length) this.showChoices();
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
    if (who !== 'none') this.showSpeaker(who, speaker);
    this.panel.setText(line.text);
    if (l.hint) this.hint = l.hint;
    this.panel.setHint(this.hint ? this.lines.text(this.hint) : null);
    if (l.hint) this.hint = null; // a hint shows with its own line only
    if (l.gesture && who !== 'none') this.gesture(who === 'jan' ? this.player.jan : this.partner!, l.gesture.name, l.gesture.at);
    // speaking loop on whoever speaks
    const jan = this.player.jan, other = this.partner!;
    if (who === 'jan') { jan.activityAnim = 'talk'; other.activityAnim = 'listen'; }
    else if (who === 'other') { other.activityAnim = 'talk'; jan.activityAnim = 'listen'; }
    this.audio.pageTurn();
    this.lineLeft = this.lines.play(line, this.audio) / 1000;
    this.panel.setWaiting(true);
  }

  private showSpeaker(who: 'jan' | 'other', speakerId: string): void {
    const c = who === 'jan' ? this.player.jan : this.partner!;
    const sp = this.lines.speaker(speakerId);
    const ambient = !sp || sp.ambient;
    const name = ambient ? c.name : sp.name;
    const trade = ambient ? tradeLabel(c) : sp.trade;
    this.panel.setSpeaker(name, trade, this.portraits.get(c));
  }

  private showChoices(): void {
    const opts = this.story.choices;
    const out: PanelChoice[] = [];
    this.choiceMap = [];
    for (const o of opts) {
      out.push({ n: out.length + 1, text: this.lines.text(o.id) });
      this.choiceMap.push(o.index);
    }
    if (this.storyTalk) {
      // The standing option of every story conversation (M3: the satchel).
      const id = this.partner?.gender === 'female' ? 'choice.show.her' : 'choice.show.him';
      out.push({ n: out.length + 1, text: this.lines.text(id) });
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
      this.panel.setSpeaker(jan.name, this.lines.speaker('jan')?.trade ?? 'Scribe', this.portraits.get(jan));
    }
    this.inAsideReturn = false;
    this.lineLeft = 0;
  }

  private inAsideReturn = false;

  /** Click / tap / Space: the next line (not while choosing). */
  advance(): void {
    if (this.state !== 'open' || this.choicesShown.length) return;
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
    if (pick === 'show') {
      this.aside = this.story.aside('show_something', [this.story.cast.get(this.partner!.id) ?? '']);
      this.inAside = true;
    } else this.story.choose(pick);
    this.step();
    return true;
  }

  /** End the conversation (Esc, the close button, or the story's end). */
  close(): void {
    if (this.state === 'approach') { this.cancelApproach(); return; }
    if (this.state !== 'open') return;
    const c = this.partner!, jan = this.player.jan;
    this.state = 'idle';
    this.panel.hide();
    this.audio.setDialogue(false);
    this.sim.clockHeld = false;
    document.body.classList.remove('in-dialogue');
    this.renderer.cameraOverride = null;
    this.renderer.recentre(); // back on Jan (the opening's phone view may have freed the camera)
    jan.activityAnim = this.animWas[0] === 'talk' || this.animWas[0] === 'listen' ? 'idle' : this.animWas[0];
    c.activityAnim = this.animWas[1] === 'talk' || this.animWas[1] === 'listen' ? 'idle' : this.animWas[1];
    jan.gesture = undefined; c.gesture = undefined;
    this.unhold();
    this.partner = null;
    this.shown = null;
    this.choicesShown = [];
    this.onClosed?.(c, this.knot);
  }

  /** Keys while a conversation is open: Space / Enter go on, 1-9 choose, Esc ends. True if used. */
  key(e: KeyboardEvent): boolean {
    if (this.state === 'approach') {
      if (e.key === 'Escape') { this.cancelApproach(); return true; }
      return false;
    }
    if (this.state !== 'open') return false;
    if (e.key === 'Escape') this.close();
    else if (e.key === ' ' || e.key === 'Enter') this.advance();
    else if (/^[1-9]$/.test(e.key)) this.choose(Number(e.key));
    return true; // nothing else acts while talking
  }

  // ---------------------------------------------------------------- staging

  /** Per frame, after the simulation step and before the camera and the crowd. */
  update(dt: number): void {
    if (this.state === 'approach') { this.updateApproach(dt); return; }
    if (this.state !== 'open') return;
    const jan = this.player.jan, c = this.partner!;
    const jx = jan.currentX ?? 0, jz = jan.currentZ ?? 0, cx = c.currentX ?? 0, cz = c.currentZ ?? 0;
    jan.faceYaw = this.facing(jan, Math.atan2(cx - jx, cz - jz));
    c.faceYaw = this.facing(c, Math.atan2(jx - cx, jz - cz));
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
    if (this.ease >= 1) { this.portraits.request(jan); this.portraits.request(c); }
    const mid = this.renderer.worldToScreen((jx + cx) / 2, 0.9, (jz + cz) / 2);
    this.panel.setFocus(mid.x, mid.y);
    // the line's time
    if (!this.choicesShown.length && this.lineLeft > 0) {
      this.lineLeft -= dt;
      if (this.lineLeft <= 0) this.step();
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

  /** Look-at point and zoom that frame both full figures above the panel. */
  private frame(): { x: number; z: number; zoom: number } {
    const jan = this.player.jan, c = this.partner!;
    const mx = ((jan.currentX ?? 0) + (c.currentX ?? 0)) / 2, mz = ((jan.currentZ ?? 0) + (c.currentZ ?? 0)) / 2;
    const top = 64 / Math.max(1, window.innerHeight);     // the header
    const panel = this.panel.heightFraction() + 46 / Math.max(1, window.innerHeight);
    const room = Math.max(0.2, 1 - panel - top);
    // 1.95 m figures (hats) take up to 70% of the room left above the panel
    const zoom = Math.max(ZOOM, (1.95 * COS_PITCH) / (room * 0.7));
    // feet a little above the panel's top edge
    const feet = 1 - panel - room * 0.12;
    const k = ((feet - 0.5) * zoom) / SIN_PITCH;
    const yaw = this.renderer.currentRotationAngle + Math.PI / 4;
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
    const d = Math.hypot((jan.currentX ?? 0) - (c.currentX ?? 0), (jan.currentZ ?? 0) - (c.currentZ ?? 0));
    const arrived = s && s.phase === 'IDLE' && !s.manual;
    if ((arrived && d < 2.6) || d < 1.5) { this.begin(); return; }
    if (s?.manual || c.hidden || this.approachT > APPROACH_GIVEUP || (arrived && d >= 2.6)) {
      // Jan was steered off by hand, the other went indoors, or he cannot get closer
      if (arrived && d < 4) { this.begin(); return; }
      this.cancelApproach();
    }
  }

  private cancelApproach(): void {
    if (this.state !== 'approach') return;
    this.state = 'idle';
    this.unhold();
    this.partner = null;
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
   *  must let them go); false if they were held already (called to the wagon, or the story). */
  private hold(c: Citizen): boolean {
    const i = this.sim.indexOf(c.id);
    if (i < 0) return false;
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
    };
  }

  private choiceIds(): string[] {
    const ids = this.story.choices.map((c) => c.id);
    if (this.storyTalk) ids.push(this.partner?.gender === 'female' ? 'choice.show.her' : 'choice.show.him');
    return ids;
  }
}

function tradeLabel(c: Citizen): string {
  const t = c.trade || 'Townsman';
  return t.charAt(0).toUpperCase() + t.slice(1);
}
