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
  const [story, lines, itemsData] = await Promise.all([GameStory.load(), Lines.load(), loadItems()]);
  // A new game opens at the wagon (E1, src/game/opening.ts). Developer views (any debug hash,
  // debug-hooks.ts) skip it and keep M1's start, so screenshots and perf runs are as before;
  // `#opening` (with other parameters or alone) forces it.
  const hashParams = new URLSearchParams(location.hash.slice(1));
  const playOpening = !import.meta.env.DEV || location.hash.length <= 1 || hashParams.has('opening');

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
  // Items lying about are not walls (and go away when picked up): left out of the grid.
  const itemPlacements = new Set(itemsData.hotspots.filter((h) => h.kind === 'item').flatMap((h) => hotspotPlaced.get(h.id) ?? []));
  const navPlaced = placed.filter((_p, i) => !itemPlacements.has(i));
  const nav = new NavGrid(-350, -275, 350, 275, navPlaced, [...buildings.seeds(), { x: -15.5, z: -25.5 }], river,
    bridgeOpenings(plan.river), new GroundPatches(placed));
  console.log(`[Lublin 1392] Navigation grid ${nav.w}x${nav.h} built in ${nav.buildMs.toFixed(0)} ms (${buildings.all.length} buildings with doors/spots).`);
  // Jan of Sandomierz, the player (src/game/player.ts): a controlled citizen of the sim.
  addJan(plan);
  const sim = new SimulationEngine(plan, spatialGrid, nav, buildings);
  // Market spots where a hotspot prop now stands (Jan's desk in the town hall's arcade).
  for (const h of itemsData.hotspots) if (h.withdraw) sim.withdrawMarketSpots(h.at[0], h.at[2], h.withdraw);
  // Day 1 begins at matins, Jan on the Kraków road outside the gate.
  sim.setTime(5);
  const player = new Player(sim, threeRenderer);
  const gates = new Gates(plan, sim, player.jan);
  // On the road by the barbican, the gate in view and nothing in front of him.
  threeRenderer.snapTo(player.x, player.z, SPAWN_ZOOM, SPAWN_QUADRANT);
  threeRenderer.recentre();
  // Rings on the ground: under Jan, and where he is walking to.
  const janRing = new GroundRing(threeRenderer.scene, { fill: 0.14, band: [0.66, 0.8], name: 'jan-ring' });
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
  // Conversations (src/game/conversation.ts): the panel, portraits, staging.
  const app = document.getElementById('app') ?? document.body;
  const panel = new DialoguePanel(app);
  const portraits = new Portraits(threeRenderer);
  const conversation = new Conversation({ sim, renderer: threeRenderer, audio, player, story, lines, panel, portraits });
  const townHall = plan.civicLandmarks.find((l) => l.id === 'town_hall');
  conversation.places = { town_hall: { x: townHall?.x ?? 0, z: townHall?.z ?? 0 } };
  const opening = new Opening({ sim, renderer: threeRenderer, player, conversation, story, lines });
  opening.castWarden();
  if (playOpening) {
    // Jan by the halted wagon at 10:00, day 1; the first view between him and the wagon (the
    // camera is free until he moves or the warden's questioning frames the two).
    const q = opening.start(wagon, app);
    const v = opening.firstView();
    threeRenderer.snapTo(v.x, v.z, v.zoom, q);
  } else opening.phase = 'done';
  // Day 1 begins now (Ink's `day`).
  story.setStart(sim.clockHours, sim.simTimeHours);
  // The postilion can be talked to while the wagon stands (he sits his horse; wagon.ts).
  conversation.carriedTalkable = (c) => sim.indexOf(c.id) === wagon.postilion && Math.abs(wagon.motion()?.v ?? 0) < 0.01;
  // A ring under the person Jan talks to (or walks up to), like his own.
  const partnerRing = new GroundRing(threeRenderer.scene, { fill: 0.1, band: [0.66, 0.8], name: 'partner-ring' });
  horses.onHoof = (x, z, vel) => audio.hoof(x, z, vel);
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
  // Talk: Jan walks up to them (they wait) and the conversation opens (conversation.ts).
  card.onTalk = (c) => {
    card.hide();
    audio.init();
    conversation.talkTo(c);
  };
  // Talk greyed out (with the reason) for someone who cannot stop now.
  card.talkable = (c) => conversation.availability(c);
  // Toasts are line ids (story/lines.en.json), hints in the device's wording.
  const say = (id: string, opts?: { who?: Citizen; below?: boolean }) => toast.show(lines.hintText(id), opts);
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
  items.hintReady = () => opening.phase === 'done' && toast.quietFor > HINT_QUIET_S && !gates.shut;
  items.onCard = () => toast.hide();
  opening.busy = () => items.satchelOpen;
  interact.before = (sx, sy, touch) => items.tap(sx, sy, touch);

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
    if (items.satchelOpen) { if (items.satchelMode === 'browse') items.closeSatchel(); return; } // a tap beside it closes it
    if (conversation.open) { conversation.advance(); return; } // a tap on the town goes on too
    interact.tap(screenX, screenY, lastPointer !== 'mouse', run || shiftDown);
  }
  // While talking, or with the satchel open, the camera holds its framing: no pan, zoom or turn.
  const camFree = () => !conversation.open && !items.satchelOpen;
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
    // The satchel open: Esc, I or Tab close it (in a conversation's show: back to the choices);
    // nothing else acts meanwhile.
    const satchelKey = plain && (e.key === 'Tab' || e.key === 'i' || e.key === 'I');
    if (items.satchelOpen) {
      if (plain && (e.key === 'Escape' || satchelKey)) {
        e.preventDefault();
        if (e.repeat) return; // a key held down does not open and shut it over and over
        if (items.satchelMode === 'show') items.pickToShow(null); else items.closeSatchel();
      }
      return;
    }
    // A conversation takes Space / Enter, 1-9, the arrows and Esc; nothing else in the game
    // acts meanwhile (browser keys pass: only the keys used are prevented). I / Tab bring a
    // toast while talking or walking up to someone ("Show him something..." opens it).
    if (conversation.key(e)) { e.preventDefault(); return; }
    if (satchelKey) {
      e.preventDefault();
      if (!e.repeat) items.requestSatchel();
      return;
    }
    if (conversation.open) return;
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
    // Items: walking to a hotspot, picking up, the satchel's view, hover outline and label.
    items.update(dt);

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
    janRing.set(jan.hidden || conversation.open ? null : { x: jan.currentX ?? 0, y: jan.y ?? 0, z: jan.currentZ ?? 0 }, zoom, 1.8);
    const t = interact.target;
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
    birds.update(sim.isPaused ? 0 : dt, sim.simTimeHours, threeRenderer.camera, view, threeRenderer.zoom);
    wildlife.update(sim.simTimeHours, sim.citizens, view);
    horses.update(sim.simTimeHours, view);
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

    // 4. Render 2.5D Speech Bubbles and Hover Prompt on Overlay Canvas
    renderOverlayUI(overlayCtx, threeRenderer);
    card.update(threeRenderer);
    toast.update(threeRenderer, dt);
    remarks.update(threeRenderer, dt);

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
