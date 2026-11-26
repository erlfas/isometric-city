import type { CityPlan, Citizen } from './types';
import { ThreeIsometricRenderer } from './engine/three-renderer';
import { SpatialHashGrid } from './engine/spatial-hash';
import { SimulationEngine } from './engine/simulation';
import { NavGrid } from './engine/nav-grid';
import { GroundPatches } from './engine/ground-patches';
import { channelQuads, riverFrames } from './engine/river-course';
import { bridgeOpenings, raceQuads } from './engine/riverside';
import { BuildingIndex, type Building } from './engine/building-anchors';
import type * as THREE from 'three';
import { talkLine, barkLine } from './engine/chatter';
import { Soundscape, type Listener } from './engine/audio';
import { Birds, installBirdDebug, treeSizes } from './engine/birds';
import { Wildlife, installWildlifeDebug } from './engine/wildlife';
import { Horses, installHorseDebug } from './engine/horses';
import { Wagon, installWagonDebug } from './engine/wagon';
import { StableCrew } from './engine/stable-crew';
import { UIController } from './ui/inspector';
import { TouchGestureManager } from './engine/touch';
import { addJan, Player, SPAWN_QUADRANT, SPAWN_ZOOM } from './game/player';
import { Gates } from './game/gates';
import { Interact } from './game/interact';
import { CitizenCard } from './game/ui/citizen-card';
import { Toast } from './game/ui/toast';
import { GroundRing } from './game/ground-ring';
import { Lines } from './game/lines';
import { GameStory } from './game/story';
import { Portraits } from './game/portraits';
import { DialoguePanel } from './game/ui/dialogue-panel';
import { Conversation } from './game/conversation';
import { Opening } from './game/opening';
import { Inventory, loadItems } from './game/inventory';
import { Hotspots, placeHotspots, standPoint } from './game/hotspots';
import { ItemViews } from './game/item-views';
import { Remarks } from './game/remarks';
import { ItemPlay } from './game/items-play';
import { SatchelPanel } from './game/ui/satchel-panel';
import { ItemHud } from './game/ui/item-hud';
import { Riding } from './game/riding';
import { RideHud } from './game/ui/ride-hud';
import { Journal, loadCase, timeText } from './game/journal';
import { JournalPlay } from './game/journal-play';
import { JournalPanel, JOURNAL_TABS } from './game/ui/journal-panel';
import { AutoSave, LOAD_FAILED_KEY, SaveSlot, applySave, gatherSave, validSave, type SaveData, type SaveDeps } from './game/save';
import { Sleep } from './game/sleep';
import { TitleScreen } from './game/ui/title-screen';
import { EndCard, isEnding } from './game/ui/end-card';
import { fill } from './game/inventory';
import { L } from './game/lines';
import { Cast } from './game/cast';
import { StoryEvents } from './game/events';
import type { GameDebug } from './debug-hooks';

async function bootstrap() {
  console.log('[Lublin 1392] Bootstrapping high-fidelity 3D medieval city simulation...');

  // 1. Fetch decoupled city plan IR
  const response = await fetch('/city_plan.json');
  if (!response.ok) {
    throw new Error(`Failed to load city_plan.json: ${response.statusText}`);
  }
  const plan: CityPlan = await response.json();
  // The story (compiled Ink) and every line of text it shows (scripts/build_story.mjs).
  // The items and the hotspots in the town (story/items.json, M3).
  // The case (story/case.json, M4): the journal's clues, proof sets and places.
  const [story, lines, itemsData, caseData] = await Promise.all([GameStory.load(), Lines.load(), loadItems(), loadCase()]);
  // The game starts on the title screen (M4: Continue / New game / Settings); New game opens at
  // the wagon (E1, src/game/opening.ts). Developer views (any debug hash, debug-hooks.ts) skip
  // both and keep M1's start, unsaved, so screenshots and perf runs are as before; `#opening`
  // forces the opening (no title, no saves), `#title` the title screen (and saving).
  const hashParams = new URLSearchParams(location.hash.slice(1));
  const titleMode = !import.meta.env.DEV || location.hash.length <= 1 || hashParams.has('title');
  const playOpening = !titleMode && hashParams.has('opening');

  // 2. Setup Canvases
  const webglCanvas = document.getElementById('webgl-canvas') as HTMLCanvasElement;
  const overlayCanvas = document.getElementById('overlay-canvas') as HTMLCanvasElement;
  const overlayCtx = overlayCanvas.getContext('2d')!;

  // 3. Initialize Three.js Isometric Renderer
  const threeRenderer = new ThreeIsometricRenderer(webglCanvas);

  // Show loading indicator
  const tickerEl = document.getElementById('event-ticker-text');
  if (tickerEl) tickerEl.textContent = 'Loading 31 Blender-compiled 3D GLB models into GPU memory...';

  // Load all 31 Blender-authored GLB assets
  await threeRenderer.loadAllModels();

  // Populate city scene with Town Hall, Cloth Hall, Market Stalls, Curtain Walls, 580 Parcels, and Trees
  // (and the story's items and hotspot props, in the same batches: src/game/hotspots.ts).
  let hotspotPlaced = new Map<string, number[]>();
  threeRenderer.populateCityScene(plan, (place) => { hotspotPlaced = placeHotspots(itemsData, place); });

  if (tickerEl) {
    tickerEl.textContent = 'King Władysław II Jagiełło confirms the royal fair privileges. Over 1,500 burghers and foreign merchants gather at the Market Square.';
  }

  // 4. Initialize Simulation & Audio Engines
  const spatialGrid = new SpatialHashGrid(24.0);
  const placed = threeRenderer.placedModels();
  const buildings = new BuildingIndex(placed);
  threeRenderer.setBuildings(buildings.all);
  // Ground plane is 700 x 550 m around the origin; seed the market square as open ground too.
  // Nobody wades the Bystrzyca: its channel (plus half a metre of bank) is blocked.
  // The footbridge's deck is open over it; the mill race is blocked like the river.
  const river = plan.river ? [...channelQuads(riverFrames(plan.river), 0.5), ...raceQuads(plan.river)] : [];
  // Nor the ironworks bog's pools.
  for (const g of plan.grounds ?? []) if (g.kind === 'pool') river.push(g.points);
  // Quarry benches and ramps are walked on (ground-patches.ts): cliffs block, feet follow them.
  // Items lying about are not walls (and go away when picked up): left out of the grid; so are
  // the story's hotspots shown or hidden by a flag (the bier, the graves: no wall once gone).
  const itemPlacements = new Set(itemsData.hotspots.filter((h) => h.kind === 'item' || h.if || h.unless
    || (h.models ?? []).some((m) => m.if || m.unless)).flatMap((h) => hotspotPlaced.get(h.id) ?? []));
  const navPlaced = placed.filter((_p, i) => !itemPlacements.has(i));
  const nav = new NavGrid(-350, -275, 350, 275, navPlaced, [...buildings.seeds(), { x: -15.5, z: -25.5 }], river,
    bridgeOpenings(plan.river), new GroundPatches(placed));
  console.log(`[Lublin 1392] Navigation grid ${nav.w}x${nav.h} built in ${nav.buildMs.toFixed(0)} ms (${buildings.all.length} buildings with doors/spots).`);
  // Jan of Sandomierz, the player (src/game/player.ts): a controlled citizen of the sim.
  addJan(plan);
  const sim = new SimulationEngine(plan, spatialGrid, nav, buildings);
  // Market spots where a hotspot prop now stands (Jan's desk in the town hall's arcade).
  for (const h of itemsData.hotspots) if (h.withdraw) sim.withdrawMarketSpots(h.at[0], h.at[2], h.withdraw);
  // The story cast (M5, src/game/cast.ts): plan citizens renamed and dressed as the case's
  // people, before the town is seated (Sędziwój's night watch) and the crowd builds its looks.
  const cast = new Cast(sim, lines, story);
  cast.apply();
  // Day 1 begins at matins, Jan on the Kraków road outside the gate.
  sim.setTime(5);
  const player = new Player(sim, threeRenderer);
  const gates = new Gates(plan, sim, player.jan);
  // On the road by the barbican, the gate in view and nothing in front of him.
  threeRenderer.snapTo(player.x, player.z, SPAWN_ZOOM, SPAWN_QUADRANT);
  threeRenderer.recentre();
  // Rings on the ground: under Jan, and where he is walking to.
  const janRing = new GroundRing(threeRenderer.scene, { fill: 0.14, band: [0.66, 0.8], name: 'jan-ring', depth: true });
  const targetRing = new GroundRing(threeRenderer.scene, { fill: 0, band: [0.62, 0.82], name: 'target-ring' });
  updateCompassUI();
  const audio = new Soundscape();
  audio.configure(plan);
  // Birds over the forest and the river (territory from plan.vegetation + plan.river).
  const birds = new Birds(threeRenderer.scene, plan, treeSizes(threeRenderer.models));
  birds.onCall = (kind, x, z) => audio.birdCall(kind, x, z);
  // Red deer drinking at the banks at dawn and dusk, mallards on the water (wildlife.ts).
  const wildlife = new Wildlife(threeRenderer.scene, plan, threeRenderer.river);
  // The stable's horses: paddock by day, stalls at night (horses.ts).
  const horses = new Horses(threeRenderer.scene, plan, buildings);
  // The travelling wagon: the stable to the Kraków Gate and back twice a day (wagon.ts).
  const wagon = new Wagon(threeRenderer.scene, plan, buildings, sim, horses);
  // The stable's crew: who takes which spot and stall (stable-crew.ts).
  const stableCrew = new StableCrew(sim, buildings, horses, wagon);
  // Riding (stable plan M6, src/game/riding.ts): the council's palfrey, lent by the stablemaster.
  const riding = new Riding({ sim, renderer: threeRenderer, player, horses, crew: stableCrew, plan, gates });
  // Conversations (src/game/conversation.ts): the panel, portraits, staging.
  const app = document.getElementById('app') ?? document.body;
  const panel = new DialoguePanel(app);
  const portraits = new Portraits(threeRenderer);
  const conversation = new Conversation({ sim, renderer: threeRenderer, audio, player, story, lines, panel, portraits });
  const townHall = plan.civicLandmarks.find((l) => l.id === 'town_hall');
  const yardPost = plan.props?.find((p) => p.id === 'prop_stable_2');
  conversation.places = { town_hall: { x: townHall?.x ?? 0, z: townHall?.z ?? 0 },
    stable_yard: { x: yardPost?.x ?? -250, z: yardPost?.z ?? 116 } };
  // and the case's named places (story/case.json: the Fara, the friary, the bridge, the mill ...)
  for (const p of caseData.places) if (!conversation.places[p.id]) conversation.places[p.id] = { x: p.x, z: p.z };
  // The stablemaster lends the horse (story/stablemaster.ink, Ink horse("lend" | "return")).
  const stablemaster = sim.citizens.find((c) => c.trade === 'Stablemaster');
  if (stablemaster) story.cast.set(stablemaster.id, 'stablemaster');
  story.onHorse = (what) => { if (what === 'lend') riding.lend(); else if (what === 'return') riding.giveBack(); };
  const opening = new Opening({ sim, renderer: threeRenderer, player, conversation, story, lines });
  opening.castWarden();
  if (playOpening) {
    // Jan by the halted wagon at 10:00, day 1; the first view between him and the wagon (the
    // camera is free until he moves or the warden's questioning frames the two).
    const q = opening.start(wagon, app);
    const v = opening.firstView();
    threeRenderer.snapTo(v.x, v.z, v.zoom, q);
  } else opening.phase = 'done';
  // Day 1 begins now (Ink's `day`); New game and Continue set it again.
  story.setStart(sim.clockHours, sim.simTimeHours);
  // The postilion can be talked to while the wagon stands (he sits his horse; wagon.ts).
  conversation.carriedTalkable = (c) => sim.indexOf(c.id) === wagon.postilion && Math.abs(wagon.motion()?.v ?? 0) < 0.01;
  // A ring under the person Jan talks to (or walks up to), like his own.
  const partnerRing = new GroundRing(threeRenderer.scene, { fill: 0.1, band: [0.66, 0.8], name: 'partner-ring', depth: true });
  horses.onHoof = (x, z, vel, h) => {
    const own = h === riding.horse && riding.out;
    audio.hoof(x, z, vel, own);
    if (own) riding.hoofs++;
  };
  const listener: Listener = {
    x: 0, z: 0, zoom: 40,
    pan: (x, z) => (threeRenderer.worldToScreen(x, 0, z).x / webglCanvas.clientWidth) * 2 - 1,
  };

  // The HUD; its registry inspector (needs, schedule, following) is a developer tool, opened
  // only by the debug hash `inspect=` (debug-hooks.ts). The player gets the citizen card.
  const ui = new UIController(sim);
  ui.onFollowToggle = (c) => { threeRenderer.followingCitizen = c; };
  const card = new CitizenCard(app);
  const toast = new Toast(player.jan, app);
  const interact = new Interact(sim, threeRenderer, player, card);
  // Talk: Jan walks up to them (they wait) and the conversation opens (conversation.ts). Not
  // from the saddle: he gets down first.
  card.onTalk = (c) => {
    card.hide();
    audio.init();
    if (riding.mounted) { riding.whenDown(() => { conversation.talkTo(c); }); return; }
    conversation.talkTo(c);
  };
  // Talk greyed out (with the reason) for someone who cannot stop now.
  card.talkable = (c) => conversation.availability(c);
  // Toasts are line ids (story/lines.en.json), hints in the device's wording.
  // The few toasts that must be read whatever else happens (the journal hint, a save that
  // failed: sayHint) stay HINT_HOLD_S at least: another toast meanwhile waits for it. The rest
  // answer what the player just did and replace each other at once (the other hints already
  // wait for a quiet moment).
  const HINT_HOLD_S = 4;
  const say = (id: string, opts?: { who?: Citizen; below?: boolean }) => toast.show(lines.hintText(id), opts);
  const sayHint = (id: string) => toast.show(lines.hintText(id), { hold: HINT_HOLD_S });
  conversation.onToast = say;
  opening.onToast = say;
  // A shut gate: the watch opens the wicket for the scribe (gates.ts; a toast until the
  // night watch's dialogue).
  gates.onToast = say;

  // Items (M3): the satchel, hotspots in the town, the item in hand (src/game/items-play.ts).
  const HINT_QUIET_S = 2;
  const inventory = new Inventory(itemsData, story);
  const hotspots = new Hotspots(itemsData, hotspotPlaced, threeRenderer, story);
  const itemViews = new ItemViews(threeRenderer.models);
  const remarks = new Remarks(player.jan, lines, audio, app);
  const satchel = new SatchelPanel(app, itemViews.canvas);
  const itemHud = new ItemHud(app);
  const items = new ItemPlay({ sim, renderer: threeRenderer, audio, player, story, lines, inventory, hotspots,
    views: itemViews, remarks, conversation, satchel, hud: itemHud });
  items.onToast = say;
  // The items hint waits for a quiet moment: no toast for a while (it would replace one), not
  // while the gates are shut (the wicket's toasts), not before the opening is over.
  items.hintReady = () => opening.phase === 'done' && toast.quietFor > HINT_QUIET_S && !gates.shut && !title?.open;
  items.onCard = () => toast.hide();
  opening.busy = () => items.satchelOpen;
  interact.before = (sx, sy, touch) => items.tap(sx, sy, touch);

  // Riding: toasts, the bar while in the saddle, the story's horse_state; the horse stands
  // while a conversation or the satchel is open.
  const rideHud = new RideHud(app);
  rideHud.onDown = () => riding.dismount();
  rideHud.onSlower = () => riding.slower();
  rideHud.onFaster = () => riding.faster();
  riding.onToast = say;
  riding.paused = () => conversation.open || items.satchelOpen || journalPlay.open || (sleep.busy && sleep.phase !== 'tobed');
  // A click on the horse or M: a walk to a hotspot or a reach is called off first.
  riding.beforeMount = () => items.yieldToRide();
  riding.onStatus = (s) => {
    rideHud.show(s === 'mounted');
    rideHud.setGait(riding.gait);
    story.setVariable('horse_state', riding.storyState);
    story.setVariable('horse_fetched', riding.fetchedWhy);
  };

  // The journal (M4, src/game/journal.ts): clues with their source, people met, the case.
  const journal = new Journal(caseData, story);
  journal.now = () => ({ day: story.dayAt(sim.clockHours), hour: sim.simTimeHours, x: player.x, z: player.z });
  journal.talkingTo = () => {
    const c = conversation.open ? conversation.partner : null;
    const sp = c ? story.cast.get(c.id) : undefined;
    return c && sp ? { speaker: sp, citizen: c.id } : null;
  };
  const journalPanel = new JournalPanel(app);
  const journalPlay = new JournalPlay({ sim, audio, player, story, lines, inventory, hotspots, conversation, portraits,
    journal, panel: journalPanel });
  journalPlay.onToast = (id) => (id === 'hint.journal' ? sayHint(id) : say(id));
  // the clue's toast after Jan's remark about it (drawn over it, neither could be read)
  // and while the satchel is open: its panel covers Jan, and from the 4th clue his writing is the only sign
  journalPlay.canToast = () => !remarks.busy && !conversation.active && !items.busy && !items.satchelOpen && !title?.open;
  // one book open at a time: the journal shuts the satchel (the satchel shuts it: frame())
  journalPlay.beforeOpen = () => { if (sleep.busy || title?.open || endCard) return false; if (items.satchelOpen) { if (items.satchelMode !== 'browse') return false; items.closeSatchel(true); } return true; };
  conversation.onOpened = (c, isStory) => {
    const sp = story.cast.get(c.id);
    if (isStory && sp) journal.meet(sp, c.id);
    if (journalPlay.open) journalPlay.close();
    // the council in session: the game as it is now is what an ending leaves in the slot
    if (sp === 'wojt' && story.variable('council_now') && autosave.enabled && !story.ending) beforeAccusation = gatherSave(saveDeps);
  };

  // Sleep (M4, src/game/sleep.ts): his bed skips to matins, then the game saves.
  const sleep = new Sleep({ sim, renderer: threeRenderer, player, gates, riding, horses, story }, app);
  sleep.onToast = say;
  sleep.free = () => !conversation.active && !items.satchelOpen && !journalPlay.open && !items.busy && !title?.open
    && !endCard && (opening.phase === 'done' || opening.phase === 'resume');
  // the vespers thought: when nothing else is said over him
  sleep.canRemark = () => opening.phase === 'done' && !title?.open && toast.quietFor > HINT_QUIET_S && !remarks.busy
    && !conversation.active && !items.satchelOpen && !journalPlay.open && !riding.mounted;
  sleep.beforeSkip = () => { items.restore(null, items.selectedId); if (journalPlay.open) journalPlay.close(); };
  items.blocked = () => sleep.busy || !!title?.open || !!endCard;

  // The story's events (M5, src/game/events.ts): the funeral, Kesselhut's visit and his call at
  // the friary, Bartosz at the tavern, the council; the cast taken out of their days for them.
  const events = new StoryEvents({ sim, renderer: threeRenderer, audio, player, conversation, story, cast, items: itemsData });
  events.onToast = say;
  // a mourner or a councillor at the event speaks of it, not of his trade (ambient.ink)
  conversation.eventPeriod = (c) => events.eventPeriod(c);
  conversation.framedWith = (c) => events.framedWith(c);
  events.busy = () => items.satchelOpen || items.busy || journalPlay.open || sleep.busy || !!title?.open || riding.mounted || !!endCard;
  events.proofReady = () => { const v = journal.verdict(); return v === 'full' || v === 'best'; };
  events.clueClock = (id) => {
    const e = journal.clues.find((c) => c.id === id);
    if (!e) return null;
    const s = story.startPoint;
    return s.clock + (e.day - 1) * 24 + (e.hour - s.hour);
  };

  // The save slot and autosave (M4, src/game/save.ts); only a game begun from the title screen saves.
  const slot = new SaveSlot();
  const saveDeps: SaveDeps = { sim, renderer: threeRenderer, horses, story, player, gates, riding, opening,
    journal: journalPlay, items, hotspots, sleep, events, cast, knownItems: new Set(itemsData.items.map((i) => i.id)) };
  const quietForSave = () => !title?.open && (opening.phase === 'done' || opening.phase === 'resume')
    && !conversation.active && !items.satchelOpen && !journalPlay.open && !items.busy && !sleep.busy
    && riding.status !== 'mounting' && riding.status !== 'dismounting' && riding.status !== 'approach'
    && sim.controlState(player.jan.id)?.phase !== 'SCRIPT';
  const autosave = new AutoSave(slot, () => gatherSave(saveDeps), quietForSave,
    () => ({ serial: journalPlay.picturesSerial, get: () => Object.fromEntries(journalPlay.pictures) }));
  const savedMark = document.createElement('div');
  savedMark.className = 'saved-mark';
  savedMark.textContent = L('ui.save.saved');
  app.appendChild(savedMark);
  autosave.onSaved = () => { savedMark.classList.remove('show'); void savedMark.offsetWidth; savedMark.classList.add('show'); };
  autosave.onFailed = () => sayHint('ui.save.failed');
  autosave.onOtherTab = () => sayHint('ui.save.othertab');
  sleep.afterSkip = () => { autosave.now('sleep', true); };
  conversation.onClosed = () => {
    autosave.request('conversation');
    if (story.ending && !endCard) showEnding();
  };

  // The endings (M6, story/council.ink): Ink `ending(name)` during the council's verdict. From
  // then the game is never saved again: the slot keeps the game as it was when the council's
  // conversation opened (before the accusation), so Continue goes back to the session. When the
  // conversation closes, the end card; its button goes back to the title.
  let beforeAccusation: SaveData | null = null;
  let endCard: EndCard | null = null;
  const NEAR_M = 30;
  story.near = (sp) => {
    const c = cast.citizen(sp);
    return !!c && Math.hypot((c.currentX ?? 0) - player.x, (c.currentZ ?? 0) - player.z) < NEAR_M;
  };
  story.onEnding = () => {
    if (autosave.enabled && beforeAccusation) slot.write(beforeAccusation);
    autosave.enabled = false;
  };
  const showEnding = () => {
    const name = story.ending ?? '';
    if (!isEnding(name)) return;
    // the epilogue the verdict chose (council.ink `end_text`: who was taken, the leaves kept)
    const text = story.variable('end_text');
    endCard = new EndCard(app, name, !!beforeAccusation, typeof text === 'string' && text ? text : null);
    document.body.classList.add('in-ending');
    // the town stops under the card: no clock, no events, no remarks (frame() checks endCard)
    sim.holdClock();
    items.restore(null, items.selectedId);
    sim.stopControlled(player.jan.id);
    endCard.onTitle = () => {
      history.replaceState(null, '', location.pathname + location.search);
      location.reload();
    };
  };
  events.onChange = (key, started) => autosave.request(`${started ? 'event' : 'event end'} ${key}`);
  {
    const was = journal.onChange;
    journal.onChange = (what) => { was?.(what); autosave.request(what); };
    const item = story.onItem;
    story.onItem = (id, added) => { item?.(id, added); autosave.request('item'); };
  }

  // The title screen (M4): Continue / New game / Settings over the town, the clock held.
  let title: TitleScreen | null = null;
  /** Begin play from the title screen: saving on, the clock going, the screen fading in. */
  const beginPlay = () => {
    title?.close();
    document.body.classList.remove('in-title');
    sim.releaseClock();
    autosave.enabled = slot.storage;
    audio.init();
  };
  const fadeIn = () => {
    const f = document.createElement('div');
    f.className = 'game-fade';
    app.appendChild(f);
    requestAnimationFrame(() => requestAnimationFrame(() => { f.style.opacity = '0'; }));
    setTimeout(() => f.remove(), 1600);
  };
  const newGame = () => {
    slot.clear(); // the save and the old game's portraits
    try { sessionStorage.removeItem(LOAD_FAILED_KEY); } catch { /* blocked */ }
    beginPlay();
    const q = opening.start(wagon, app);
    const v = opening.firstView();
    threeRenderer.snapTo(v.x, v.z, v.zoom, q);
    story.setStart(sim.clockHours, sim.simTimeHours);
  };
  /** "Day 2, at matins, at my lodging" (or without the place, if he is at no named one). */
  const saveInfo = (d: SaveData) => {
    const day = String(GameStory.dayFrom(d.story.start, d.clock)), time = timeText(d.hour);
    const where = journal.placeName(journal.placeAt(d.jan.x, d.jan.z));
    return fill(where ? 'ui.title.continue.info' : 'ui.title.continue.info.nowhere', { day, time, where });
  };
  /** Continue: the save applied first; only if all of it took does play (and autosave) begin.
   *  A throw (the story cannot take the saved state, a damaged save): the slot is left as it
   *  is, the failure noted for this session, and the page reloads to the title, which says so. */
  const continueGame = (data: SaveData) => {
    try {
      applySave(saveDeps, data);
    } catch (err) {
      console.warn('[save] the saved game could not be loaded', err);
      try { sessionStorage.setItem(LOAD_FAILED_KEY, String(data.savedAt)); } catch { /* blocked */ }
      title?.close();
      location.reload();
      return;
    }
    journalPlay.loadPictures(slot.readPortraits());
    beginPlay();
    fadeIn();
    toast.show(saveInfo(data)); // where he was, for a player coming back to it
  };
  if (titleMode) {
    const read = slot.read();
    let data = read.status === 'ok' ? read.data : null;
    let failed = false;
    try { failed = !!data && sessionStorage.getItem(LOAD_FAILED_KEY) === String(data.savedAt); } catch { /* blocked */ }
    // a save of another story build: offered only if this story can take its ink state
    const old = read.status === 'old' || (!!data && !failed && data.story.build !== story.build && !story.canLoad(data.story.ink));
    if (failed || old) data = null;
    sim.holdClock();
    document.body.classList.add('in-title');
    sim.setTime(10); // the town by day behind the title (New game and Continue set the clock)
    threeRenderer.snapTo(-10, -20, 62, 0); // the market and the town hall, behind the title
    title = new TitleScreen(app, {
      continueInfo: data ? saveInfo(data) : null,
      note: !slot.storage ? L('ui.title.nostorage') : failed ? L('ui.title.loadfailed') : old ? L('ui.title.oldsave')
        : read.status === 'bad' ? L('ui.title.badsave') : null,
      wouldLose: read.status !== 'none',
      sound: () => !audio.isMuted, music: () => audio.musicOn && !audio.isMuted,
    });
    title.onNew = newGame;
    title.onContinue = () => { if (data) continueGame(data); };
    title.onSound = () => { audio.init(); audio.toggleMute(); showAudioState(); };
    title.onMusic = () => { audio.init(); audio.toggleMusic(); showAudioState(); };
  }

  // The bells ring (the HUD shows which); no chronicle line for each.
  sim.onBellToll = (_bellName: string, hour: number) => audio.tollHour(hour);

  sim.onDoor = (d, opening) => audio.door(d.x, d.z, opening);

  // Systemic Fair Event notification binding
  sim.onEventTriggered = (event) => {
    audio.herald();
    ui.showEventNotification(`📜 [Royal Fair Event] ${event.name}: ${event.description}`);
  };

  // Audio Toggle (Desktop & Mobile buttons)
  const audioBtn = document.getElementById('btn-audio-mute');
  const mobileAudioBtn = document.getElementById('btn-mobile-audio');
  const musicBtns = [document.getElementById('btn-music'), document.getElementById('btn-mobile-music')];
  const showAudioState = () => {
    const muted = audio.isMuted;
    if (audioBtn) {
      audioBtn.textContent = muted ? '🔇 Muted' : '🔊 Sound';
      audioBtn.classList.toggle('active', !muted);
    }
    if (mobileAudioBtn) {
      mobileAudioBtn.textContent = muted ? '🔇' : '🔊';
      mobileAudioBtn.classList.toggle('active', !muted);
    }
    for (const b of musicBtns) b?.classList.toggle('active', audio.musicOn && !muted);
  };
  const toggleAudio = () => { audio.toggleMute(); showAudioState(); };
  const toggleMusic = () => { audio.toggleMusic(); showAudioState(); };
  audioBtn?.addEventListener('click', toggleAudio);
  mobileAudioBtn?.addEventListener('click', toggleAudio);
  for (const b of musicBtns) b?.addEventListener('click', toggleMusic);
  showAudioState();

  // Speech: acquaintances who stop to chat (M7), and sellers crying their wares now and then.
  const near = (c: Citizen) => Math.hypot((c.currentX ?? 0) - threeRenderer.targetPos.x,
    (c.currentZ ?? 0) - threeRenderer.targetPos.z) < threeRenderer.zoom * 1.2;
  sim.onTalk = (a, b) => {
    if (!near(a) || conversation.open) return; // the town's chatter gives way to a conversation
    threeRenderer.triggerSpeechBubble(a.id, talkLine(a, b), a.currentX ?? 0, a.currentZ ?? 0);
    audio.voice(a.currentX ?? 0, a.currentZ ?? 0, a.gender === 'female');
  };
  window.setInterval(() => {
    const sellers = sim.citizens.filter((c) => !c.hidden && c.state === 'WORKING' && c.activityAnim === 'work'
      && c.faceYaw !== undefined && near(c));
    if (!sellers.length || sim.isPaused || conversation.open) return;
    const c = sellers[Math.floor(Math.random() * sellers.length)];
    threeRenderer.triggerSpeechBubble(c.id, barkLine(c), c.currentX ?? 0, c.currentZ ?? 0);
    audio.voice(c.currentX ?? 0, c.currentZ ?? 0, c.gender === 'female');
  }, 5200);

  // Resize handler
  function handleResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    overlayCanvas.width = w * dpr;
    overlayCanvas.height = h * dpr;
    overlayCanvas.style.width = `${w}px`;
    overlayCanvas.style.height = `${h}px`;
    overlayCtx.scale(dpr, dpr);

    threeRenderer.resize(w, h);
  }
  window.addEventListener('resize', handleResize);
  handleResize();

  // -------------------------------------------------------------
  // Touch Gestures & Pointer Interaction (Mobile + Desktop)
  // -------------------------------------------------------------
  const viewportContainer = document.getElementById('viewport-container') || webglCanvas;

  // Tap / left-click acts (src/game/interact.ts): a citizen's card, walk into a building,
  // walk to a point. Shift+click, or the second tap of a double-tap / double-click, runs.
  function handleSelection(screenX: number, screenY: number, run = false) {
    audio.init();
    if (conversation.tapGuard) return; // the rest of the click (or double-click) on Talk
    if (title?.open || (sleep.busy && sleep.phase !== 'tobed')) return;
    sleep.cancel(); // on his way to bed: a tap sends him elsewhere instead
    if (journalPlay.open) { journalPlay.close(); return; } // a tap beside the book closes it
    if (items.satchelOpen) { if (items.satchelMode === 'browse') items.closeSatchel(); return; } // a tap beside it closes it
    if (conversation.open) { conversation.advance(); return; } // a tap on the town goes on too
    // The horse first (mount it; in the saddle a click rides there, a double-click a gait faster)
    if (riding.tap(screenX, screenY, lastPointer !== 'mouse', run)) { card.hide(); return; }
    interact.tap(screenX, screenY, lastPointer !== 'mouse', run || shiftDown);
  }
  // While talking, or with the satchel open, the camera holds its framing: no pan, zoom or turn.
  const camFree = () => !conversation.open && !items.satchelOpen && !journalPlay.open && !title?.open && !sleep.busy;
  let lastPointer = 'mouse', shiftDown = false;
  window.addEventListener('pointerdown', (e) => { lastPointer = e.pointerType; shiftDown = e.shiftKey; }, { capture: true });
  const handleDoubleTap = (x: number, y: number) => handleSelection(x, y, true);

  // Initialize unified TouchGestureManager for single/multi-touch and clicks
  new TouchGestureManager(viewportContainer, {
    onPan: (dx, dy) => {
      if (camFree()) threeRenderer.panBy(-dx, -dy);
    },
    onPinch: (factor) => {
      if (camFree()) threeRenderer.zoomBy(factor);
    },
    onRotateAngle: (deltaRad) => {
      if (!camFree()) return;
      threeRenderer.rotateByAngle(deltaRad);
      updateCompassUI();
    },
    onRotateStep: (dir) => {
      if (!camFree()) return;
      if (dir > 0) threeRenderer.rotateClockwise();
      else threeRenderer.rotateCounterClockwise();
      updateCompassUI();
      if ('vibrate' in navigator) navigator.vibrate?.(12);
    },
    onTap: (screenX, screenY) => {
      handleSelection(screenX, screenY);
    },
    onDoubleTap: (screenX, screenY) => {
      handleDoubleTap(screenX, screenY);
    },
    // Touch: hold a finger on a building to look inside it (like holding C with a mouse).
    onLongPress: (screenX, screenY) => {
      if (!camFree()) return;
      // a hotspot under the finger: look at it (M3); else peek into the building
      if (items.longPress(screenX, screenY)) return;
      threeRenderer.peek = interact.buildingAt(screenX, screenY);
      if (threeRenderer.peek && 'vibrate' in navigator) navigator.vibrate?.(20);
    },
    onLongPressEnd: () => { threeRenderer.peek = null; },
    onInteractionStart: () => {
      audio.init();
    }
  });

  // Desktop hover check (only when using a mouse pointer)
  const mouse = { x: 0, y: 0 };
  window.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    mouse.x = e.clientX; mouse.y = e.clientY;
    hoverMoved = true; // picked once per frame in animate(), not once per pointer event
    // over the town (not a panel): hotspots are outlined and named (items-play.ts)
    const t = e.target as HTMLElement;
    items.hover(e.clientX, e.clientY, t.tagName === 'CANVAS' || t.id === 'viewport-container');
  });
  let hoverMoved = false;
  // Right-click: puts the item in hand back, or looks at the hotspot under the mouse.
  viewportContainer.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    // a mouse's only: Android also sends one after a long press, which looked already
    if (lastPointer !== 'mouse') return;
    if (!conversation.open && !items.satchelOpen) items.context(e.clientX, e.clientY);
  });
  // The mouse gone from the page (or the window from the front): no hover label left behind.
  document.documentElement.addEventListener('pointerleave', () => items.hover(mouse.x, mouse.y, false));
  window.addEventListener('blur', () => items.hover(mouse.x, mouse.y, false));

  // Wheel zoom for mouse
  window.addEventListener('wheel', (e) => {
    const target = e.target as HTMLElement;
    if (target.tagName !== 'CANVAS' && target.id !== 'viewport-container') return;
    if (!camFree()) return;
    const factor = e.deltaY < 0 ? 0.9 : 1.11;
    threeRenderer.zoomBy(factor);
  }, { passive: true });

  // Camera buttons
  document.getElementById('btn-rotate-cw')?.addEventListener('click', () => {
    if (!camFree()) return;
    threeRenderer.rotateClockwise();
    updateCompassUI();
    if ('vibrate' in navigator) navigator.vibrate?.(10);
  });
  document.getElementById('btn-rotate-ccw')?.addEventListener('click', () => {
    if (!camFree()) return;
    threeRenderer.rotateCounterClockwise();
    updateCompassUI();
    if ('vibrate' in navigator) navigator.vibrate?.(10);
  });
  document.getElementById('btn-zoom-in')?.addEventListener('click', () => {
    if (!camFree()) return;
    threeRenderer.zoomBy(0.8);
    if ('vibrate' in navigator) navigator.vibrate?.(10);
  });
  document.getElementById('btn-zoom-out')?.addEventListener('click', () => {
    if (!camFree()) return;
    threeRenderer.zoomBy(1.25);
    if ('vibrate' in navigator) navigator.vibrate?.(10);
  });
  document.getElementById('btn-recenter')?.addEventListener('click', () => {
    threeRenderer.recentre();
    if ('vibrate' in navigator) navigator.vibrate?.(15);
  });

  function updateCompassUI() {
    const headings = ['SW (Kraków Rd)', 'NW (Czechówka Valley)', 'NE (Castle Hill)', 'SE (Bystrzyca)'];
    const el = document.getElementById('compass-heading');
    if (el) el.textContent = headings[threeRenderer.rotationQuadrant];
  }

  // Keyboard: WASD walks Jan (camera-relative), arrows look around for a moment (the camera
  // goes back to him after a few seconds or when he moves), Q/E rotate, Space pauses, hold C
  // to look into the building under the mouse, I / Tab open the satchel, Esc puts the item in
  // hand back or closes the card.
  const MOVE_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD']);
  window.addEventListener('keydown', (e) => {
    if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
    const plain = !e.ctrlKey && !e.altKey && !e.metaKey;
    // The title screen and a night's sleep take every key.
    if (title?.open) { title.key(e); return; }
    // The end card takes every key (its own button answers Enter / Esc): no journal, satchel or walk under it.
    if (endCard) { if (e.target !== endCard.el && !endCard.el.contains(e.target as Node)) endCard.key(e); return; }
    if (sleep.busy && sleep.phase !== 'tobed') return;
    // On his way to bed: Esc calls it off (WASD does too: he is steered); the books stay shut.
    if (sleep.phase === 'tobed' && plain && e.key === 'Escape') { sleep.cancel(); sim.stopControlled(player.jan.id); return; }
    // The journal open: Esc or J close it, the arrows (or 1-3) turn to a tab; nothing else acts.
    const journalKey = plain && (e.key === 'j' || e.key === 'J');
    if (journalPlay.open) {
      const k = JOURNAL_TABS.indexOf(journalPanel.tab);
      if (plain && (e.key === 'Escape' || journalKey)) { e.preventDefault(); if (!e.repeat) journalPlay.close(); }
      else if (plain && (e.key === 'Tab' || e.key === 'i' || e.key === 'I')) { e.preventDefault(); if (!e.repeat) { journalPlay.close(); items.requestSatchel(); } }
      else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); journalPlay.showTab(JOURNAL_TABS[(k + (e.key === 'ArrowRight' ? 1 : 2)) % 3]); }
      else if (/^Digit[1-3]$/.test(e.code)) { e.preventDefault(); journalPlay.showTab(JOURNAL_TABS[Number(e.code.slice(5)) - 1]); }
      return;
    }
    // The satchel open: Esc, I or Tab close it (in a conversation's show: back to the choices);
    // nothing else acts meanwhile.
    const satchelKey = plain && (e.key === 'Tab' || e.key === 'i' || e.key === 'I');
    if (items.satchelOpen) {
      if (plain && (e.key === 'Escape' || satchelKey)) {
        e.preventDefault();
        if (e.repeat) return; // a key held down does not open and shut it over and over
        if (items.satchelMode === 'show') items.pickToShow(null); else items.closeSatchel();
      } else if (journalKey && items.satchelMode === 'browse') {
        e.preventDefault();
        if (!e.repeat) journalPlay.request(); // the satchel shuts, the journal opens
      }
      return;
    }
    // A conversation takes Space / Enter, 1-9, the arrows and Esc; nothing else in the game
    // acts meanwhile (browser keys pass: only the keys used are prevented). I / Tab bring a
    // toast while talking or walking up to someone ("Show him something..." opens it).
    if (conversation.key(e)) { e.preventDefault(); return; }
    if (journalKey) {
      e.preventDefault();
      if (!e.repeat) journalPlay.request();
      return;
    }
    if (satchelKey) {
      e.preventDefault();
      if (!e.repeat) items.requestSatchel();
      return;
    }
    if (conversation.open) return;
    // Riding: M gets up / down, Shift and Ctrl change the gait (in the saddle).
    if (riding.key(e)) { e.preventDefault(); return; }
    if (e.key === 'Escape' && items.escape()) return;
    const panStep = window.innerHeight * 0.15; // screen pixels
    if (MOVE_KEYS.has(e.code)) { player.key(e.code, true); return; }
    if (e.key === 'ArrowUp') threeRenderer.panBy(0, -panStep);
    else if (e.key === 'ArrowDown') threeRenderer.panBy(0, panStep);
    else if (e.key === 'ArrowLeft') threeRenderer.panBy(-panStep, 0);
    else if (e.key === 'ArrowRight') threeRenderer.panBy(panStep, 0);
    else if (e.key === 'q' || e.key === 'Q') { threeRenderer.rotateCounterClockwise(); updateCompassUI(); }
    else if (e.key === 'e' || e.key === 'E') { threeRenderer.rotateClockwise(); updateCompassUI(); }
    else if (e.key === ' ') { e.preventDefault(); document.getElementById('btn-play-pause')?.click(); }
    else if (e.key === 'Escape') card.hide();
    else if ((e.key === 'c' || e.key === 'C') && !e.repeat) {
      // Hold C: look into the building under the mouse.
      threeRenderer.peek = interact.buildingAt(mouse.x, mouse.y);
      peekByKey = true;
    }
  });
  let peekByKey = false;
  window.addEventListener('keyup', (e) => {
    if (MOVE_KEYS.has(e.code)) player.key(e.code, false);
    if ((e.key === 'c' || e.key === 'C') && peekByKey) { threeRenderer.peek = null; peekByKey = false; }
  });
  window.addEventListener('blur', () => player.releaseKeys());

  // Main Loop
  let lastTime = performance.now();
  const shownInside: Citizen[] = [];
  const awake = new Set<number>();
  const hearths = new Set<Building>();
  // A charcoal burn runs for days: the clamp's vents smoke whoever is there.
  const clampVents = buildings.all.flatMap((b) => b.vents);
  const worked = new Set<number>();   // placements whose fires burn (furnace mouths, forges glow)
  let windowsT = 0;
  const view = [0, 0, 0, 0];

  // A frame that throws must not end the loop silently (a black screen with the HUD
  // placeholders): report the first error in the chronicle bar and keep going.
  let frameFailed = false;
  function animate(now: number) {
    try {
      frame(now);
    } catch (e) {
      if (!frameFailed) { frameFailed = true; showFatal(e); }
    }
    requestAnimationFrame(animate);
  }

  const cosmeticFailed = new Set<string>();
  function cosmetic(name: string, fn: () => void): void {
    try {
      fn();
    } catch (e) {
      if (!cosmeticFailed.has(name)) { cosmeticFailed.add(name); console.error(`${name} update failed`, e); }
    }
  }

  function frame(now: number) {
    const dt = Math.min((now - lastTime) / 1000.0, 0.1);
    lastTime = now;

    // 1. Update Simulation (the player's keys and the gates first)
    player.update();
    gates.update();
    sim.update(dt);
    interact.update();
    // The opening (E1) and the conversation's staging: facing, loops, the framing camera.
    opening.update(dt);
    conversation.update(dt);
    // The story's events: who goes where now, their loops and gestures, what Jan hears.
    if (!title?.open && !endCard) events.update(dt);
    // Items: walking to a hotspot, picking up, the satchel's view, hover outline and label.
    items.update(dt);
    // The horse: ridden, getting up or down, standing where Jan left it; Jan on the saddle.
    riding.update(dt);
    // The journal and the satchel: one open at a time; sleep; autosave at quiet moments.
    if (journalPlay.open && items.satchelOpen) journalPlay.close();
    journalPlay.update(); // a clue's toast, once his remark is over
    sleep.update(dt);
    autosave.update(dt);

    // 2. Update Three.js camera & lighting
    threeRenderer.updateCamera(dt);
    if (hoverMoved) {
      hoverMoved = false;
      threeRenderer.hoveredCitizen = interact.citizenAt(mouse.x, mouse.y, 28);
    }
    // Full steering only in view (plus a margin); everyone else glides (M8). Used next frame.
    threeRenderer.groundView(view);
    sim.setView(view[0], view[1], view[2], view[3]);
    // The wagon places its riders (carried citizens) and harnessed horses for this frame.
    wagon.update(sim.simTimeHours);
    threeRenderer.updateDayNightLighting(sim.simTimeHours);
    // Cutaway: Jan's building (or the debug-followed citizen's, or the peeked one) opens up,
    // and the people inside it - hidden while indoors - are drawn for this frame.
    const followed = threeRenderer.cameraCitizen;
    const inside = followed ? sim.insideOf(followed) : null;
    threeRenderer.updateCutaway(dt, inside);
    const room = inside?.b ?? threeRenderer.peek;
    shownInside.length = 0;
    if (room) sim.occupants(room, shownInside);
    // Only the open storey and those below (people upstairs would float above the cut walls).
    for (let k = shownInside.length - 1; k >= 0; k--) {
      if ((shownInside[k].y ?? 0) > threeRenderer.cutY - 0.5) shownInside.splice(k, 1);
    }
    for (const c of shownInside) c.hidden = false;
    threeRenderer.updateCitizens(sim.citizens, dt);
    // Jan's ring while he is drawn (outdoors, or in the cutaway); the walk target's.
    const jan = player.jan, zoom = threeRenderer.zoom;
    // (in the saddle, on the ground under him: his y is his hips then)
    const jy = jan.pose === 'ride' ? sim.groundHeight(jan.currentX ?? 0, jan.currentZ ?? 0) : jan.y ?? 0;
    janRing.set(jan.hidden || conversation.open ? null : { x: jan.currentX ?? 0, y: jy, z: jan.currentZ ?? 0 }, zoom, jan.pose === 'ride' ? 2.6 : 1.8);
    const t = interact.target ?? riding.target;
    targetRing.set(t ? { x: t.x, y: sim.groundHeight(t.x, t.z), z: t.z } : null, zoom, 1.1);
    const pc = conversation.partner;
    partnerRing.set(pc && !pc.hidden ? { x: pc.currentX ?? 0, y: pc.y ?? 0, z: pc.currentZ ?? 0 } : null, zoom, 1.5, 0.75);
    for (const c of shownInside) c.hidden = true;
    threeRenderer.updateDoors(sim.activeDoors, sim.simTimeHours);
    windowsT -= dt;
    let flues: THREE.Vector3[] | null = null;
    if (windowsT <= 0) {
      windowsT = 0.5;
      threeRenderer.updateWindows(sim.awakeInside(awake), sim.simTimeHours);
      flues = [...clampVents];
      worked.clear();
      for (const b of sim.hearths(hearths)) {
        flues.push(...b.chimneys);
        worked.add(b.index);
      }
      threeRenderer.updateFires(worked);
    }
    threeRenderer.updateSmoke(flues, sim.isPaused ? 0 : dt, sim.simTimeHours);
    // Cosmetic systems each in their own try: a throw in one must never stop the render below
    // (an owl once froze every night at 22:20).
    cosmetic('birds', () => birds.update(sim.isPaused ? 0 : dt, sim.simTimeHours, threeRenderer.camera, view, threeRenderer.zoom));
    cosmetic('wildlife', () => wildlife.update(sim.simTimeHours, sim.citizens, view));
    cosmetic('horses', () => horses.update(sim.simTimeHours, view));
    // Grooms leading horses to and from the paddock, the wagon and the farrier.
    stableCrew.update(sim.simTimeHours, dt);
    threeRenderer.updateSpeechBubbles(dt);
    listener.x = threeRenderer.targetPos.x;
    listener.z = threeRenderer.targetPos.z;
    listener.zoom = threeRenderer.zoom;
    audio.setWagon(wagon.motion());
    audio.update(listener, sim.simTimeHours, sim.citizens);

    // 3. Render 3D Scene with PCF soft shadows
    threeRenderer.render();
    conversation.afterRender(); // portraits, drawn from this frame's poses
    journalPlay.afterRender(); // those portraits kept for the journal's People

    // 4. Render 2.5D Speech Bubbles and Hover Prompt on Overlay Canvas
    renderOverlayUI(overlayCtx, threeRenderer);
    card.update(threeRenderer);
    remarks.update(threeRenderer, dt);
    toast.update(threeRenderer, dt, remarks.height ? remarks.height + 6 : 0); // above his remark

    // 5. Update HUD
    ui.updateHUD();
  }

  let overlayDrawn = false;
  function renderOverlayUI(ctx: CanvasRenderingContext2D, renderer: ThreeIsometricRenderer) {
    // Nothing to show and nothing to wipe: leave the canvas alone, so the browser does not
    // re-composite a full-screen layer on every frame.
    // (The rings under Jan and at his walk target are 3D: ground-ring.ts.)
    const busy = renderer.activeBubbles.length > 0 || !!renderer.hoveredCitizen;
    if (!busy && !overlayDrawn) return;
    overlayDrawn = busy;
    ctx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);

    // Render Speech Bubbles (exact styling from images 3 & 4)
    for (let i = 0; i < renderer.activeBubbles.length; i++) {
      const b = renderer.activeBubbles[i];
      const sp = renderer.worldToScreen(b.x, b.y, b.z);

      ctx.save();
      ctx.font = 'bold 12px sans-serif';
      const textWidth = ctx.measureText(b.text).width;
      const padX = 10;
      const bw = textWidth + padX * 2;
      const bh = 22;
      const bx = sp.x - bw * 0.5;
      const by = sp.y - 28;

      // Dark brown speech bubble background with golden border
      ctx.fillStyle = 'rgba(26, 18, 12, 0.92)';
      ctx.strokeStyle = '#c5a059';
      ctx.lineWidth = 1.5;

      ctx.beginPath();
      ctx.roundRect(bx, by, bw, bh, 4);
      ctx.fill();
      ctx.stroke();

      // Tail pointer
      ctx.beginPath();
      ctx.moveTo(sp.x - 4, by + bh);
      ctx.lineTo(sp.x, by + bh + 5);
      ctx.lineTo(sp.x + 4, by + bh);
      ctx.fill();
      ctx.stroke();

      // Text
      ctx.fillStyle = '#f8f4e6';
      ctx.textAlign = 'center';
      ctx.fillText(b.text, sp.x, by + 15);
      ctx.restore();
    }

    // A ring under the citizen the mouse is over (click shows their card).
    if (renderer.hoveredCitizen) {
      const c = renderer.hoveredCitizen;
      ctx.save();
      ctx.strokeStyle = '#ffd700';
      ctx.lineWidth = 2;
      const groundPos = renderer.worldToScreen(c.currentX ?? 0, (c.y ?? 0) + 0.05, c.currentZ ?? 0);
      ctx.beginPath();
      ctx.ellipse(groundPos.x, groundPos.y, 14, 7, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  // Debug hooks first, so a hash view is in place before the first frame (the crowd's
  // detail level has hysteresis: it must not depend on whether a frame ran at the start view).
  if (import.meta.env.DEV) {
    const { installDebugHooks } = await import('./debug-hooks');
    const game: GameDebug = {
      player, gates,
      jan: () => sim.controlState(player.jan.id),
      walkTo: (x, z, run = false) => player.walkTo(x, z, null, run),
      enter: (id, n = 0) => {
        const b = sim.buildings.byParcel.get(id) ?? sim.buildings.byModel.get(id)?.[n];
        return b ? player.walkTo(player.x, player.z, b) : false;
      },
      steer: (dx, dz) => sim.steerControlled(player.jan.id, dx, dz),
      restInBed: () => player.restInBed(),
      openWicket: (gateId, until) => gates.openWicket(gateId, until),
      gateState: () => gates.lines.map(({ id, shut, pass, barred }) => ({ id, shut, pass: pass && { ...pass }, barred })),
      toast: () => toast.text,
      card: () => card.citizen?.id ?? null,
      tap: (sx, sy, run = false) => interact.tap(sx, sy, false, run),
      screenOf: (x, z) => { const p = threeRenderer.worldToScreen(x, sim.groundHeight(x, z), z); return { x: p.x, y: p.y }; },
      talk: (id, now = false) => {
        // a citizen id, or a story speaker id (the citizen cast as them)
        const cid = [...story.cast].find(([, s]) => s === id)?.[0] ?? id;
        const c = sim.citizens.find((x) => x.id === cid);
        if (!c) return false;
        if (now) { conversation.openWith(c); return conversation.open; }
        return conversation.talkTo(c);
      },
      choose: (n) => conversation.choose(n),
      advance: (force = true) => conversation.advance(force),
      close: () => conversation.close(),
      dialogue: () => conversation.debugState(),
      opening: () => ({ phase: opening.phase, warden: opening.warden?.id ?? null }),
      storyVar: (name) => story.variable(name),
      availability: (id) => {
        const c = sim.citizens.find((x) => x.id === id);
        return c ? conversation.availability(c) : 'talk.unreachable';
      },
      // Items (M3, scripts/items_check.mjs)
      items: () => items.debugState(),
      pickUp: (id) => { const h = hotspots.byId.get(id); return h ? items.act(h) : false; },
      lookAt: (id, walk = false) => { const h = hotspots.byId.get(id); return h ? items.lookAt(h, walk) : false; },
      examine: (id) => { items.look(id); return items.debugState().remark; },
      satchel: (open) => {
        if (open === undefined) items.toggleSatchel();
        else if (open) items.openSatchel('browse'); else items.closeSatchel();
        return items.satchelMode;
      },
      select: (id) => { items.select(id); return items.selectedId; },
      hold: (id) => items.hold(id),
      drop: () => items.drop(),
      useOn: (target, item) => {
        const it = item ?? items.held;
        if (!it) return false;
        const h = hotspots.byId.get(target);
        if (h) return items.useOn(h, it);
        const cid = [...story.cast].find(([, s]) => s === target)?.[0] ?? target;
        const c = sim.citizens.find((x) => x.id === cid);
        return c ? items.useOnCitizen(c, it) : false;
      },
      combine: (a, b) => items.combine(a, b),
      ending: () => ({ name: story.ending, card: !!endCard, button: endCard?.button ?? null, kept: !!beforeAccusation,
        keptClock: beforeAccusation?.clock ?? null, text: endCard?.textId ?? null, held: sim.clockHeld,
        accused: [story.variable('accused'), story.variable('accused_how'), story.variable('accused_why')].map(String) }),
      showItem: (id) => items.pickToShow(id),
      give: (id) => story.give(id),
      teleport: (x, z) => { const ok = sim.placeControlled(player.jan.id, x, z); threeRenderer.recentre(); return ok; },
      hotspotScreen: (id) => { const h = hotspots.byId.get(id); return h ? hotspots.screenOf(h) : null; },
      hotspotStand: (id) => {
        const h = hotspots.byId.get(id);
        return h ? standPoint(h, sim, { x: player.x, z: player.z }) : null;
      },
      tileScreen: (id) => satchel.tileCentre(id),
      satchelButton: () => satchel.buttonCentre(),
      hotspotPlacements: (id) => (hotspots.byId.get(id)?.placements ?? [])
        .filter((p) => p.i >= 0).map((p) => ({ i: p.i, ...threeRenderer.placementState(p.i) })),
      setFlag: (name) => story.setFlag(name),
      // Journal, sleep, saving, the title screen (M4, scripts/save_check.mjs)
      journal: {
        state: () => journalPlay.debugState(),
        open: (tab) => journalPlay.request(tab),
        close: () => journalPlay.close(),
        tab: (t) => journalPlay.showTab(t),
        tabScreen: (t) => journalPanel.tabCentre(t),
        button: () => journalPanel.buttonCentre(),
        view: () => journalPlay.view(),
        write: (ms) => journalPlay.noteDown(ms),
        clue: (id) => journal.addClue(id, null),
      },
      save: {
        gather: () => gatherSave(saveDeps),
        write: () => { const d = gatherSave(saveDeps); return slot.write(d) ? d : null; },
        read: () => slot.read(),
        apply: (d) => {
          // mid-play (a check): what is open is put away first, as the title screen has it
          if (conversation.active) conversation.close();
          if (journalPlay.open) journalPlay.close();
          sleep.cancel();
          card.hide(); toast.hide();
          applySave(saveDeps, d);
        },
        clear: () => slot.clear(),
        quiet: () => quietForSave(),
        auto: () => ({ enabled: autosave.enabled, count: autosave.count, lastReason: autosave.lastReason, waiting: autosave.waiting,
          failures: autosave.failures }),
        valid: (d) => validSave(d),
        hints: () => ({ journal: journalPlay.hinted, items: items.hinted, ride: riding.hinted, remindedDay: sleep.remindedDay }),
        advance: (secs) => autosave.debugAdvance(secs),
        portraits: () => Object.keys(slot.readPortraits()),
      },
      sleep: {
        request: () => sleep.request(),
        cancel: () => sleep.cancel(),
        night: () => sleep.debugNight(),
        state: () => ({ phase: sleep.phase, nights: sleep.nights, lastSkip: sleep.lastSkip, atHome: sleep.atHome,
          button: sleep.button.style.display !== 'none' && sleep.button.isConnected }),
        button: () => { const r = sleep.button.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; },
      },
      title: () => (title ? { open: title.open, continue: title.centre('continue'), new: title.centre('new'),
        settings: title.centre('settings'), keep: title.centre('keep'), newLabel: title.newLabel, note: title.note } : null),
      clock: () => ({ clock: sim.clockHours, hour: sim.simTimeHours, day: story.dayAt(sim.clockHours), held: sim.clockHeld,
        start: story.startPoint }),
      // The story's cast and events (M5, scripts/story_events_check.mjs)
      story: {
        hash: (flags, day) => {
          // the day first (the story's start moved so that now is that day), then the flags, set
          // a day ago (the "first evening after ..." rules count from them), then what runs now
          if (day !== undefined && day >= 1) story.setStart(sim.clockHours - (sim.simTimeHours - 10) - 24 * (day - 1), 10);
          for (const f of flags) { story.setFlag(f); events.flagAt[f] = sim.clockHours - 24; }
          events.syncAt(sim.clockHours);
          hotspots.refresh();
        },
        events: () => events.debugState(),
        cast: () => [...cast.bySpeaker].map(([speaker, c]) => ({ speaker, id: c.id, name: c.name, trade: c.trade,
          kit: threeRenderer.getCitizenArchetype(c), x: +(c.currentX ?? 0).toFixed(1), z: +(c.currentZ ?? 0).toFixed(1),
          state: c.state ?? '', hidden: !!c.hidden, override: sim.overrideOf(sim.indexOf(c.id))?.location ?? null })),
        citizens: () => [...cast.bySpeaker.values()],
        step: (secs, until) => {
          const v = [0, 0, 0, 0];
          for (let k = 0; k < secs * 20; k++) {
            if (k % 10 === 0) {
              const x = player.jan.currentX ?? 0, z = player.jan.currentZ ?? 0;
              v[0] = x - 30; v[1] = z - 20; v[2] = x + 30; v[3] = z + 20;
              sim.setView(v[0], v[1], v[2], v[3]);
            }
            player.update();
            gates.update();
            sim.update(0.05);
            opening.update(0.05);
            conversation.update(0.05);
            events.update(0.05);
            riding.update(0.05);
            wagon.update(sim.simTimeHours);
            horses.update(sim.simTimeHours, v);
            stableCrew.update(sim.simTimeHours, 0.05);
            if (until && k % 20 === 19 && until(events.debugState())) return (k + 1) * 0.05;
          }
          return -1;
        },
      },
      // Riding (stable plan M6, scripts/ride_check.mjs)
      ride: {
        state: () => riding.debugState(),
        give: (mounted = false) => { const ok = riding.debugGive(mounted); threeRenderer.recentre(); return ok; },
        lend: () => riding.lend(),
        giveBack: () => riding.giveBack(),
        mount: () => riding.mount(),
        dismount: () => riding.dismount(),
        rideTo: (x, z, run = false) => riding.rideTo(x, z, null, run),
        setGait: (g) => { riding.setGait(g); return riding.gait; },
        save: () => JSON.parse(JSON.stringify(riding.state())),
        restore: (s) => riding.restore(s),
        teleport: (x, z) => riding.teleport(x, z),
        age: (h) => riding.debugAge(h),
        steer: (dx, dz) => { riding.wishOverride = dx || dz ? { dx: dx / Math.hypot(dx, dz), dz: dz / Math.hypot(dx, dz) } : null; },
        nearRideable: (x, z, r) => riding.ensureMap().nearestOk(x, z, r) >= 0,
        rideable: (x, z) => {
          const m = riding.ensureMap();
          return { ok: m.at(x, z), clearance: +m.clearance(x, z).toFixed(2), town: m.townAt(x, z, 0), gate: m.gateAt(x, z) };
        },
        randomPoint: (seed, x, z, rMin = 30, rMax = 160) => {
          const m = riding.ensureMap();
          let s = seed >>> 0;
          const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
          for (let k = 0; k < 2000; k++) {
            const a = rnd() * Math.PI * 2, r = rMin + rnd() * (rMax - rMin);
            const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
            if (m.at(px, pz) && m.clearance(px, pz) >= m.threshold + 0.6) return { x: px, z: pz };
          }
          return null;
        },
        measure: (ts) => {
          const m = riding.ensureMap();
          const gate = (id: string) => { const g = gates.lines.find((c) => c.id === id)!; return { x: (g.ax + g.bx) / 2, z: (g.az + g.bz) / 2 }; };
          const out = (p: { x: number; z: number }, d: number) => { const l = Math.hypot(p.x, p.z) || 1; return { x: p.x + (p.x / l) * d, z: p.z + (p.z / l) * d }; };
          const mill = plan.river?.mills?.[0];
          const places: Record<string, { x: number; z: number }> = {
            krakowGate: out(gate('gate_krakow'), 9), grodzkaGate: out(gate('gate_grodzka'), 9),
            quarry: { x: 195, z: 175 }, ironworks: { x: 200, z: -125 },
            mill: mill ? { x: (mill as unknown as { x: number }).x, z: (mill as unknown as { z: number }).z } : { x: 126, z: -212 },
            bridgeWest: { x: 88, z: -200 }, suburbWest: { x: -230, z: -60 },
          };
          const seeds = (plan.props ?? []).filter((p) => p.id.startsWith('prop_stable_')).map((p) => ({ x: p.x, z: p.z }));
          return { buildMs: +m.buildMs.toFixed(0), threshold: m.threshold, rows: m.measure(plan, seeds, ts, places) };
        },
        posts: () => riding.debugPosts(),
        route: () => riding.debugRoute(),
        rideToBuilding: (x, z) => {
          const b = sim.buildings.all.filter((q) => q.doors.length).sort((p, q) => Math.hypot(p.x - x, p.z - z) - Math.hypot(q.x - x, q.z - z))[0];
          if (!b) return null;
          const ok = riding.rideTo(b.x, b.z, b);
          const d = [...b.doors].sort((p, q) => Math.hypot(p.ax - b.x, p.az - b.z) - Math.hypot(q.ax - b.x, q.az - b.z))[0];
          return { ok, b: b.name, door: { x: d.x, z: d.z, ax: d.ax, az: d.az, nx: d.nx, nz: d.nz } };
        },
        step: (secs, until) => {
          const v = [0, 0, 0, 0];
          for (let k = 0; k < secs * 20; k++) {
            if (k % 10 === 0) {
              const x = player.jan.currentX ?? 0, z = player.jan.currentZ ?? 0;
              v[0] = x - 30; v[1] = z - 20; v[2] = x + 30; v[3] = z + 20;
              sim.setView(v[0], v[1], v[2], v[3]);
            }
            player.update();
            gates.update();
            sim.update(0.05);
            riding.update(0.05);
            wagon.update(sim.simTimeHours);
            horses.update(sim.simTimeHours, v);
            stableCrew.update(sim.simTimeHours, 0.05);
            if (until?.(riding.debugState())) return k * 0.05;
          }
          return -1;
        },
        horseScreen: () => {
          const h = riding.horse;
          if (!h) return null;
          const p = threeRenderer.worldToScreen(h.x, 1.2, h.z);
          return { x: p.x, y: p.y };
        },
        hud: () => ({ shown: rideHud.shown, gait: rideHud.el.querySelector('.ride-gait')?.textContent ?? '',
          down: rideHud.centre('down'), slower: rideHud.centre('slower'), faster: rideHud.centre('faster') }),
        crew: () => stableCrew.stats(),
        key: (code, keyName) => {
          const e = new KeyboardEvent('keydown', { code, key: keyName ?? code });
          return riding.key(e);
        },
      },
    };
    installDebugHooks(threeRenderer, sim, audio, { inspect: (c) => ui.inspectCitizen(c), game });
    installBirdDebug(birds, threeRenderer.camera, (x, z, zoom) => threeRenderer.snapTo(x, z, zoom));
    installWildlifeDebug(wildlife, (x, z, zoom) => threeRenderer.snapTo(x, z, zoom));
    installHorseDebug(horses, (x, z, zoom) => threeRenderer.snapTo(x, z, zoom));
    installWagonDebug(wagon, sim, (c, x, z, zoom) => {
      threeRenderer.snapTo(c?.currentX ?? x, c?.currentZ ?? z, zoom);
      if (c) threeRenderer.followingCitizen = c;
    });
    (window as unknown as { __lublin: Record<string, unknown> }).__lublin.stable = stableCrew;
  }
  requestAnimationFrame(animate);
  console.log('[Lublin 1392] High-fidelity simulation running with Blender 3D assets & soft shadows!');
}

/** Show an error where the player can see it (and in the console with its stack). */
function showFatal(e: unknown): void {
  console.error('[Lublin 1392]', e);
  const el = document.getElementById('event-ticker-text');
  if (!el) return;
  const msg = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
  el.textContent = `Error: ${msg} (details in the browser console, F12)`;
  el.style.color = '#ff8a7a';
}

window.addEventListener('DOMContentLoaded', () => { bootstrap().catch(showFatal); });
