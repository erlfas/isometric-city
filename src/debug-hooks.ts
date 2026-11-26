import { LINEUP_ROW, LINEUP_ROW_GAP, LINEUP_STEP, type ThreeIsometricRenderer } from './engine/three-renderer';
import type { ClosurePass, ControlState, SimulationEngine } from './engine/simulation';
import type { Soundscape } from './engine/audio';
import type { Citizen } from './types';
import type { Player } from './game/player';
import type { Gates } from './game/gates';
import * as THREE from 'three';
import { roomCentre } from './engine/interiors';

/**
 * Dev-only camera hooks for screenshots and debugging (installed only under `vite dev`).
 *
 * URL hash, applied on load and on every hash change:
 *   #cam=x,z[,zoom[,quadrant]]        world position; zoom = world units visible vertically
 *                                    (mouse wheel allows 8-90; here anything, e.g. 3.5 for faces)
 *   #model=house_timber_log[,n[,zoom[,quadrant]]]   n-th placed instance of a model (default 0)
 *   append &pause to pause the simulation, &hour=12 to set the sim clock
 *   &lineup=char_tanner[,n[,work|walk]]   stand n citizens of a character model in rows of 6 at
 *                                    the view centre (needs &pause); work loop or walk in place.
 *                                    Without cam/model it frames open ground, zoomed to fit all n.
 *   &door=house_baker[,n[,k[,zoom]]]  camera on the k-th door of the n-th placed building of a
 *                                    model, from the side it faces; the door is held open
 *   &follow=walk[,zoom]             camera follows the first visible walking citizen (polls
 *                                    until one walks); or follow=<index|id>[,zoom]; follow=inside
 *                                    picks someone indoors (the cutaway opens their building)
 *   &showcase=tree_oak,tree_pine,...   clones of loaded models side by side across the screen at
 *                                    the cam point (with cam=x,z,zoom[,q]); placed or not
 *   &fish=N                         N times as many fish jumps / rises on the river in view
 *   &cutaway=<parcelId | model[,n[,zoom[,quadrant[,storey]]]]>   look into a building (roof
 *                                    faded, furniture and people inside shown; storey 1 = the
 *                                    upper floor), camera on it unless cam/model given
 *   &inspect=<index|id>             the registry inspector (needs, schedule, Track Citizen) for
 *                                    one citizen; a developer tool, not on the player's screen
 *   &jan=x,z[,zoom]                 Jan walks to (x, z) (camera back on him), at that zoom;
 *                                    jan=,,69 only zooms
 *   &ride=1[,zoom] | ride=mounted   Siwek saddled at the stable's yard post, Jan beside him (or
 *                                    in the saddle): src/game/riding.ts; game.ride (RideDebug)
 *
 * The camera stays on Jan (renderer.focusCitizen); cam= / model= / door= / cutaway= free it
 * until the player moves him, follow= overrides it.
 *
 * window.__lublin: { renderer, sim, audio, ready, snapTo(x,z,zoom?,q?), find(model), stats(), game }
 *   game: Jan and the gates (GameDebug below): jan(), walkTo(x,z,run?), enter(parcel|model,n),
 *         steer(dx,dz), restInBed(), openWicket(gateId,until?), gateState(), toast(), card(),
 *         tap(sx,sy,run?), screenOf(x,z); conversations: talk(id,now?), choose(n), advance(),
 *         close(), dialogue(), opening(), storyVar(name), availability(id) (scripts/dialogue_check.mjs);
 *         items: items(), pickUp(hotspot), lookAt(hotspot,walk?), examine(item), satchel(open?),
 *         select(item), hold(item), drop(), useOn(target,item?), combine(a,b), showItem(item|null),
 *         give(item), teleport(x,z), hotspotScreen(id), hotspotStand(id), tileScreen(item),
 *         satchelButton(), hotspotPlacements(id), setFlag(name) (scripts/items_check.mjs)
 *   #opening                        play the new game's opening (E1 at the wagon) even with
 *                                    other parameters (no title screen, no saves); any other hash
 *                                    skips it and the title screen (M1's start, never saved)
 *   #title                          the title screen (as with no hash): Continue / New game, saving on
 *   __lublin.game.journal, .save, .sleep, .title(), .clock(): the journal, the save slot and
 *         autosave, sleep, the title screen, the clock (M4, scripts/save_check.mjs)
 *   audio.debugState(): context state, music, crowd level, audible workshops
 * Read any of it from a script: node scripts/probe.mjs "<hash>" "__lublin.stats()"
 * `ready` turns true after the first frame with the scene populated.
 */
/** x, z, zoom: open paving with no walls between the row and the camera at the default
 *  rotation (checked by screenshot); zoom close enough to judge faces. */
const LINEUP_SPOT = [-15.5, -25.5, 3.5] as const;

/** `__lublin.game` (built in main.ts): Jan and the gates, for scripts (scripts/jan_check.mjs). */
export interface GameDebug {
  player: Player;
  gates: Gates;
  /** Jan's phase, position, destination, gait, pose (sim.controlState). */
  jan(): ControlState | null;
  walkTo(x: number, z: number, run?: boolean): boolean;
  /** Into a building by parcel id or model[,n] (its door nearest Jan). */
  enter(id: string, n?: number): boolean;
  /** WASD by hand: a world direction, (0, 0) stops. */
  steer(dx: number, dz: number): void;
  /** To his own bed, lying there (sim.restInBed). */
  restInBed(): boolean;
  openWicket(gateId: string, until?: number): boolean;
  gateState(): { id: string; shut: boolean; pass: ClosurePass | null; barred: boolean }[];
  /** The toast over Jan now, or null. */
  toast(): string | null;
  /** Id of the citizen whose card is shown, or null. */
  card(): string | null;
  /** A left-click / tap at a screen point (run: double-click / Shift+click). */
  tap(sx: number, sy: number, run?: boolean): void;
  /** Screen point of a ground point. */
  screenOf(x: number, z: number): { x: number; y: number };
  /** Talk to a citizen (id) or a story speaker (speakers.json id, e.g. watch_day): Jan walks
   *  up and the conversation opens (src/game/conversation.ts); now = open it where they stand. */
  talk(id: string, now?: boolean): boolean;
  /** Pick choice n (1-based, as numbered on the panel). */
  choose(n: number): boolean;
  /** Go on to the next line (click / Space); force (default true) skips the double-click guard. */
  advance(force?: boolean): void;
  /** End the conversation (Esc). */
  close(): void;
  /** The conversation: state, partner, knot, current line id, choices (n, id, text), history. */
  dialogue(): ReturnType<import('./game/conversation').Conversation['debugState']>;
  /** The opening (E1): phase and the warden's citizen id. */
  opening(): { phase: string; warden: string | null };
  /** An Ink variable (e.g. e1_done, letter_shown). */
  storyVar(name: string): unknown;
  /** Null if Jan can talk to this citizen now, else the line id saying why not. */
  availability(id: string): string | null;
  // ---- items (M3, src/game/items-play.ts; scripts/items_check.mjs)
  /** The satchel, the item in hand, hotspots, the remark said now and all said, clues, flags,
   *  the clock hold, the cursor, the label, the outline, Jan's gesture and facing. */
  items(): ReturnType<import('./game/items-play').ItemPlay['debugState']>;
  /** The left-click on a hotspot (story/items.json id): walk there and pick it up / look. */
  pickUp(hotspotId: string): boolean;
  /** Look at a hotspot: from where he stands, or walking over first. */
  lookAt(hotspotId: string, walk?: boolean): boolean;
  /** "Look" at an item in the satchel (Ink examine); returns the first remark's id. */
  examine(itemId: string): string | null;
  /** Open (true), close (false) or toggle the satchel; returns its mode or null. */
  satchel(open?: boolean): string | null;
  select(itemId: string): string | null;
  /** Take an item in hand (cursor-as-item). */
  hold(itemId: string): boolean;
  /** Put the item in hand back. */
  drop(): void;
  /** Use an item (default: the one in hand) on a hotspot id, a citizen id or a story speaker id. */
  useOn(target: string, itemId?: string): boolean;
  combine(a: string, b: string): boolean;
  /** The accusation's ending (M6): its name once Ink called ending(), the end card and its
   *  button, whether the slot keeps the game from before the accusation (and that save's clock,
   *  which the slot must hold after the ending), the epilogue's line id, the clock held under
   *  the card, who / how / why. */
  ending(): { name: string | null; card: boolean; button: { x: number; y: number } | null; kept: boolean;
    keptClock: number | null; text: string | null; held: boolean; accused: string[] };
  /** In a conversation's "Show him something...": show this item (null: back). */
  showItem(itemId: string | null): void;
  /** Put an item in the satchel (debug). */
  give(itemId: string): void;
  /** Put Jan down at a walkable point at once (a long walk skipped). */
  teleport(x: number, z: number): boolean;
  hotspotScreen(hotspotId: string): { x: number; y: number } | null;
  hotspotStand(hotspotId: string): { x: number; z: number } | null;
  /** A satchel tile's middle on screen (open satchel), the satchel button's. */
  tileScreen(itemId: string): { x: number; y: number } | null;
  satchelButton(): { x: number; y: number };
  /** A hotspot's placements (static batches): index, hidden by the story, handed to the
   *  cutaway (cut away or ghosted), drawn in the batches now. */
  hotspotPlacements(hotspotId: string): { i: number; hidden: boolean; cut: boolean; drawn: boolean }[];
  /** Set a story flag as the game would (checks). */
  setFlag(name: string): void;
  /** Riding (stable plan M6, src/game/riding.ts; scripts/ride_check.mjs). */
  ride: RideDebug;
  // ---- journal, sleep, saving, title (M4; scripts/save_check.mjs)
  journal: {
    /** Open, tab, unread, clock hold, the entries, the proof sets, the verdict, the shown text. */
    state(): ReturnType<import('./game/journal-play').JournalPlay['debugState']>;
    /** As J / the button: false (with a toast) while talking. */
    open(tab?: JournalTab): boolean;
    close(): void;
    tab(t: JournalTab): void;
    tabScreen(t: JournalTab): { x: number; y: number } | null;
    button(): { x: number; y: number };
    view(): import('./game/ui/journal-panel').JournalView;
    /** Jan writes on his tablet for ms (as when a clue's toast shows; state().writing). */
    write(ms?: number): void;
    /** A clue of case.json written in as Ink's add_clue would (no source); false if had. */
    clue(id: string): boolean;
  };
  save: {
    /** The save as it would be written now. */
    gather(): SaveData;
    /** Write the slot now (quiet or not); the data, or null if storage failed. */
    write(): SaveData | null;
    read(): import('./game/save').SlotRead;
    /** Put the game into a saved state (as Continue does). */
    apply(d: SaveData): void;
    clear(): void;
    /** A quiet moment (an autosave may happen now). */
    quiet(): boolean;
    auto(): { enabled: boolean; count: number; lastReason: string; waiting: string | null; failures: number };
    /** Would this pass the load checks (types and ranges)? */
    valid(d: unknown): boolean;
    /** The shown-once hints and the day of the last vespers thought. */
    hints(): { journal: boolean; items: boolean; ride: boolean; remindedDay: number };
    /** Run the autosave timer on by this many seconds. */
    advance(secs: number): void;
    portraits(): string[];
  };
  sleep: {
    /** The bed button: to bed, then the night (false: not at home, or busy). */
    request(): boolean;
    /** Called off on the way to bed. */
    cancel(): void;
    /** The night at once (he must be at home): no walk, no fade. */
    night(): boolean;
    state(): { phase: string; nights: number; lastSkip: number; atHome: boolean; button: boolean };
    button(): { x: number; y: number };
  };
  /** The title screen (hash #title or none), or null when it was skipped. */
  title(): { open: boolean; continue: { x: number; y: number; disabled: boolean }; new: { x: number; y: number; disabled: boolean };
    settings: { x: number; y: number; disabled: boolean }; keep: { x: number; y: number; disabled: boolean };
    newLabel: string; note: string } | null;
  /** The sim clock (unwrapped hours), the hour, the story's day, the hold, the story's start. */
  clock(): { clock: number; hour: number; day: number; held: boolean; start: { clock: number; hour: number } };
  /** The story's cast and events (M5, src/game/events.ts; scripts/story_events_check.mjs). */
  story: {
    /** Hash `story=f1,f2&day=N`: now is story day N, the flags set (a day ago), events synced. */
    hash(flags: string[], day?: number): void;
    events(): StoryEventsState;
    /** The cast: speaker, citizen, name, kit, place, state, the override's place. */
    cast(): { speaker: string; id: string; name: string; trade: string; kit: string; x: number; z: number; state: string;
      hidden: boolean; override: string | null }[];
    citizens(): Citizen[];
    /** Step the game (no frames) for up to secs real seconds (= sim minutes), or until
     *  `until(events)` (checked once a sim minute): seconds taken, -1 if never. */
    step(secs: number, until?: (s: StoryEventsState) => boolean): number;
  };
}

type StoryEventsState = ReturnType<import('./game/events').StoryEvents['debugState']>;

type JournalTab = import('./game/ui/journal-panel').JournalTab;
type SaveData = import('./game/save').SaveData;

type Riding = import('./game/riding').Riding;
type RideState = import('./game/riding').RideState;
/** `__lublin.game.ride` (built in main.ts). */
export interface RideDebug {
  /** Status, gait, speed, place, route, tie, clearance under the horse, crew job, camera zoom factor. */
  state(): ReturnType<Riding['debugState']>;
  /** Hash ride=1: Siwek saddled at the yard post, Jan at his side (mounted: in the saddle). */
  give(mounted?: boolean): boolean;
  /** The stablemaster's horse("lend") / horse("return"). */
  lend(): void;
  giveBack(): void;
  /** Walk to the horse and get up; get down. */
  mount(): boolean;
  dismount(): boolean;
  /** In the saddle: ride to a point (run: one gait faster). False (with a toast) if a horse cannot. */
  rideTo(x: number, z: number, run?: boolean): boolean;
  setGait(g: number): number;
  /** The save field (plain data) and back. */
  save(): RideState;
  restore(s: RideState): void;
  /** Put the horse (and Jan, mounted) at a rideable point at once. */
  teleport(x: number, z: number): boolean;
  /** Left this many sim hours longer (the LEAVE_H rule). */
  age(hours: number): void;
  /** Steer the horse by hand (a world direction, as WASD would); (0, 0) lets go. */
  steer(dx: number, dz: number): void;
  /** A rideable cell within r m of (x, z). */
  nearRideable(x: number, z: number, r: number): boolean;
  /** The clearance map at a point: rideable, clearance (m), inside the walls, gate index (-1). */
  rideable(x: number, z: number): { ok: boolean; clearance: number; town: boolean; gate: number };
  /** A random rideable point rMin..rMax m from (x, z) with room around it, or null. */
  randomPoint(seed: number, x: number, z: number, rMin?: number, rMax?: number): { x: number; z: number } | null;
  /** The threshold measured: rideable area and places reached per clearance threshold. */
  measure(ts: number[]): { buildMs: number; threshold: number; rows: Record<string, unknown>[] };
  /** The hitching posts: the place a horse tied there stands (null: no room), the gate they serve. */
  posts(): { id: string; x: number; z: number; rideable: boolean; place: { x: number; z: number; yaw: number } | null; gate: string | null }[];
  /** The route he is following (x, z pairs). */
  route(): number[];
  /** In the saddle: ride to the door of the building with doors nearest (x, z) (the door
   *  rideTo picks for a click on its middle); that door. */
  rideToBuilding(x: number, z: number): { ok: boolean; b: string; door: { x: number; z: number; ax: number; az: number; nx: number; nz: number } } | null;
  /** Step the game (no frames) up to secs, or until `until(state)`: seconds taken, -1 if never. */
  step(secs: number, until?: (s: ReturnType<Riding['debugState']>) => boolean): number;
  horseScreen(): { x: number; y: number } | null;
  hud(): { shown: boolean; gait: string; down: unknown; slower: unknown; faster: unknown };
  crew(): unknown;
  /** A keydown to the riding keys (M, Shift, Control): true if used. */
  key(code: string, key?: string): boolean;
}

export interface DebugExtras {
  inspect: (c: Citizen) => void;
  game: GameDebug;
}

export function installDebugHooks(renderer: ThreeIsometricRenderer, sim: SimulationEngine, audio: Soundscape,
  extras?: DebugExtras): void {
  const api = {
    renderer,
    sim,
    audio,
    game: extras?.game,
    ready: false,
    snapTo: (x: number, z: number, zoom?: number, q?: number) => renderer.snapTo(x, z, zoom, q),
    find: (model: string) => renderer.findInstances(model),
    /** Last frame's draw calls and triangles (incl. shadow pass), the citizens' share of those
     *  triangles for one pass, citizens per character model, and placed instances per
     *  building model (0 = loaded but never placed: check before relying on a model). */
    stats: () => {
      const { calls, triangles } = renderer.renderer.info.render;
      const models: Record<string, number> = {};
      for (const c of sim.citizens) {
        const m = renderer.getCitizenArchetype(c);
        models[m] = (models[m] ?? 0) + 1;
      }
      return { calls, triangles, citizenTrianglesPerPass: renderer.citizenTriangles(),
        crowd: renderer.crowdStats(), citizens: sim.citizens.length, models, placed: renderer.placedCounts(),
        nav: sim.navStats() };
    },
    /** Navigation only: grid build, routes (computed / cached / straight / failed), phases. */
    nav: () => sim.navStats(),
    /** Wind in the trees (wind.ts): set .strength (0 calm, 1 breeze, 2 strong), .direction, .variation. */
    wind: renderer.wind,
    /** River water (river.ts): ripples, fish, flotsam; the object itself is renderer.river (jumpFish, addRipple, flowAt). */
    river: () => renderer.river?.stats() ?? null,
    /** One citizen's runtime state (index or id). */
    citizen: (k: number | string) => {
      const c = typeof k === 'number' ? sim.citizens[k] : sim.citizens.find((x) => x.id === k);
      if (!c) return null;
      const { id, name, trade, state, currentTask, currentX, currentZ, y, hidden, isMoving, gait, activityAnim } = c;
      return { id, name, trade, state, currentTask, currentX, currentZ, y, hidden, isMoving, gait, activityAnim };
    },
  };
  (window as unknown as { __lublin: typeof api }).__lublin = api;

  const num = (s: string | undefined) => (s === undefined || s === '' ? undefined : Number(s));
  let showcaseGroup: THREE.Group | null = null;
  /** Camera quadrant that looks at a wall with outward normal (nx, nz) most squarely. */
  const facing = (nx: number, nz: number) => {
    let q = 0, best = -2;
    for (let i = 0; i < 4; i++) {
      const yaw = (i * Math.PI) / 2 + Math.PI / 4;
      const dot = nx * Math.sin(yaw) + nz * Math.cos(yaw);
      if (dot > best) { best = dot; q = i; }
    }
    return q;
  };

  const apply = () => {
    const params = new URLSearchParams(location.hash.slice(1));
    const cam = params.get('cam');
    const model = params.get('model');
    if (cam) {
      const [x, z, zoom, q] = cam.split(',');
      renderer.snapTo(Number(x), Number(z), num(zoom), num(q));
    } else if (model) {
      const [name, n, zoom, q] = model.split(',');
      const hits = renderer.findInstances(name);
      const hit = hits[num(n) ?? 0];
      if (hit) renderer.snapTo(hit.x, hit.z, num(zoom) ?? 20, num(q));
      else console.warn(`[debug] no instance ${n ?? 0} of model "${name}" (found ${hits.length})`);
    }
    if (params.has('pause') && !sim.isPaused) sim.togglePause();
    const hour = num(params.get('hour') ?? undefined);
    if (hour !== undefined) sim.setTime(hour);
    // &story=flag1,flag2&day=N: the story's day and flags (M5), the events under way seated
    const storyFlags = params.get('story'), storyDay = num(params.get('day') ?? undefined);
    if (extras && (storyFlags !== null || storyDay !== undefined)) {
      extras.game.story.hash((storyFlags ?? '').split(',').filter(Boolean), storyDay);
    }
    // &fish=N: N times as many fish jumps and rises on the river (screenshots of them).
    if (renderer.river) renderer.river.fishRate = num(params.get('fish') ?? undefined) ?? 1;
    const door = params.get('door');
    if (door) {
      // n-th building of a model, k-th door: camera on the side the door faces, held open.
      const [name, n, k, zoom] = door.split(',');
      const b = sim.buildings.byModel.get(name)?.[num(n) ?? 0];
      const d = b?.doors[num(k) ?? 0];
      if (d) {
        const q = facing(d.nx, d.nz);
        // Centre the screen on the doorway's middle: the ground point behind it on the
        // camera ray (pitch 35.26 deg: 1.414 m back per metre up).
        const yaw = (q * Math.PI) / 2 + Math.PI / 4;
        const back = (d.y + d.h * 0.5) * 1.414;
        renderer.snapTo(d.x - Math.sin(yaw) * back, d.z - Math.cos(yaw) * back, num(zoom) ?? 9, q);
        sim.pinDoor(d, true);
      } else console.warn(`[debug] no door ${k ?? 0} on building ${n ?? 0} of "${name}"`);
    }
    const cut = params.get('cutaway');
    renderer.peek = null;
    renderer.peekStorey = 0;
    if (cut) {
      // A parcel id, or model[,n]: look into that building (camera on it unless cam/model set).
      const [name, n, zoom, q, storey] = cut.split(',');
      const b = sim.buildings.byParcel.get(name) ?? sim.buildings.byModel.get(name)?.[num(n) ?? 0];
      if (b) {
        renderer.peek = b;
        renderer.peekStorey = num(storey) ?? 0;
        const d = b.doors[0];
        if (!cam && !model) {
          // Centre on the open room: its floor centre, slid back along the view ray to the
          // ground (pitch 35.26 deg: 1.414 m per metre up).
          const qq = num(q) ?? (d ? facing(d.nx, d.nz) : 0);
          const it = b.interior;
          const c = it ? roomCentre(it, Math.min(renderer.peekStorey, it.rooms.length - 1), new THREE.Vector3())
            : new THREE.Vector3(b.x, b.y, b.z);
          const yaw = (qq * Math.PI) / 2 + Math.PI / 4, back = (c.y + 1) * 1.414;
          renderer.snapTo(c.x - Math.sin(yaw) * back, c.z - Math.cos(yaw) * back, num(zoom) ?? 22, qq);
        }
      } else console.warn(`[debug] cutaway: no building "${cut}"`);
    }
    const follow = params.get('follow');
    if (follow) {
      // A citizen index / id, or "walk" = the first visible citizen walking (waits for one).
      const [who, zoom] = follow.split(',');
      const pick = () => (who === 'walk'
        ? sim.citizens.find((c) => c.isMoving && !c.hidden)
        // inside: someone in a furnished building; after 5 s anyone indoors
        : who === 'inside' ? (sim.citizens.find((c) => sim.insideOf(c)?.b.interior)
          ?? (tries > 20 ? sim.citizens.find((c) => c.hidden && sim.insideOf(c)) : undefined))
        : /^\d+$/.test(who) ? sim.citizens[Number(who)] : sim.citizens.find((c) => c.id === who));
      let tries = 0;
      const t = setInterval(() => {
        const c = pick();
        if (c || ++tries > 120) clearInterval(t);
        if (!c) return;
        renderer.snapTo(c.currentX ?? 0, c.currentZ ?? 0, num(zoom) ?? 16);
        renderer.followingCitizen = c;
      }, 250);
    }
    const inspect = params.get('inspect');
    if (inspect && extras) {
      const c = /^\d+$/.test(inspect) ? sim.citizens[Number(inspect)] : sim.citizens.find((x) => x.id === inspect);
      if (c) extras.inspect(c); else console.warn(`[debug] inspect: no citizen "${inspect}"`);
    }
    // &ride=1: Siwek saddled at the stable's yard post, Jan beside him (ride=mounted: in the
    // saddle), the camera on him (stable plan M6, src/game/riding.ts)
    const ride = params.get('ride');
    if (ride && extras) {
      const [how, zoom] = ride.split(',');
      if (extras.game.ride.give(how === 'mounted')) {
        const j = extras.game.jan();
        if (j && !cam && !model) renderer.snapTo(j.x, j.z, num(zoom) ?? 14);
        renderer.recentre();
      } else console.warn('[debug] ride: no horse or no yard post');
    }
    const jan = params.get('jan');
    if (jan && extras) {
      const [x, z, zoom] = jan.split(',');
      if (x && z) extras.game.walkTo(Number(x), Number(z));
      if (Number(zoom) > 0) renderer.zoom = renderer.targetZoom = Number(zoom);
    }
    // Showcase: loaded models (placed or not) side by side across the screen at the cam point.
    showcaseGroup?.removeFromParent();
    showcaseGroup = null;
    const show = params.get('showcase');
    if (show) {
      const [sx, sz, , sq] = (cam ?? '0,0').split(',').map(Number);
      const yaw = ((sq || 0) * Math.PI) / 2 + Math.PI / 4;
      const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
      const group = new THREE.Group();
      group.name = 'showcase';
      const items = show.split(',').map((n) => renderer.models.get(n)).filter((m): m is THREE.Group => !!m);
      const box = new THREE.Box3();
      const widths = items.map((m) => {
        box.setFromObject(m);
        return Math.max(box.max.x - box.min.x, box.max.z - box.min.z) * 0.85;
      });
      let x = -widths.reduce((a, b) => a + b, 0) / 2;
      items.forEach((m, k) => {
        x += widths[k] / 2;
        const c = m.clone();
        c.position.set(sx + right.x * x, 0, sz + right.z * x);
        group.add(c);
        x += widths[k] / 2;
      });
      renderer.scene.add(group);
      showcaseGroup = group;
      (renderer as unknown as { shadowDirty: boolean }).shadowDirty = true;
    }
    const lineup = params.get('lineup');
    if (lineup) {
      if (!cam && !model) renderer.snapTo(LINEUP_SPOT[0], LINEUP_SPOT[1], LINEUP_SPOT[2]);
      const [arch, n, mode] = lineup.split(',');
      const m = mode === 'work' || mode === 'walk' ? mode : 'idle';
      // lineup=cast: the story's cast (M5), whatever their kits
      const got = arch === 'cast' && extras ? renderer.lineup(extras.game.story.citizens(), '*', num(n) ?? 12, m)
        : renderer.lineup(sim.citizens, arch, num(n) ?? 8, m);
      if (!got) console.warn(`[debug] lineup: no citizens use "${arch}"`);
      else if (!cam && !model) {
        // Zoom out until the whole block fits: the widest row across, and each row behind
        // the first rises LINEUP_ROW_GAP * sin(35°) on screen.
        const aspect = innerWidth / innerHeight || 16 / 9;
        const cols = Math.min(got, LINEUP_ROW), rows = Math.ceil(got / LINEUP_ROW);
        const zoom = Math.max(LINEUP_SPOT[2], ((cols - 1) * LINEUP_STEP + 1.2) / aspect,
          LINEUP_SPOT[2] + (rows - 1) * LINEUP_ROW_GAP * 0.6);
        renderer.snapTo(LINEUP_SPOT[0], LINEUP_SPOT[1], zoom);
      }
    }
  };

  window.addEventListener('hashchange', apply);
  apply();
  requestAnimationFrame(() => requestAnimationFrame(() => { api.ready = true; }));
}
