import type { Citizen } from '../types';
import type { SimulationEngine } from '../engine/simulation';
import type { ThreeIsometricRenderer } from '../engine/three-renderer';
import type { Soundscape } from '../engine/audio';
import { GESTURES, envelope } from '../engine/gestures';
import type { Player } from './player';
import type { GameStory } from './story';
import { touchDevice, L, type Lines } from './lines';
import { fill, type Inventory } from './inventory';
import { standPoint, type Hotspot, type Hotspots } from './hotspots';
import type { ItemViews } from './item-views';
import type { Remarks } from './remarks';
import type { Conversation } from './conversation';
import type { SatchelMode, SatchelPanel } from './ui/satchel-panel';
import { GLINT_EVERY, GLINT_EVERY_FIRST, type ItemHud } from './ui/item-hud';

/**
 * Items in play (docs/rpg_plan.md section 1 "Items", M3): picking things up, looking at them,
 * the satchel, the item in hand (cursor-as-item), using, showing, giving and combining.
 *
 * In the town (left-click / tap; Interact asks here first):
 * - a hotspot that is an item: Jan walks to it, bends to the ground or reaches across the
 *   table (gestures reach_ground / reach_table), and at the moment his hand is there the item
 *   leaves the town (the story flag taken.<id>) and its icon flies to the satchel button, and
 *   he says his remark (Ink pick_up). Esc, WASD or a tap elsewhere call it off until the hand
 *   is there; the satchel opened during the reach lets it finish first;
 * - a fixed hotspot: he walks over and looks (Ink examine); right-click (a long press on
 *   touch) looks from where he stands;
 * - touch: the first tap on a hotspot outlines it and opens a card with its name, Take / Look;
 *   a second tap on it (or the card's button) acts;
 * - with an item in hand: a person -> Jan walks up and the conversation is the reaction (Ink
 *   show_to: shown or given); a hotspot -> he walks there, reaches, Ink use_on; open ground ->
 *   he walks there, the item stays in hand; Jan himself -> he looks at it. Right-click, Esc or
 *   the chip's button put it back, and so does a conversation starting.
 * The satchel (button, I / Tab): the clock holds and the town's sound ducks while it is open,
 * the camera stays put; Use takes the selected item in hand, Look is Jan's closer look, a tile
 * dragged onto another (or tapped with an item in hand) puts the two together (Ink combine).
 * From a conversation ("Show him something...") it opens to pick what to show; I / Tab while
 * talking (or walking up to someone) only bring a toast.
 * Remarks go over Jan's head, or into the satchel while it is open.
 */
/** When the hand reaches the item, as a share of the gesture. */
const GRAB_AT = 0.48;
/** Give up walking to a hotspot after this long (s), plus this much a metre. */
const WALK_GIVEUP = 20;
const WALK_PER_M = 0.9;
/** Close enough to reach (m): to the stand point, or to the hotspot itself. */
const AT_STAND = 0.9;
const AT_HOTSPOT = 1.9;
/** Where his hand gets to (m from where he stands, the reach at its height), and how far he
 *  may be drawn nearer to make up the rest (a desk keeps the walkable cells a metre off). */
const HAND_GROUND = 0.25;
const HAND_TABLE = 0.6;
const REACH_SLIDE_GROUND = 0.45;
const REACH_SLIDE_TABLE = 0.45;
/** Items glint within this distance of Jan (m). */
const GLINT_RANGE = 16;

/** Remark ids kept in `said` (checks). */
const SAID_KEPT = 200;

type ActionKind = 'take' | 'look' | 'use';
/** What the hover label says: a hotspot's name, an item in hand on a person / a hotspot / Jan. */
type LabelKind = 'name' | 'person' | 'use' | 'self' | null;
interface Action {
  kind: ActionKind;
  h: Hotspot;
  item: string | null;
  phase: 'walk' | 'do';
  t: number;
  dest: { x: number; z: number };
  limit: number;
  gesture: string | null;
  grabbed: boolean;
  /** How far (m) he is drawn nearer it at the height of the reach. */
  slide: number;
}

export class ItemPlay {
  /** The item in hand (the cursor), or null. */
  held: string | null = null;
  private action: Action | null = null;
  private mode: SatchelMode | null = null;
  private showDone: ((item: string | null) => void) | null = null;
  private holdingClock = false;
  /** Touch: the hotspot whose card is up. */
  private chosen: Hotspot | null = null;
  private mouse = { x: 0, y: 0, on: false };
  private selected: string | null = null;
  /** Remark ids said, in order (checks; the last SAID_KEPT). */
  readonly said: string[] = [];

  private sim: SimulationEngine;
  private renderer: ThreeIsometricRenderer;
  private audio: Soundscape;
  private player: Player;
  private story: GameStory;
  private lines: Lines;
  private inv: Inventory;
  private hot: Hotspots;
  private views: ItemViews;
  private remarks: Remarks;
  private conv: Conversation;
  private satchel: SatchelPanel;
  private hud: ItemHud;
  /** A toast (line id) over Jan. */
  onToast: ((id: string) => void) | null = null;
  /** The first item glint may bring the items hint (not over the opening's own toasts). */
  hintReady: (() => boolean) | null = null;
  /** A hotspot's card opened (touch): the toast over Jan makes way. */
  onCard: (() => void) | null = null;
  /** The items hint has been shown (kept with the save). */
  hinted = false;
  /** The satchel cannot be opened now (on the way to bed: sleep.ts). */
  blocked: () => boolean = () => false;

  constructor(d: { sim: SimulationEngine; renderer: ThreeIsometricRenderer; audio: Soundscape; player: Player;
    story: GameStory; lines: Lines; inventory: Inventory; hotspots: Hotspots; views: ItemViews; remarks: Remarks;
    conversation: Conversation; satchel: SatchelPanel; hud: ItemHud }) {
    this.sim = d.sim; this.renderer = d.renderer; this.audio = d.audio; this.player = d.player;
    this.story = d.story; this.lines = d.lines; this.inv = d.inventory; this.hot = d.hotspots;
    this.views = d.views; this.remarks = d.remarks; this.conv = d.conversation;
    this.satchel = d.satchel; this.hud = d.hud;
    this.janOnly = [d.player.jan];

    const s = d.satchel;
    s.onToggle = () => this.toggleSatchel();
    s.onClose = () => this.closeSatchel();
    s.onSelect = (id) => this.select(id);
    s.onPrimary = (id) => (this.mode === 'show' ? this.pickToShow(id) : this.hold(id));
    s.onSecondary = (id) => (this.mode === 'show' ? this.pickToShow(null) : id && this.look(id));
    s.onCombine = (a, b) => this.combine(a, b);
    d.hud.onDrop = () => this.drop();
    d.hud.onCardClose = () => this.choose(null);
    d.hud.onCardPrimary = () => { const h = this.chosen; this.choose(null); if (h) this.act(h); };
    d.hud.onCardLook = () => { const h = this.chosen; this.choose(null); if (h) this.lookAt(h, true); };
    d.remarks.sink = (text) => {
      if (!this.satchel.open) return false;
      const id = this.selected;
      this.satchel.remark(text, id ? this.inv.desc(id) : '');
      return true;
    };
    d.conversation.onShowRequest = (done) => this.openSatchel('show', done);
    const flag = d.story.onFlag;
    d.story.onFlag = (name) => { flag?.(name); this.hot.refresh(); this.refreshTiles(); };
    const item = d.story.onItem;
    d.story.onItem = (id, added) => {
      item?.(id, added);
      if (!added && this.held === id) this.drop();
      if (!added && this.selected === id) this.selected = null;
      if (added && !this.selected) this.selected = id;
      this.refreshTiles();
    };
  }

  get satchelOpen(): boolean { return this.satchel.open; }
  get satchelMode(): SatchelMode | null { return this.satchel.open ? this.mode : null; }

  // ---------------------------------------------------------------- the satchel

  /** The player asks for the satchel (I / Tab, its button): not while talking or walking up to
   *  someone (a toast says so; "Show him something..." opens it in a conversation). */
  requestSatchel(): boolean {
    if (this.satchel.open || this.blocked()) return false;
    if (this.conv.active) { this.onToast?.('ui.satchel.busy'); return false; }
    return this.openSatchel('browse');
  }

  /** Open the satchel (show: from a conversation, `done` gets the item or null). */
  openSatchel(mode: SatchelMode = 'browse', done: ((item: string | null) => void) | null = null): boolean {
    if (mode === 'show' && !this.inv.list.length) return false;
    if (this.satchel.open) this.closeSatchel(true);
    this.mode = mode;
    this.showDone = done;
    this.choose(null);
    this.remarks.clear(); // what he was saying about the town does not belong beside the item
    // His hand already on the way to something: it is done first (the item goes in, its
    // remark shows in the satchel); still walking there: he stops.
    const doing = this.action?.phase === 'do' ? this.action : null;
    if (!doing) this.cancelAction();
    if (!this.holdingClock) { this.sim.holdClock(); this.holdingClock = true; }
    this.audio.setSatchel(true);
    this.audio.itemSound('flap');
    this.player.releaseKeys();
    this.sim.stopControlled(this.player.jan.id);
    if (!this.selected || !this.inv.has(this.selected)) this.selected = this.inv.list[0] ?? null;
    this.satchel.show(mode, this.lines.hintText('ui.satchel.hint'));
    if (doing) {
      if (!doing.grabbed) { doing.grabbed = true; this.reached(doing); }
      if (doing.kind === 'take' && doing.h.item) this.selected = doing.h.item;
      this.finish(doing);
    }
    this.refreshTiles();
    this.select(this.selected);
    return true;
  }

  /** Close it; from a conversation's show, as backing out (unless `quiet`, when a new mode opens). */
  closeSatchel(quiet = false): void {
    if (!this.satchel.open) return;
    this.satchel.hide();
    this.views.view(null);
    if (this.holdingClock) { this.sim.releaseClock(); this.holdingClock = false; }
    this.audio.setSatchel(false);
    if (!quiet) this.audio.itemSound('flap');
    const done = this.showDone;
    this.showDone = null;
    this.mode = null;
    this.remarks.clear(); // the satchel's remarks were about its items
    if (done && !quiet) done(null);
  }

  toggleSatchel(): void {
    if (this.satchel.open) this.closeSatchel(); else this.requestSatchel();
  }

  private refreshTiles(): void {
    if (!this.satchel.open) return;
    this.satchel.setTiles(this.inv.list.map((id) => ({ id, name: this.inv.name(id), icon: this.views.icon(id) })), this.held);
    if (this.selected && !this.inv.has(this.selected)) this.selected = this.inv.list[0] ?? null;
    this.select(this.selected);
  }

  /** Select an item in the satchel: it turns in the view, its name and description beside it. */
  select(id: string | null): void {
    if (id && !this.inv.has(id)) return;
    this.selected = id;
    if (!this.satchel.open) return;
    this.views.view(id);
    this.satchel.select(id, id ? this.inv.name(id) : '', id ? this.inv.desc(id) : '');
  }

  get selectedId(): string | null { return this.selected; }

  /** Jan's closer look at an item in the satchel (Ink examine): his remarks, in the panel. */
  look(id: string): void {
    if (!this.inv.has(id)) return;
    this.select(id);
    this.remarks.clear();
    this.sayAside('examine', [id]);
  }

  /** In show mode: show this item (null: back to the conversation's choices). */
  pickToShow(id: string | null): void {
    const done = this.showDone;
    this.showDone = null;
    this.closeSatchel(true);
    this.audio.itemSound('flap');
    done?.(id);
  }

  // ---------------------------------------------------------------- the item in hand

  /** Take an item in hand: the cursor becomes it (the satchel closes). */
  hold(id: string): boolean {
    if (!this.inv.has(id)) return false;
    this.held = id;
    this.closeSatchel();
    this.hud.setHeld(fill('ui.hold.label', { item: this.inv.name(id) }), this.views.icon(id));
    return true;
  }

  /** From a save: no pick-up under way, the satchel shut, the item in hand and the one selected. */
  restore(held: string | null, selected: string | null): void {
    this.cancelAction();
    this.choose(null);
    this.closeSatchel(true);
    this.drop();
    this.remarks.clear();
    this.selected = selected && this.inv.has(selected) ? selected : this.inv.list[0] ?? null;
    if (held && this.inv.has(held)) {
      this.held = held;
      this.hud.setHeld(fill('ui.hold.label', { item: this.inv.name(held) }), this.views.icon(held));
    }
  }

  /** Busy with a hotspot: walking to it, reaching (saves wait). */
  get busy(): boolean { return !!this.action; }

  /** Put the item back in the satchel. */
  drop(): void {
    if (!this.held) return;
    this.held = null;
    this.hud.setHeld(null, null);
    this.hud.setLabel(null);
    this.refreshTiles();
  }

  /** Put two items together (Ink combine): Jan's remarks. The item in hand goes back. */
  combine(a: string, b: string): boolean {
    if (a === b || !this.inv.has(a) || !this.inv.has(b)) return false;
    this.drop();
    this.remarks.clear();
    this.audio.itemSound('use');
    this.sayAside('combine', [a, b]);
    this.refreshTiles();
    return true;
  }

  // ---------------------------------------------------------------- the town

  /** The mouse over the town (desktop): outline and label what is under it. */
  hover(x: number, y: number, on = true): void {
    this.mouse = { x, y, on };
  }

  /** A left-click or tap on the town. True if it was for an item or a hotspot (handled here);
   *  false lets the town have it (walk, a citizen's card). */
  tap(sx: number, sy: number, touch: boolean): boolean {
    if (this.satchel.open || this.conv.open) return false;
    const h = this.hot.pick(sx, sy, touch);
    const c = this.held ? this.citizenAt(sx, sy, touch) : null;
    if (this.held) {
      if (c && (!h || this.nearer(c, h, sx, sy))) { this.useOnCitizen(c, this.held); return true; }
      if (h) { this.useOn(h, this.held); return true; }
      this.choose(null);
      // on Jan himself: he looks at the thing in his hand
      if (this.onJan(sx, sy, touch)) { this.lookInHand(); return true; }
      return false; // walks there, the item stays in hand
    }
    if (!h) { this.choose(null); return false; }
    const other = this.citizenAt(sx, sy, touch);
    if (other && this.nearer(other, h, sx, sy)) { this.choose(null); return false; }
    if (touch && this.chosen !== h) { this.choose(h); return true; }
    this.choose(null);
    this.act(h);
    return true;
  }

  /** Right-click: the item in hand goes back; else look at the hotspot under it from here. */
  context(sx: number, sy: number): boolean {
    if (this.held) { this.drop(); return true; }
    const h = this.hot.pick(sx, sy, false);
    if (!h) return false;
    this.lookAt(h, false);
    return true;
  }

  /** A long press (touch): look at the hotspot under the finger, from here. */
  longPress(sx: number, sy: number): boolean {
    const h = this.hot.pick(sx, sy, true);
    if (!h) return false;
    this.choose(null);
    this.lookAt(h, false);
    if ('vibrate' in navigator) navigator.vibrate?.(20);
    return true;
  }

  /** Riding takes over (a click on the horse, M; riding.ts beforeMount): the item in hand goes
   *  back, the hotspot card closes, a walk to a hotspot or a reach before the hand is there is
   *  called off. False if the hand is already there (that pick-up finishes first). */
  yieldToRide(): boolean {
    if (this.satchel.open || this.conv.open) return false;
    if (this.held) this.drop();
    this.choose(null);
    const a = this.action;
    if (!a) return true;
    if (a.grabbed) return false;
    this.cancelAction();
    return true;
  }

  /** Esc: put the item in hand back, close the hotspot card, or call off the walk to a hotspot
   *  (and the reach, before the hand is there). True if it did something. */
  escape(): boolean {
    if (this.held) { this.drop(); return true; }
    if (this.chosen) { this.choose(null); return true; }
    const a = this.action;
    if (a && !a.grabbed) {
      this.cancelAction();
      this.sim.stopControlled(this.player.jan.id);
      return true;
    }
    return false;
  }

  /** The pointer is on Jan (with something in hand: look at it). */
  private onJan(sx: number, sy: number, touch: boolean): boolean {
    return !!this.renderer.citizenAt(this.janOnly, sx, sy, touch ? 36 : 28);
  }
  private janOnly: Citizen[];

  /** Jan looks at the thing in his hand (Ink examine; it stays in hand). */
  private lookInHand(): void {
    const id = this.held;
    if (!id) return;
    this.cancelAction();
    this.sim.stopControlled(this.player.jan.id);
    this.remarks.clear();
    this.sayAside('examine', [id]);
  }

  /** Touch: the hotspot whose card is up (null: none). */
  private choose(h: Hotspot | null): void {
    this.chosen = h;
    if (!h) { this.hud.hideCard(); return; }
    const primary = h.kind === 'item' ? L('ui.act.take') : null;
    this.hud.showCard(this.hotName(h), primary);
    this.onCard?.();
  }

  private hotName(h: Hotspot): string {
    return h.item ? this.inv.name(h.item) : L(h.def.name ?? h.id);
  }

  /** Its name inside a sentence ("Use the register keys on the register chest"). */
  private hotInline(h: Hotspot): string {
    return h.item ? this.inv.inline(h.item) : L(h.def.inline ?? h.def.name ?? h.id);
  }

  private citizenAt(sx: number, sy: number, touch: boolean): Citizen | null {
    const c = this.renderer.citizenAt(this.sim.citizens, sx, sy, touch ? 36 : 28);
    return c && c !== this.player.jan && !c.hidden ? c : null;
  }

  /** The citizen is nearer the pointer on screen than the hotspot. */
  private nearer(c: Citizen, h: Hotspot, sx: number, sy: number): boolean {
    const p = this.renderer.worldToScreenTo(c.currentX ?? 0, 1.2, c.currentZ ?? 0, this.sp);
    const d = Math.hypot(p.x - sx, p.y - sy);
    const q = this.hot.screenOf(h, this.sp);
    return d < Math.hypot(q.x - sx, q.y - sy);
  }

  /** The obvious action: an item is picked up; a fixed hotspot is looked at (Jan walks over). */
  act(h: Hotspot): boolean {
    return this.start(h.kind === 'item' ? 'take' : 'look', h, null);
  }

  /** Look at a hotspot: from where he stands (`walk` false), or walking over first. */
  lookAt(h: Hotspot, walk: boolean): boolean {
    if (walk) return this.start('look', h, null);
    this.cancelAction();
    this.face(h);
    this.remarks.clear();
    this.sayAside('examine', [h.id]);
    this.unfaceIn = 0.6; // then he stops facing it (update)
    return true;
  }

  /** Use an item on a hotspot: he walks there, reaches, and Ink use_on says what happens. */
  useOn(h: Hotspot, item: string): boolean {
    if (!this.inv.has(item)) return false;
    this.drop();
    return this.start('use', h, item);
  }

  /** Use an item on a person: Jan walks up and the conversation is the reaction. */
  useOnCitizen(c: Citizen, item: string): boolean {
    if (!this.inv.has(item)) return false;
    this.drop();
    this.cancelAction();
    this.remarks.clear();
    return this.conv.talkTo(c, item);
  }

  private start(kind: ActionKind, h: Hotspot, item: string | null): boolean {
    if (!this.hot.active(h)) return false;
    this.cancelAction();
    this.remarks.clear();
    const jan = this.player.jan;
    const from = { x: jan.currentX ?? 0, z: jan.currentZ ?? 0 };
    const stand = standPoint(h, this.sim, from);
    const d = Math.hypot(from.x - stand.x, from.z - stand.z);
    const reach = h.def.reach ?? (h.kind === 'item' ? 'ground' : null);
    const gesture = kind === 'look' ? null : reach === 'table' ? 'reach_table' : 'reach_ground';
    const a: Action = { kind, h, item, phase: 'walk', t: 0, dest: stand, limit: WALK_GIVEUP + d * WALK_PER_M, gesture, grabbed: false, slide: 0 };
    if (d > 0.35 || this.sim.controlState(jan.id)?.inside) {
      if (!this.player.walkTo(stand.x, stand.z)) {
        if (Math.hypot(from.x - h.centre.x, from.z - h.centre.z) > AT_HOTSPOT) { this.onToast?.('ui.reach.none'); return false; }
        this.stopHere(a); // near enough already: reach from here
      } else {
        const s = this.sim.controlState(jan.id);
        a.dest = { x: s?.destX ?? stand.x, z: s?.destZ ?? stand.z };
      }
    } else this.stopHere(a); // there already (perhaps walking on elsewhere): he stops and reaches
    this.action = a;
    return true;
  }

  /** Stop Jan where he is; the action's walk ends there. */
  private stopHere(a: Action): void {
    const id = this.player.jan.id;
    this.sim.stopControlled(id);
    const s = this.sim.controlState(id);
    a.dest = { x: s?.destX ?? this.player.jan.currentX ?? 0, z: s?.destZ ?? this.player.jan.currentZ ?? 0 };
  }

  /** Stop what he was doing with a hotspot (he was sent elsewhere, a conversation opened). */
  cancelAction(): void {
    const a = this.action;
    if (!a) return;
    this.action = null;
    const jan = this.player.jan;
    if (a.gesture && jan.gesture?.name === a.gesture) jan.gesture = undefined;
    jan.faceYaw = undefined;
  }

  private face(h: Hotspot): void {
    const jan = this.player.jan;
    jan.faceYaw = Math.atan2(h.centre.x - (jan.currentX ?? 0), h.centre.z - (jan.currentZ ?? 0));
  }

  private stepAction(dt: number): void {
    const a = this.action!;
    const jan = this.player.jan;
    if (this.conv.active) { this.cancelAction(); return; }
    if (a.phase === 'walk') {
      a.t += dt;
      const s = this.sim.controlState(jan.id);
      if (!s) { this.cancelAction(); return; }
      // sent elsewhere (a tap, WASD): the action is off
      if (s.manual || Math.hypot(s.destX - a.dest.x, s.destZ - a.dest.z) > 0.6) { this.cancelAction(); return; }
      const jx = jan.currentX ?? 0, jz = jan.currentZ ?? 0;
      const there = s.phase === 'IDLE' && !s.inside
        && (Math.hypot(jx - a.dest.x, jz - a.dest.z) < AT_STAND || Math.hypot(jx - a.h.centre.x, jz - a.h.centre.z) < AT_HOTSPOT);
      if (!there) {
        if (a.t > a.limit || (s.phase === 'IDLE' && a.t > 0.5 && !s.inside)) {
          if (s.phase === 'IDLE' && Math.hypot(jx - a.h.centre.x, jz - a.h.centre.z) < AT_HOTSPOT + 0.8) { /* close enough */ } else {
            this.cancelAction();
            this.onToast?.('ui.reach.none');
            return;
          }
        } else return;
      }
      if (!this.hot.active(a.h)) { this.cancelAction(); return; }
      a.phase = 'do';
      a.t = 0;
      if (a.gesture) {
        // how far his hand falls short of it from where he stands: he leans in that much
        const table = a.gesture === 'reach_table';
        const d = Math.hypot(a.h.centre.x - jx, a.h.centre.z - jz);
        a.slide = Math.min(table ? REACH_SLIDE_TABLE : REACH_SLIDE_GROUND, Math.max(0, d - (table ? HAND_TABLE : HAND_GROUND)));
      }
      this.face(a.h);
      if (a.gesture) jan.gesture = { name: a.gesture, t: 0 };
      if (a.kind === 'look') { this.finish(a); return; }
      return;
    }
    // doing it: the gesture plays (the conversation is not running it), the hand reaches.
    // Sent elsewhere before the hand is there (WASD, a tap): it is off, the item stays.
    const s = this.sim.controlState(jan.id);
    if (!a.grabbed && (!s || s.manual || s.phase !== 'IDLE')) { this.cancelAction(); return; }
    a.t += dt;
    const dur = a.gesture ? GESTURES[a.gesture]?.dur ?? 1 : 0.4;
    if (jan.gesture && jan.gesture.name === a.gesture) jan.gesture.t = a.t;
    // He leans in: drawn up to REACH_SLIDE m nearer the thing while his hand goes out and
    // back (the walkable cell he stands on keeps a hand's breadth from a desk). Only where
    // he is drawn: the simulation's position is his own (reset every frame), never no-clip.
    if (s && a.slide > 0) {
      const k = envelope(a.t, dur, 0.35) * a.slide;
      const dx = a.h.centre.x - s.x, dz = a.h.centre.z - s.z, l = Math.hypot(dx, dz) || 1;
      jan.currentX = s.x + (dx / l) * k;
      jan.currentZ = s.z + (dz / l) * k;
    }
    this.face(a.h);
    if (!a.grabbed && a.t >= dur * GRAB_AT) {
      a.grabbed = true;
      this.reached(a);
    }
    if (a.t >= dur) this.finish(a);
  }

  /** The hand is there: the item leaves the town and flies to the satchel; or the use happens. */
  /** The hand is there: the item leaves the town and flies to the satchel, and his remark
   *  (said now: a conversation opening before the gesture ends must not lose it); or the use
   *  happens. */
  private reached(a: Action): void {
    if (a.kind === 'take' && a.h.item) {
      const item = a.h.item;
      const from = this.hot.screenOf(a.h);
      this.hot.take(a.h);
      this.audio.itemSound(this.inv.sound(item));
      const icon = this.views.icon(item);
      this.hud.fly(icon, from, this.satchel.buttonCentre(), () => this.satchel.bump());
      this.story.give(item);
      this.sayAside('pick_up', [item]);
    } else if (a.kind === 'use' && a.item) {
      this.audio.itemSound('use');
      this.sayAside('use_on', [a.h.id, a.item]);
    }
  }

  private finish(a: Action): void {
    this.action = null;
    const jan = this.player.jan;
    if (a.gesture && jan.gesture?.name === a.gesture) jan.gesture = undefined;
    if (a.kind === 'look') this.sayAside('examine', [a.h.id]);
    this.unfaceIn = 0.4;
  }

  /** Run an items knot in its own flow and say its lines as Jan's remarks. */
  private sayAside(knot: string, args: string[]): void {
    this.story.setClock(this.story.dayAt(this.sim.clockHours), this.sim.simTimeHours);
    // what a clue found now came from (journal.ts): the hotspot or the item looked at
    const was = this.story.source, target = args[0] ?? '';
    if (!this.conv.open) this.story.source = this.hot.byId.has(target) ? { kind: 'hotspot', id: target } : { kind: 'item', id: target };
    let out: string[];
    try { out = this.story.aside(knot, args).map((l) => l.id); } finally { this.story.source = was; }
    this.said.push(...out);
    if (this.said.length > SAID_KEPT) this.said.splice(0, this.said.length - SAID_KEPT);
    this.remarks.say(out);
  }

  // ---------------------------------------------------------------- per frame

  update(dt: number): void {
    if (this.action) this.stepAction(dt);
    const jan = this.player.jan;
    if (this.unfaceIn > 0) {
      this.unfaceIn -= dt;
      if (this.unfaceIn <= 0 && !this.action && !this.conv.open) jan.faceYaw = undefined;
    }
    if (this.conv.active) {
      // A conversation (or the walk up to one): the item in hand goes back, the town's
      // satchel closes (the opening's hail waits for it, but anything else that opens one).
      if (this.held) this.drop();
      if (this.conv.open && this.satchel.open && this.mode === 'browse') this.closeSatchel(true);
    }
    if (this.conv.open && this.remarks.busy && !this.satchel.open) this.remarks.clear(); // he talks now
    // the conversation that asked for something to show has gone: the satchel closes
    if (this.satchel.open && this.mode === 'show' && !this.conv.pickingToShow) this.closeSatchel(true);
    if (this.satchel.open) this.views.update(dt);
    // hover (desktop): outline and label what is under the mouse
    const touch = touchDevice();
    let outline: Hotspot | null = this.chosen;
    let kind: LabelKind = null, who: Citizen | null = null, hot: Hotspot | null = null;
    if (!touch && this.mouse.on && !this.satchel.open && !this.conv.open) {
      const mx = this.mouse.x, my = this.mouse.y;
      const h = this.hot.pick(mx, my, false);
      const hc = this.renderer.hoveredCitizen;
      if (this.held) {
        if (hc && hc !== jan && (!h || this.nearer(hc, h, mx, my))) { kind = 'person'; who = hc; } else if (h) { kind = 'use'; hot = h; outline = h; } else if (this.onJan(mx, my, false)) kind = 'self';
      } else if (h && !(hc && hc !== jan && this.nearer(hc, h, mx, my))) { kind = 'name'; hot = h; outline = h; }
    }
    this.hud.setLabel(this.label(kind, who, hot), this.mouse.x, this.mouse.y);
    if (outline && !this.hot.active(outline)) outline = null;
    this.hot.outline(outline);
    this.hot.update();
    if (this.chosen) {
      if (!this.hot.active(this.chosen) || this.conv.open) this.choose(null);
      else {
        const p = this.hot.screenOf(this.chosen, this.sp);
        const px = p.x, py = p.y;
        const top = this.renderer.worldToScreenTo(jan.currentX ?? 0, (jan.y ?? 0) + 1.95, jan.currentZ ?? 0, this.sp).y;
        const feet = this.renderer.worldToScreenTo(jan.currentX ?? 0, jan.y ?? 0, jan.currentZ ?? 0, this.sp);
        this.hud.placeCard(px, py, feet.x, top, feet.y);
      }
    }
    // glints over the items lying near Jan (more often until the first is picked up)
    let n = 0;
    if (!this.satchel.open && !this.conv.open) {
      for (const h of this.hot.list) {
        if (h.kind !== 'item' && !this.markerLead(h.id)) continue;
        if (!this.hot.active(h)) continue;
        if (Math.hypot(h.centre.x - (jan.currentX ?? 0), h.centre.z - (jan.currentZ ?? 0)) > GLINT_RANGE) continue;
        const pt = this.glintPts[n] ?? (this.glintPts[n] = { id: '', x: 0, y: 0 });
        this.hot.screenOf(h, pt);
        if (pt.x < 0 || pt.y < 0 || pt.x > window.innerWidth || pt.y > window.innerHeight) continue;
        pt.id = h.id;
        n++;
      }
    }
    this.hud.updateGlints(this.glintPts, n, dt, this.pickedAny() ? GLINT_EVERY : GLINT_EVERY_FIRST);
    if (n && !this.hinted && !this.conv.active && (this.hintReady?.() ?? true)) {
      this.hinted = true;
      this.onToast?.('hint.items');
    }
  }

  /** A marker hotspot (no model, never outlined: story/items.json `marker`) glints once a lead
   *  points to it and until what it gives is had: the grate with the hook in the satchel, the
   *  grain bin once the miller swore over the purse, the yard door with the key, the mark over
   *  Pod Kotłem's door and the bales with the note's wax (the bales with the thread too). */
  private markerLead(id: string): boolean {
    const f = this.story.flags, c = this.story.clues, has = (i: string) => this.inv.has(i);
    switch (id) {
      case 'wheel_grate': return has('I15') && !f.has('key_fished');
      case 'grain_bin': return f.has('bartosz_pressed') && !f.has('purse_found') && !has('I7') && !f.has('promised_bartosz');
      case 'lodgings_door': return has('I16') && !f.has('lodgings_open');
      case 'kettle_mark': return has('I8') && !c.has('C7');
      case 'bales': return (has('I8') && !c.has('C7')) || (has('I9') && !c.has('C9'));
      default: return false;
    }
  }

  /** Something has been picked up in the town (the glints slow down then). */
  private pickedAny(): boolean {
    if (this.picked) return true;
    for (const h of this.hot.list) if (h.kind === 'item' && this.hot.taken(h)) return (this.picked = true);
    return false;
  }
  private picked = false;

  /** The hover label, built again only when what it says changes. */
  private label(kind: LabelKind, who: Citizen | null, hot: Hotspot | null): string | null {
    const l = this.lastLabel;
    if (kind === l.kind && who === l.who && hot === l.hot && this.held === l.held && this.story.flags.size === l.flags) return l.text;
    l.kind = kind; l.who = who; l.hot = hot; l.held = this.held; l.flags = this.story.flags.size;
    const item = this.held ? this.inv.inline(this.held) : '';
    l.text = kind === 'person' && who && this.held
      ? fill(this.inv.verb(this.held) === 'give' ? 'ui.act.give' : 'ui.act.show', { item, who: who.name })
      : kind === 'use' && hot ? fill('ui.act.use', { item, target: this.hotInline(hot) })
      : kind === 'self' ? fill('ui.act.lookat', { item })
      : kind === 'name' && hot ? this.hotName(hot) : null;
    return l.text;
  }
  private lastLabel: { kind: LabelKind; who: Citizen | null; hot: Hotspot | null; held: string | null; flags: number; text: string | null } =
    { kind: null, who: null, hot: null, held: null, flags: -1, text: null };
  private glintPts: { id: string; x: number; y: number }[] = [];
  private sp = { x: 0, y: 0 };
  /** Seconds until Jan stops facing what he looked at. */
  private unfaceIn = 0;

  /** For tests (__lublin.game.items()). */
  debugState() {
    const jan = this.player.jan;
    return {
      satchel: this.inv.list,
      open: this.satchel.open,
      mode: this.satchelMode,
      selected: this.selected,
      viewing: this.views.viewingId,
      icons: this.views.iconCount,
      held: this.held,
      cursor: this.hud.cursor,
      chip: this.hud.chip.style.display !== 'none',
      label: this.hud.labelText,
      card: this.hud.cardOpen ? this.chosen?.id ?? null : null,
      outlined: this.hot.outlinedId,
      outlineMeshes: this.hot.outlineMeshes,
      action: this.action ? { kind: this.action.kind, hotspot: this.action.h.id, phase: this.action.phase, t: +this.action.t.toFixed(2) } : null,
      remark: this.remarks.now,
      remarks: [...this.remarks.history],
      said: [...this.said],
      flights: this.hud.flights,
      hotspots: this.hot.list.map((h) => ({ id: h.id, active: this.hot.active(h), taken: this.hot.taken(h) })),
      clues: [...this.story.clues],
      flags: [...this.story.flags],
      clockHeld: this.sim.clockHeld,
      janGesture: jan.gesture?.name ?? null,
      janFace: jan.faceYaw ?? null,
    };
  }
}
