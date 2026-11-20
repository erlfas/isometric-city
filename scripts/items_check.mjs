// Items (RPG M3: src/game/items-play.ts, hotspots.ts, ui/satchel-panel.ts) end to end, through
// __lublin.game and the real mouse, keyboard and touch:
//   desktop (1280x800):
//   1. the groschen by the Kraków road (I13): the mouse over it outlines and names it, the
//      outline goes when the mouse leaves; a click: Jan walks over, bends to the ground
//      (reach_ground), the coins leave the town and fly to the satchel button, his remark;
//   2. at the town hall's arcade: a right-click looks at the register chest from where he
//      stands (locked); a click on the keys (I5): he reaches across the desk (reach_table);
//   3. cursor-as-item: the keys in hand (the cursor is their icon, the chip names them),
//      over the chest the label says "Use ... on ..."; the click opens it (chest_open), the
//      register appears; a click on it: the examine lines and clue C1;
//   4. the satchel (I): the clock holds, the town ducks, the camera stays (wheel), icons are
//      drawn; Look at Mikołaj's letter (clue C12); a tile dragged onto another combines (the
//      wet note and the candle, given for the test: note_dry, the note's name changes); Esc;
//   5. an item on a person: the letter of appointment over an ambient citizen ("Show ... to
//      ..."), the click: Jan walks up, the generic reaction plays by itself; a grosz to a baker
//      buys bread (I17) if one is near enough;
//   6. the day warden (watch_day): the letter used on him before his questions starts the
//      questioning ("first things first"); its letter step is the satchel's show (the wrong
//      thing turned away, then the letter: letter_shown); afterwards the keys shown to him;
//   phone (390x844, touch):
//   7. a tap on the groschen: the card (Take / Look, 44 px), Take picks them up; a long press
//      on the keys looks; the satchel's buttons and tiles are 44 px and inside the screen;
//      Use, then a tap on the chest (the letter will not open a lock); the keys from the card,
//      the chest, a tap on the register and Look; a person shown the letter.
//   After every part: no clock hold, camera override, satchel, item in hand, cursor icon, chip,
//   town duck, Jan's gesture or facing left over.
//
// usage: node scripts/items_check.mjs [--url http://localhost:5173/] [--shots <dir>] [--only desktop|phone]
//   --shots: screenshots of each step (desktop and phone) into <dir>.
// Needs the dev server (npm run dev). Takes about three minutes. Exit code 1 on any failure.
import fs from 'node:fs';
import path from 'node:path';
import { openPage } from './lib/open-page.mjs';

const args = process.argv.slice(2);
const arg = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null; };
const url = arg('--url') ?? 'http://localhost:5173/';
const shots = arg('--shots');
const only = arg('--only'); // desktop | phone: that part alone
if (shots) fs.mkdirSync(shots, { recursive: true });

const fails = [];
const fail = (what) => { fails.push(what); console.log(`  FAIL ${what}`); };
let page, problemsAll = [], failedAny = false;
const g = (expr) => page.evaluate((e) => (0, eval)(e), expr);
const until = async (expr, ms) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (await g(expr)) return Date.now() - t0;
    await page.waitForTimeout(100);
  }
  return -1;
};
const I = () => g('__lublin.game.items()');
const shot = async (name) => { if (shots) await page.screenshot({ path: path.join(shots, `${name}.png`) }); };
const zoom = (z) => g(`(__lublin.renderer.zoom = __lublin.renderer.targetZoom = ${z}, 0)`);

/** Nothing left over from an item action, the satchel or a conversation. */
async function clean(what) {
  await page.waitForTimeout(800); // the town bus eases back; Jan's facing clears 0.4 s after an action
  const s = await g(`(() => {
    const L = __lublin, it = L.game.items(), a = L.audio.debugState(), d = L.game.dialogue();
    return { it, a, conv: d.state, cam: L.renderer.cameraOverride, chip: it.chip, inSatchel: document.body.classList.contains('in-satchel'),
      holding: document.body.classList.contains('holding-item') };
  })()`);
  const bad = [];
  if (s.it.clockHeld) bad.push('clock held');
  if (s.it.open || s.inSatchel) bad.push('satchel open');
  if (s.it.held || s.holding || s.chip) bad.push(`item in hand ${s.it.held}`);
  if (s.it.cursor) bad.push(`cursor ${s.it.cursor.slice(0, 30)}`);
  if (s.a.satchel || s.a.dialogue || (s.a.townGain !== null && Math.abs(s.a.townGain - 1) > 0.05)) bad.push(`town gain ${s.a.townGain}`);
  if (s.conv !== 'idle') bad.push(`conversation ${s.conv}`);
  if (s.cam) bad.push('camera override');
  if (s.it.action) bad.push(`action ${JSON.stringify(s.it.action)}`);
  if (s.it.janGesture || s.it.janFace !== null) bad.push(`Jan gesture ${s.it.janGesture} face ${s.it.janFace}`);
  console.log(`  ${what}: ${bad.length ? bad.join(', ') : 'clean'}`);
  if (bad.length) fail(`${what}: ${bad.join(', ')}`);
}

/** Watch an action to its end: the gestures seen, the flights, screenshots on the way. */
async function watch(onGesture, onFlight, ms = 40000) {
  const seen = new Set();
  let flew = false;
  const t0 = Date.now();
  const f0 = (await I()).flights;
  while (Date.now() - t0 < ms) {
    const s = await I();
    if (s.janGesture && !seen.has(s.janGesture)) { seen.add(s.janGesture); await onGesture?.(s.janGesture); }
    if (!flew && s.flights > f0) { flew = true; await onFlight?.(); }
    if (!s.action) break;
    await page.waitForTimeout(60);
  }
  return { gestures: [...seen], flew };
}

/** Play an open conversation to its end, showing from the satchel when asked (`items`: what
 *  to show, in turn); returns the picks. */
async function play(prefer, items) {
  const picked = [];
  let shows = 0;
  for (let steps = 0; steps < 200; steps++) {
    const d = await g('__lublin.game.dialogue()');
    if (d.state !== 'open') break;
    if (d.showing) {
      const it = await I();
      if (it.mode !== 'show') fail(`show: satchel mode ${it.mode}`);
      if (!it.clockHeld) fail('show: clock not held');
      const item = items.shift() ?? null;
      if (item === 'I1') { await page.waitForTimeout(500); await shot('desktop_satchel_show'); }
      picked.push(`show:${item}`);
      await g(`__lublin.game.showItem(${JSON.stringify(item)})`);
      if (item === 'I1') {
        if (await until('__lublin.game.dialogue().line === "watch.day.e1.letter.01"', 4000) < 0) {
          await g('__lublin.game.advance()');
          await until('__lublin.game.dialogue().line === "watch.day.e1.letter.01"', 4000);
        }
        await page.waitForTimeout(500);
        await shot('desktop_show_reaction');
      }
    } else if (d.choices.length) {
      const ids = d.choices.map((c) => c.id);
      let id = prefer.find((p) => ids.includes(p) && (!p.startsWith('choice.show.') || shows === 0));
      if (!id) id = ids.find((x) => !x.startsWith('choice.show.')) ?? ids[0];
      if (id.startsWith('choice.show.')) shows++;
      picked.push(id);
      await g(`__lublin.game.choose(${ids.indexOf(id) + 1})`);
    } else await g('__lublin.game.advance()');
    await page.waitForTimeout(80);
  }
  return picked;
}

/** An ambient citizen standing still near (x, z), free to talk; null if none. */
const ambientNear = (x, z, r, trade = null) => g(`(() => {
  const L = __lublin, sim = L.sim;
  const c = sim.citizens.filter((c) => !c.hidden && !c.controlled && !c.isMoving && c.name !== 'Mszczuj'
      && ${trade ? `/${trade}/i.test(c.trade || '')` : 'true'} && L.game.availability(c.id) === null && sim.nav.isFree(c.currentX, c.currentZ)
      && !/halberdier|watch|guard|groom|postilion/i.test(c.trade || ''))
    .map((c) => ({ id: c.id, name: c.name, trade: c.trade, x: c.currentX, z: c.currentZ, d: Math.hypot(c.currentX - ${x}, c.currentZ - ${z}) }))
    .filter((c) => c.d < ${r}).sort((a, b) => a.d - b.d);
  return c[0] ?? null;
})()`);
const citizenScreen = (id) => g(`(() => { const c = __lublin.sim.citizens.find((x) => x.id === ${JSON.stringify(id)});
  const p = __lublin.renderer.worldToScreen(c.currentX, (c.y ?? 0) + 1.2, c.currentZ); return { x: p.x, y: p.y }; })()`);

// ================================================================ desktop
if (only !== 'phone') {
  const run = await openPage(url, 'hour=10', { width: 1280, height: 800, settleMs: 800 });
  page = run.page;
  await g('__lublin.audio.init(), 0');
  await zoom(9);
  await page.waitForTimeout(600);
  const s0 = await I();
  console.log(`start: satchel ${s0.satchel.join(',')}; hotspots ${s0.hotspots.map((h) => `${h.id}${h.active ? '' : '(off)'}`).join(' ')}`);
  if (s0.satchel.join() !== 'I1,I2') fail(`start satchel ${s0.satchel}`);
  if (s0.outlineMeshes) fail('an outline with nothing hovered');

  // ---- 1. the groschen
  console.log('1. groschen (I13), by the road');
  let p = await g('__lublin.game.hotspotScreen("groschen")');
  await page.mouse.move(p.x, p.y);
  await page.waitForTimeout(350);
  let s = await I();
  console.log(`  hover: label ${JSON.stringify(s.label)}, outlined ${s.outlined} (${s.outlineMeshes} meshes)`);
  if (s.label !== 'A few groschen' || s.outlined !== 'groschen' || !s.outlineMeshes) fail('hover label/outline on the groschen');
  await shot('desktop_hover');
  await page.mouse.move(p.x + 250, p.y - 180);
  await page.waitForTimeout(300);
  s = await I();
  if (s.label || s.outlineMeshes) fail(`label/outline left after the mouse left (${s.label}, ${s.outlineMeshes})`);
  p = await g('__lublin.game.hotspotScreen("groschen")');
  await page.mouse.click(p.x, p.y);
  if ((await I()).action?.kind !== 'take') fail('click on the groschen did not start a pick-up');
  let w = await watch(async (gest) => { if (gest === 'reach_ground') { await page.waitForTimeout(250); await shot('desktop_pickup'); } },
    async () => { await page.waitForTimeout(260); await shot('desktop_fly'); });
  s = await I();
  console.log(`  gestures ${w.gestures.join(',')}, flew ${w.flew}; satchel ${s.satchel.join(',')}; remark ${s.remark}`);
  if (!w.gestures.includes('reach_ground') || !w.flew || !s.satchel.includes('I13')) fail('groschen pick-up');
  if (!s.hotspots.find((h) => h.id === 'groschen')?.taken) fail('groschen still in the town');
  if (!s.said.includes('jan.take.i13.01')) fail('no pick-up remark');
  await clean('groschen picked up');

  // ---- 2. the arcade: look at the chest from here, the keys
  console.log('2. the town hall arcade');
  await g('__lublin.game.teleport(1.6, 6.6)');
  await zoom(7);
  await page.waitForTimeout(900);
  p = await g('__lublin.game.hotspotScreen("register_chest")');
  await page.mouse.click(p.x, p.y, { button: 'right' });
  await page.waitForTimeout(200);
  s = await I();
  const jan0 = await g('__lublin.game.jan()');
  console.log(`  right-click on the chest: remark ${s.remark}; Jan ${jan0.phase}`);
  if (s.remark !== 'jan.examine.chest.01') fail('right-click look at the locked chest');
  if (jan0.phase !== 'IDLE') fail('right-click made Jan walk');
  p = await g('__lublin.game.hotspotScreen("keys")');
  await page.mouse.click(p.x, p.y);
  w = await watch();
  s = await I();
  console.log(`  keys: gestures ${w.gestures.join(',')}, flew ${w.flew}; satchel ${s.satchel.join(',')}`);
  if (!w.gestures.includes('reach_table') || !s.satchel.includes('I5')) fail('keys pick-up');
  if (s.hotspots.find((h) => h.id === 'register')?.active) fail('register out before the chest is open');
  await clean('keys picked up');

  // ---- 3. the keys in hand, on the chest; the register
  console.log('3. cursor-as-item on the chest; the register');
  await g('__lublin.game.hold("I5")');
  await until('__lublin.game.items().cursor.startsWith("url(")', 3000);
  p = await g('__lublin.game.hotspotScreen("register_chest")');
  await page.mouse.move(p.x, p.y);
  await page.waitForTimeout(350);
  s = await I();
  console.log(`  in hand ${s.held}, cursor ${s.cursor.slice(0, 22)}..., chip ${s.chip}; label ${JSON.stringify(s.label)}`);
  if (s.held !== 'I5' || !s.cursor.startsWith('url(') || !s.chip) fail('keys in hand: cursor / chip');
  if (s.label !== 'Use Register keys on Register chest') fail(`use label ${s.label}`);
  await shot('desktop_cursor_hotspot');
  await page.mouse.click(p.x, p.y);
  w = await watch();
  s = await I();
  console.log(`  used: flags ${s.flags.join(',')}; said ${s.said.slice(-2).join(' > ')}; register ${JSON.stringify(s.hotspots.find((h) => h.id === 'register'))}`);
  if (!s.flags.includes('chest_open') || !s.hotspots.find((h) => h.id === 'register')?.active) fail('chest not opened by the keys');
  if (s.held || s.cursor) fail('item still in hand after the use');
  await page.mouse.move(40, 300);
  await clean('keys used on the chest');
  p = await g('__lublin.game.hotspotScreen("register")');
  await page.mouse.click(p.x, p.y);
  await until('__lublin.game.items().remark === "jan.examine.register.02"', 20000);
  await page.waitForTimeout(400);
  await shot('desktop_register');
  s = await I();
  console.log(`  register: clues ${s.clues.join(',')}; remark ${s.remark}`);
  if (!s.clues.includes('C1')) fail('register examine gave no C1');
  for (const id of ['jan.examine.register.01', 'jan.examine.register.02', 'jan.examine.register.03', 'jan.examine.register.04']) {
    if (!s.said.includes(id)) fail(`register line ${id} not said`);
  }
  await clean('register examined');

  // ---- 4. the satchel
  console.log('4. the satchel');
  const camBefore = await g('({ zoom: __lublin.renderer.zoom })');
  await page.mouse.move(640, 300);
  await page.keyboard.press('i');
  await page.waitForTimeout(800);
  s = await I();
  const a1 = await g('__lublin.audio.debugState()');
  await page.mouse.wheel(0, -400);
  await page.waitForTimeout(300);
  const camIn = await g('({ zoom: __lublin.renderer.zoom })');
  console.log(`  open ${s.open} (${s.mode}); clock held ${s.clockHeld}; town gain ${a1.townGain}; icons ${s.icons}; viewing ${s.viewing}; zoom ${camBefore.zoom} -> ${camIn.zoom} after the wheel`);
  if (!s.open || s.mode !== 'browse' || !s.clockHeld || !a1.satchel) fail('satchel open state');
  if (a1.townGain !== null && Math.abs(a1.townGain - 0.5) > 0.06) fail(`town not ducked (${a1.townGain})`);
  if (s.icons < s.satchel.length) fail(`icons ${s.icons} for ${s.satchel.length} items`);
  if (Math.abs(camIn.zoom - camBefore.zoom) > 0.01) fail('the wheel zoomed the camera with the satchel open');
  const hour0 = await g('__lublin.sim.simTimeHours');
  p = await g('__lublin.game.tileScreen("I2")');
  await page.mouse.click(p.x, p.y);
  await page.waitForTimeout(200);
  if ((await I()).selected !== 'I2') fail('click on a tile did not select it');
  await page.click('.sat-secondary'); // Look
  await page.waitForTimeout(1200);
  s = await I();
  await shot('desktop_satchel');
  console.log(`  Look at I2: remark ${s.remark}; clues ${s.clues.join(',')}`);
  if (!s.said.includes('jan.examine.i2.02') || !s.clues.includes('C12')) fail('Look at Mikołaj\'s letter');
  // combine by dragging (the wet note and the candle, given for the test)
  await g('(__lublin.game.give("I8"), __lublin.game.give("I14"), 0)');
  await page.waitForTimeout(400);
  const a = await g('__lublin.game.tileScreen("I8")'), b = await g('__lublin.game.tileScreen("I14")');
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  for (let k = 1; k <= 8; k++) await page.mouse.move(a.x + (b.x - a.x) * k / 8, a.y + (b.y - a.y) * k / 8);
  await page.mouse.up();
  await page.waitForTimeout(600);
  s = await I();
  const noteName = await page.$eval('.sat-tile[data-id="I8"]', (el) => el.title);
  console.log(`  dragged I8 onto I14: flags ${s.flags.join(',')}; I8 is now "${noteName}"; said ${s.said.slice(-2).join(' > ')}`);
  if (!s.flags.includes('note_dry') || noteName !== 'Dried note') fail('combine by drag');
  const hour1 = await g('__lublin.sim.simTimeHours');
  if (Math.abs(hour1 - hour0) > 0.01) fail(`the clock ran with the satchel open (${hour0} -> ${hour1})`);
  await page.keyboard.press('Escape');
  await clean('satchel closed (Esc)');

  // ---- 5. an item on a person
  console.log('5. an item on a person');
  const j = await g('__lublin.game.jan()');
  const person = await ambientNear(j.x, j.z, 70);
  if (!person) fail('no ambient citizen near the town hall');
  else {
    await g(`__lublin.game.teleport(${person.x + 2.5}, ${person.z + 2.5})`);
    await zoom(8);
    await page.waitForTimeout(900);
    await g('__lublin.game.hold("I1")');
    await until('__lublin.game.items().cursor.startsWith("url(")', 3000);
    p = await citizenScreen(person.id);
    await page.mouse.move(p.x, p.y);
    await page.waitForTimeout(400);
    s = await I();
    console.log(`  over ${person.name} (${person.trade}): label ${JSON.stringify(s.label)}`);
    if (s.label !== `Show Letter of appointment to ${person.name}`) fail(`show label ${s.label}`);
    await shot('desktop_cursor_person');
    await page.mouse.click(p.x, p.y);
    const t = await until('__lublin.game.dialogue().state === "open"', 25000);
    const d = await g('__lublin.game.dialogue()');
    console.log(`  conversation after ${t} ms: knot ${d.knot}, line ${d.line}, pace ${d.pace}`);
    if (t < 0 || d.knot !== 'show_to') fail('item on a person did not open its conversation');
    await until('__lublin.game.dialogue().state === "idle"', 25000);
    const d2 = await g('__lublin.game.dialogue()');
    console.log(`    ${d2.history.join(' > ')}`);
    if (!d2.history.some((h) => h.startsWith('ambient.show.'))) fail('no ambient reaction to the item');
    await page.mouse.move(40, 300);
    await clean('item shown to a person');
  }
  // a grosz for bread
  const jb = await g('__lublin.game.jan()');
  const baker = await ambientNear(jb.x, jb.z, 260, 'baker');
  if (baker) {
    await g(`__lublin.game.teleport(${baker.x + 2}, ${baker.z + 2})`);
    await page.waitForTimeout(600);
    const ok = await g(`__lublin.game.useOn(${JSON.stringify(baker.id)}, "I13")`);
    await until('__lublin.game.dialogue().state === "open"', 25000);
    await until('__lublin.game.dialogue().state === "idle"', 25000);
    s = await I();
    console.log(`  a grosz to ${baker.name} (${baker.trade}): ${ok}; satchel ${s.satchel.join(',')}`);
    if (!s.satchel.includes('I17')) fail('no bread for a grosz');
    await clean('bread bought');
  } else console.log('  (no baker standing near enough: bread skipped)');

  // ---- 6. the day warden
  console.log('6. the day warden');
  const wd = await g('(() => { const id = [...__lublin.sim.citizens].find((c) => c.name === "Mszczuj")?.id; const c = __lublin.sim.citizens.find((x) => x.id === id); return c ? { id, x: c.currentX, z: c.currentZ } : null; })()');
  if (!wd) fail('no warden');
  else {
    await g(`__lublin.game.teleport(${wd.x + 2}, ${wd.z + 2})`);
    await zoom(9);
    await page.waitForTimeout(800);
    await g('__lublin.game.useOn("watch_day", "I1")');
    const t = await until('__lublin.game.dialogue().state === "open"', 25000);
    const d0 = await g('__lublin.game.dialogue()');
    console.log(`  letter used on him before the questions: open after ${t} ms, knot ${d0.knot}, first line ${d0.line}`);
    if (d0.line !== 'watch.day.show.early.01') fail('warden: early line');
    const picked = await play(['choice.e1.name.scribe', 'choice.show.him', 'choice.e1.thanks'], ['I13', 'I1']);
    const d1 = await g('__lublin.game.dialogue()');
    const vars = await g('({ shown: __lublin.game.storyVar("letter_shown"), done: __lublin.game.storyVar("e1_done") })');
    console.log(`  picked ${picked.join(' > ')}; letter_shown ${vars.shown}, e1_done ${vars.done}`);
    if (!vars.shown || !vars.done) fail('E1 through the satchel');
    if (!d1.history.includes('watch.day.e1.letter.wrong.01')) fail('the wrong item was not turned away');
    await clean('E1 with the satchel');
    await g('__lublin.game.useOn("watch_day", "I5")');
    await until('__lublin.game.dialogue().state === "open"', 20000);
    for (let k = 0; k < 10 && (await g('__lublin.game.dialogue()')).state === 'open'; k++) {
      await g('__lublin.game.advance()');
      await page.waitForTimeout(150);
    }
    const d3 = await g('__lublin.game.dialogue()');
    console.log(`  keys shown after E1: ${d3.history.join(' > ')}`);
    if (!d3.history.includes('watch.day.show.i5.01')) fail('warden reaction to the keys');
    await clean('keys shown to the warden');
  }
  // the lineup of every item
  await page.goto(`${url}#cam=-15.5,-25.5,3.4,0&pause&hour=12&showcase=item_I1,item_I2,item_I3,item_I4,item_I5,item_I6,item_I7,item_I8,item_I9,item_I10,item_I11,item_I12,item_I13,item_I14,item_I16,item_I17,item_I18,item_I15`);
  await page.waitForFunction(() => window.__lublin?.ready === true, null, { timeout: 120000 });
  await page.waitForTimeout(1500);
  const shown = await g('__lublin.renderer.scene.getObjectByName("showcase")?.children.length ?? 0');
  console.log(`lineup: ${shown} items`);
  if (shown !== 18) fail(`lineup shows ${shown} items`);
  await shot('desktop_lineup');
  problemsAll.push(...run.problems);
  failedAny ||= run.failed();
  await run.browser.close();
}

// ================================================================ phone
if (only !== 'desktop') {
  console.log('7. phone (390x844, touch)');
  const run = await openPage(url, 'hour=10', { width: 390, height: 844, settleMs: 800, touch: true });
  page = run.page;
  await g('__lublin.audio.init(), 0');
  // a few metres from the coins (a narrow screen: from the M1 start they are off its edge)
  await g('__lublin.game.teleport(-176.2, -85.6)');
  await zoom(10);
  await page.waitForTimeout(900);
  let p = await g('__lublin.game.hotspotScreen("groschen")');
  await page.touchscreen.tap(p.x, p.y);
  await page.waitForTimeout(400);
  let s = await I();
  const size = (sel) => page.$eval(sel, (el) => { const r = el.getBoundingClientRect(); return { w: r.width, h: r.height, x: r.left, y: r.top, r: r.right, b: r.bottom }; });
  const cardBtn = await size('.hot-card .hc-primary'), cardLook = await size('.hot-card .hc-look'), cardClose = await size('.hot-card .hc-close');
  console.log(`  tap: card ${s.card}, outlined ${s.outlined}; Take ${cardBtn.w}x${cardBtn.h}, Look ${cardLook.w}x${cardLook.h}, close ${cardClose.w}x${cardClose.h}`);
  if (s.card !== 'groschen' || s.outlined !== 'groschen') fail('phone: tap on the groschen did not open its card');
  for (const [n, r] of [['Take', cardBtn], ['Look', cardLook], ['close', cardClose]]) if (r.w < 44 || r.h < 44) fail(`phone: card ${n} ${r.w}x${r.h} < 44`);
  await shot('phone_hover');
  await page.tap('.hot-card .hc-primary');
  await watch(async (gest) => { if (gest === 'reach_ground') { await page.waitForTimeout(250); await shot('phone_pickup'); } },
    async () => { await page.waitForTimeout(260); await shot('phone_fly'); });
  s = await I();
  if (!s.satchel.includes('I13')) fail('phone: Take did not pick the groschen up');
  await clean('phone: groschen');
  // the arcade: a long press looks
  await g('__lublin.game.teleport(0.7, 4.8)');
  await g('(__lublin.renderer.snapTo(0.4, 4.6, 7), 0)'); // the chest and the keys both on the narrow screen
  await page.waitForTimeout(900);
  p = await g('__lublin.game.hotspotScreen("keys")');
  await g(`(() => { const el = document.getElementById('viewport-container');
    el.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: ${p.x}, clientY: ${p.y}, bubbles: true }));
    setTimeout(() => el.dispatchEvent(new PointerEvent('pointerup', { pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: ${p.x}, clientY: ${p.y}, bubbles: true })), 700);
    return 0; })()`);
  await page.waitForTimeout(900);
  s = await I();
  console.log(`  long press on the keys: remark ${s.remark}`);
  if (!s.said.includes('jan.examine.keys.01')) fail('phone: long press did not look');
  // the satchel: sizes
  await page.tap('.satchel-btn');
  await page.waitForTimeout(700);
  s = await I();
  const btn = await size('.sat-primary'), btn2 = await size('.sat-secondary'), close = await size('.sat-close'), tile = await size('.sat-tile'), panel = await size('.satchel');
  console.log(`  satchel ${s.open}: Use ${btn.w}x${btn.h}, Look ${btn2.w}x${btn2.h}, close ${close.w}x${close.h}, tile ${tile.w}x${tile.h}; panel ${panel.x},${panel.y} - ${panel.r},${panel.b}`);
  if (!s.open) fail('phone: satchel button');
  for (const [n, r] of [['Use', btn], ['Look', btn2], ['close', close], ['tile', tile]]) if (r.w < 44 || r.h < 44) fail(`phone: satchel ${n} ${r.w}x${r.h} < 44`);
  if (panel.x < 0 || panel.y < 0 || panel.r > 390 || panel.b > 844) fail('phone: satchel off the screen');
  await page.tap('.sat-tile[data-id="I1"]');
  await page.waitForTimeout(300);
  await shot('phone_satchel');
  await page.tap('.sat-primary'); // Use: the letter in hand
  await page.waitForTimeout(400);
  s = await I();
  const drop = await size('.hold-drop');
  console.log(`  Use: in hand ${s.held}, chip ${s.chip} (put back ${drop.w}x${drop.h})`);
  if (s.held !== 'I1' || !s.chip || s.open) fail('phone: Use did not take the letter in hand');
  if (drop.w < 44 || drop.h < 44) fail('phone: chip button < 44');
  p = await g('__lublin.game.hotspotScreen("register_chest")');
  const over = await g(`(() => { const e = document.elementFromPoint(${p.x}, ${p.y}); return e ? e.tagName + '.' + e.className : null; })()`);
  await page.touchscreen.tap(p.x, p.y);
  await watch();
  await page.waitForTimeout(300);
  s = await I();
  console.log(`  letter on the chest (${Math.round(p.x)},${Math.round(p.y)} on ${over}): said ${s.said.slice(-1)}`);
  if (!s.said.includes('jan.use.chest.other.01')) fail('phone: use on the chest');
  await clean('phone: letter on the chest');
  // the keys, the chest, the register
  p = await g('__lublin.game.hotspotScreen("keys")');
  await page.touchscreen.tap(p.x, p.y);
  await page.waitForTimeout(300);
  await page.tap('.hot-card .hc-primary');
  await watch();
  await g('__lublin.game.useOn("register_chest", "I5")');
  await watch();
  await page.waitForTimeout(300);
  p = await g('__lublin.game.hotspotScreen("register")');
  await page.touchscreen.tap(p.x, p.y);
  await page.waitForTimeout(300);
  s = await I();
  if (s.card !== 'register') fail('phone: tap on the register did not open its card');
  await page.tap('.hot-card .hc-look');
  await until('__lublin.game.items().remark === "jan.examine.register.02"', 20000);
  await page.waitForTimeout(400);
  await shot('phone_register');
  s = await I();
  if (!s.clues.includes('C1')) fail('phone: register examine');
  await clean('phone: register');
  // a person shown the letter
  const j = await g('__lublin.game.jan()');
  const person = await ambientNear(j.x, j.z, 70);
  if (person) {
    await g(`__lublin.game.teleport(${person.x + 1.5}, ${person.z + 1.5})`);
    await g(`(__lublin.renderer.snapTo(${person.x}, ${person.z}, 8), 0)`); // both on the narrow screen
    await page.waitForTimeout(900);
    await g('__lublin.game.hold("I1")');
    await page.waitForTimeout(300);
    await shot('phone_cursor_person');
    p = await citizenScreen(person.id);
    const over = await g(`(() => { const e = document.elementFromPoint(${p.x}, ${p.y}); return e ? e.tagName + '.' + e.className : null; })()`);
    await page.touchscreen.tap(p.x, p.y);
    const t = await until('__lublin.game.dialogue().state === "open"', 25000);
    const st = await I();
    console.log(`  tap on ${person.name} at ${Math.round(p.x)},${Math.round(p.y)} (${over}): conversation after ${t} ms; in hand ${st.held}; Jan ${JSON.stringify(await g('__lublin.game.jan()'))}`);
    await until('/^ambient\\.show\\./.test(__lublin.game.dialogue().line ?? "")', 8000);
    await page.waitForTimeout(400);
    await shot('phone_show_reaction');
    if (t < 0) fail('phone: tap on a person with the letter');
    await until('__lublin.game.dialogue().state === "idle"', 25000);
    await clean('phone: letter shown');
  } else fail('phone: no ambient citizen near');
  // the lineup
  await page.goto(`${url}#cam=-15.5,-25.5,11,0&pause&hour=12&showcase=item_I1,item_I2,item_I3,item_I4,item_I5,item_I6,item_I7,item_I8,item_I9,item_I10,item_I11,item_I12,item_I13,item_I14,item_I16,item_I17,item_I18,item_I15`);
  await page.waitForFunction(() => window.__lublin?.ready === true, null, { timeout: 120000 });
  await page.waitForTimeout(1500);
  await shot('phone_lineup');
  problemsAll.push(...run.problems);
  failedAny ||= run.failed();
  await run.browser.close();
}

for (const p of problemsAll) console.error(p);
console.log(fails.length ? `FAIL (${fails.join(', ')})` : 'OK');
process.exit(fails.length || failedAny ? 1 : 0);
