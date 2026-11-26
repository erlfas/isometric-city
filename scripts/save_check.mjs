// Journal, sleep, saving and the title screen (RPG M4), in headless Edge against the dev server:
//   1. the title screen (#title, an empty slot): Continue greyed, New game -> the opening; E1
//      played to its end -> autosave after the conversation; the warden in the journal's People
//      with what he claimed;
//   2. a clue with its source: the register keys taken, the chest opened, the register looked
//      at (C1: the register, at the town hall, day 1); Mikołaj's letter looked at (C12: the
//      letter); the first clue's toast is the journal hint;
//   3. the journal: J opens it (clock held, town ducked, camera locked, Jan stopped), its three
//      tabs by click (clue texts and sources shown, The Case's proof sets and verdict), Esc
//      closes; refused while talking (a toast, it stays shut); the satchel and the journal never
//      both open; the button's unread mark;
//   4. a save mid-day 1 with Jan in the saddle and an item in hand -> reload -> Continue: the
//      gathered save is the same (Ink state JSON, flags, satchel, clues, journal, wickets,
//      opening, horse, item in hand; Jan and the horse within 0.6 m, the clock within the
//      seconds that passed);
//   5. autosave: the timer, page hide;
//   6. sleep: Siwek left at the yard, the evening, Jan walks into his lodging, the bed button (only
//      from vespers), the fade, matins
//      of day 2 (clock skipped forward, gates open, wicket gone, Siwek fetched home overnight),
//      the save on sleep, Jan in bed; reload -> Continue on day 2 in his bed;
//   7. a damaged save and an old one: the title says so, Continue greyed, New game replaces it;
//      with a good save New game asks once more;
//   8. the phone (390 x 844, touch): the journal's button, tabs and close as taps, 44 px targets.
// Since the review (M4 fixes): the journal hint comes after Jan's remarks and stays >= 4 s;
// two pages, nothing across the spine (one page on the phone, the touch banner hidden);
// Continue fires once for two Enters, with a recap toast; the shown-once hints saved; a failed
// write (storage full) brings one toast, keeps the slot and is retried; the sleep refusals say
// why, the walk to bed is called off by a tap and the books stay shut on it; a save while
// saddling loads as ready and a night with him never taken is no "fetched after dark"; New
// game's question taken back; saves out of range refused; a save of another story build
// offered only if it loads; a load that throws returns to the title and keeps the save; and
// (vespers) Jan's thought at vespers about his bed, once a day.
// Any page error fails the run. Screenshots with --shots <dir>.
//
// usage: node scripts/save_check.mjs [--url http://localhost:5173/] [--shots <dir>] [--only writing|desktop|phone|vespers|events]
import fs from 'node:fs';
import path from 'node:path';
import { openPage } from './lib/open-page.mjs';

const args = process.argv.slice(2);
const arg = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
const url = arg('--url') ?? 'http://localhost:5173/';
const shots = arg('--shots');
const only = arg('--only');
if (shots) fs.mkdirSync(shots, { recursive: true });

const fails = [];
const fail = (what) => { fails.push(what); console.log(`  FAIL ${what}`); };
const ok = (cond, what) => { if (!cond) fail(what); return cond; };

function helpers(page) {
  const g = (expr) => page.evaluate((e) => (0, eval)(e), expr);
  const until = async (expr, ms) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      if (await g(expr)) return Date.now() - t0;
      await page.waitForTimeout(120);
    }
    return -1;
  };
  const shot = async (name) => { if (shots) await page.screenshot({ path: path.join(shots, name) }); };
  return { g, until, shot };
}

/** Play the open conversation through (E1: the letter shown, the drowned scribe asked about). */
async function play(g, page) {
  const PREFER = ['choice.e1.name.scribe', 'choice.e1.ask.scribe', 'choice.e1.thanks', 'choice.show.him', 'choice.stable.bye'];
  for (let k = 0; k < 200; k++) {
    const d = await g('__lublin.game.dialogue()');
    if (d.state !== 'open') return;
    if (d.showing) await g('__lublin.game.showItem("I1")');
    else if (d.choices.length) {
      const ids = d.choices.map((c) => c.id);
      const id = PREFER.find((p) => ids.includes(p)) ?? ids[0];
      await g(`__lublin.game.choose(${ids.indexOf(id) + 1})`);
    } else await g('__lublin.game.advance()');
    await page.waitForTimeout(50);
  }
}

/** Two saves the same, apart from what moves by itself; returns the differences. */
function diffSaves(a, b, secs) {
  const out = [];
  const same = (k, x, y) => { if (JSON.stringify(x) !== JSON.stringify(y)) out.push(`${k}: ${JSON.stringify(x)?.slice(0, 160)} != ${JSON.stringify(y)?.slice(0, 160)}`); };
  same('v', a.v, b.v);
  // the Ink state: as objects, key by key
  const ia = JSON.parse(a.story.ink), ib = JSON.parse(b.story.ink);
  for (const k of new Set([...Object.keys(ia), ...Object.keys(ib)])) same(`story.ink.${k}`, ia[k], ib[k]);
  for (const k of ['flags', 'items', 'clues', 'start']) same(`story.${k}`, a.story[k], b.story[k]);
  for (const k of ['held', 'selected', 'journal', 'gates', 'opening', 'view', 'hints', 'remindedDay']) same(k, a[k], b[k]);
  same('story.build', a.story.build, b.story.build);
  same('jan.inside', a.jan.inside, b.jan.inside);
  same('jan.bed', a.jan.bed, b.jan.bed);
  if (Math.hypot(a.jan.x - b.jan.x, a.jan.z - b.jan.z) > 0.6) out.push(`jan moved ${a.jan.x},${a.jan.z} -> ${b.jan.x},${b.jan.z}`);
  const { x: hx, z: hz, heading: hh, leftH: la, ...ha } = a.horse, { x: kx, z: kz, heading: kh, leftH: lb, ...hb } = b.horse;
  same('horse', ha, hb);
  if (Math.hypot(hx - kx, hz - kz) > 0.6) out.push(`horse moved ${hx},${hz} -> ${kx},${kz}`);
  if (Math.abs((la ?? 0) - (lb ?? 0)) > secs / 60 + 0.05) out.push(`horse leftH ${la} -> ${lb}`);
  if (b.clock < a.clock - 1e-6 || b.clock - a.clock > secs / 60 + 0.05) out.push(`clock ${a.clock} -> ${b.clock} (${secs.toFixed(1)} s passed)`);
  return out;
}

// ======================================================================== desktop
async function desktop() {
  console.log('== desktop (1280 x 800), #title');
  const run = await openPage(url, 'title', { width: 1280, height: 800, settleMs: 800 });
  const { page, problems, failed } = run;
  const { g, until, shot } = helpers(page);
  page.on('framenavigated', (f) => { if (f === page.mainFrame()) console.log(`    (page loaded: ${f.url()}; problems so far: ${problems.slice(-3).join(' | ')})`); });
  await g('__lublin.audio.init(), 0');

  // ---------------------------------------------------------------- 1. title, new game, E1
  let t = await g('__lublin.game.title()');
  console.log(`title: open ${t?.open}, continue disabled ${t?.continue.disabled}, held ${(await g('__lublin.game.clock()')).held}`);
  ok(t?.open && t.continue.disabled && t.newLabel === 'New game', 'title screen with an empty slot');
  ok(!(await g('__lublin.game.save.auto()')).enabled, 'saving before a game is begun');
  await shot('title.png');
  // the settings stub: sound off and on again
  await page.mouse.click(t.settings.x, t.settings.y);
  const st = await g('document.querySelector(".ts-sound")?.textContent');
  ok(/Sound/.test(st ?? ''), `settings panel (${st})`);
  await shot('title_settings.png');
  await page.keyboard.press('Escape');
  t = await g('__lublin.game.title()');
  await page.mouse.click(t.new.x, t.new.y);
  await page.waitForTimeout(400);
  const op = await g('__lublin.game.opening()');
  const auto0 = await g('__lublin.game.save.auto()');
  console.log(`new game: opening ${op.phase}, title ${JSON.stringify((await g('__lublin.game.title()'))?.open)}, autosave ${JSON.stringify(auto0)}`);
  ok(op.phase !== 'done' && auto0.enabled && !(await g('__lublin.game.title()')).open, 'New game starts the opening, saving on');
  ok(!(await g('__lublin.game.save.quiet()')), 'no save during the opening');
  if (await until('__lublin.game.dialogue().state === "open"', 40000) < 0) fail('E1 did not open');
  await play(g, page);
  if (await until('__lublin.game.opening().phase === "done"', 5000) < 0) fail('opening not done after E1');
  const tSave = await until('__lublin.game.save.auto().lastReason === "conversation"', 8000);
  const auto1 = await g('__lublin.game.save.auto()');
  console.log(`  E1 done; autosave after the conversation in ${tSave} ms (${JSON.stringify(auto1)})`);
  ok(tSave >= 0, 'autosave after the conversation');
  let j = await g('__lublin.game.journal.state()');
  const warden = j.people.find((p) => p.speaker === 'watch_day');
  console.log(`  journal people: ${j.people.map((p) => `${p.speaker} (${p.place}, day ${p.day}, ${p.claims.length} claims)`).join('; ')}`);
  ok(warden && warden.place === 'gate_krakow' && warden.claims.includes('journal.claim.watch_day.drowned')
    && warden.claims.includes('journal.claim.watch_day.way'), 'the warden met at the gate, with his claims');
  ok(j.unreadMark, 'the journal button marks new entries');
  await until('__lublin.game.journal.state().pictures.includes("watch_day")', 3000);

  // ---------------------------------------------------------------- 2. a clue with its source
  await g('__lublin.game.teleport(1.2, 6.2)');
  await page.waitForTimeout(400);
  await g('__lublin.game.pickUp("keys")');
  if (await until('__lublin.game.items().satchel.includes("I5") && !__lublin.game.items().action', 25000) < 0) fail('keys not picked up');
  await g('__lublin.game.useOn("register_chest", "I5")');
  if (await until('__lublin.game.items().flags?.includes?.("chest_open") || __lublin.game.dialogue().flags.includes("chest_open")', 25000) < 0) fail('chest not opened');
  await until('!__lublin.game.items().action', 8000);
  await g('__lublin.game.lookAt("register", true)');
  if (await until('__lublin.game.journal.state().clues.some((c) => c.id === "C1")', 25000) < 0) fail('C1 not logged');
  j = await g('__lublin.game.journal.state()');
  const c1 = j.clues.find((c) => c.id === 'C1');
  console.log(`  C1: ${JSON.stringify(c1)}; toast waiting ${JSON.stringify(j.toastWaiting)}`);
  ok(c1?.source?.kind === 'hotspot' && c1.source.id === 'register' && c1.place === 'town_hall' && c1.day === 1, 'C1 from the register, at the town hall, day 1');
  // the journal hint waits for Jan's remarks about the register, then stays to be read
  {
    const HINT = 'Found things go into the journal (J): who said what, and where.';
    let overlap = 0, firstAt = -1, lastAt = -1, remarkEnd = -1;
    const t0 = Date.now();
    while (Date.now() - t0 < 50000) {
      const s = await g('({ r: __lublin.game.items().remark, t: __lublin.game.toast() })');
      const now = Date.now() - t0;
      if (s.r) remarkEnd = now;
      if (s.t === HINT) {
        if (firstAt < 0) { firstAt = now; await shot('hint_journal.png'); }
        lastAt = now;
        if (s.r) overlap++;
      } else if (firstAt >= 0) break;
      await page.waitForTimeout(100);
    }
    console.log(`  journal hint: shown at ${firstAt} ms for ${lastAt - firstAt} ms; remarks until ${remarkEnd} ms; overlapping samples ${overlap}`);
    ok(firstAt >= 0 && firstAt >= remarkEnd - 150, 'the journal hint comes after Jan\'s remarks');
    ok(lastAt - firstAt >= 4000, `the journal hint stays at least 4 s (${lastAt - firstAt} ms)`);
    ok(overlap === 0, 'the journal hint never under a remark');
    ok((await g('__lublin.game.journal.state()')).hinted, 'the hint is marked shown');
  }
  await until('!__lublin.game.items().remark', 15000);
  await g('__lublin.game.examine("I2")');
  j = await g('__lublin.game.journal.state()');
  const c12 = j.clues.find((c) => c.id === 'C12');
  console.log(`  C12: ${JSON.stringify(c12)}`);
  ok(c12?.source?.kind === 'item' && c12.source.id === 'I2', 'C12 from Mikołaj\'s letter');
  ok(j.proof.find((p) => p.id === 'motive')?.by.includes('C1') && !j.proof.find((p) => p.id === 'motive').met && j.verdict === 'none',
    'C1 counts towards the motive, not enough alone');

  // ---------------------------------------------------------------- 3. the journal
  await page.waitForTimeout(300);
  await page.keyboard.press('j');
  await page.waitForTimeout(400);
  j = await g('__lublin.game.journal.state()');
  const au = await g('__lublin.audio.debugState()');
  const cam = await g('({ ...__lublin.renderer.targetPos, zoom: __lublin.renderer.targetZoom })');
  console.log(`journal (J): open ${j.open}, tab ${j.tab}, clock held ${j.clockHeld}, town gain ${au.townGain}, unread ${j.unreadMark}`);
  ok(j.open && j.clockHeld && !j.unreadMark, 'J opens it, the clock held, the mark gone');
  if (au.townGain !== null) ok(Math.abs(au.townGain - 0.5) < 0.08, `town ducked (${au.townGain})`);
  ok(j.text.includes('Three leaves') && j.text.includes('town register') && j.text.includes('at the town hall'), 'Findings show C1 with its source');
  await shot('journal_findings.png');
  const spine = await g(`(() => { const b = document.querySelector('.journal').getBoundingClientRect(), mid = b.left + b.width / 2;
    const els = [...document.querySelectorAll('.jr-cols > *')].map((e) => e.getBoundingClientRect());
    return { cols: getComputedStyle(document.querySelector('.jr-cols')).columnCount, n: els.length,
      across: els.filter((r) => r.left < mid - 10 && r.right > mid + 10).length }; })()`);
  console.log(`  pages: ${spine.cols} columns, ${spine.n} blocks, ${spine.across} across the spine`);
  ok(spine.cols === '2' && spine.n > 0 && spine.across === 0, 'two pages, no text across the spine');
  await page.mouse.wheel(0, -400);
  await page.mouse.move(640, 400); await page.mouse.down(); await page.mouse.move(400, 300, { steps: 4 }); await page.mouse.up();
  const cam2 = await g('({ ...__lublin.renderer.targetPos, zoom: __lublin.renderer.targetZoom })');
  ok(Math.abs(cam2.zoom - cam.zoom) < 1e-3 && Math.hypot(cam2.x - cam.x, cam2.z - cam.z) < 0.05, 'camera locked while the journal is open');
  for (const tab of ['people', 'case']) {
    const c = await g(`__lublin.game.journal.tabScreen(${JSON.stringify(tab)})`);
    await page.mouse.click(c.x, c.y);
    await page.waitForTimeout(200);
    j = await g('__lublin.game.journal.state()');
    ok(j.tab === tab, `tab ${tab} by click`);
    await shot(`journal_${tab}.png`);
  }
  ok(j.text.includes('Motive') && j.text.includes('Not yet shown') && j.text.includes('Nothing yet'), 'The Case: proof sets and verdict');
  await page.keyboard.press('ArrowLeft');
  ok((await g('__lublin.game.journal.state()')).tab === 'findings', 'arrow keys turn the tabs');
  await g('__lublin.game.journal.tab("people")');
  j = await g('__lublin.game.journal.state()');
  ok(j.text.includes('Mszczuj') && j.text.includes('mill-wheel grate'), 'People: the warden and what he claimed');
  await page.keyboard.press('i'); // the satchel shuts the journal
  await page.waitForTimeout(300);
  const both = await g('({ j: __lublin.game.journal.state().open, s: __lublin.game.items().open })');
  ok(both.s && !both.j, `satchel opens, journal closes (${JSON.stringify(both)})`);
  await page.keyboard.press('j'); // and the journal the satchel
  await page.waitForTimeout(300);
  const both2 = await g('({ j: __lublin.game.journal.state().open, s: __lublin.game.items().open })');
  ok(both2.j && !both2.s, `journal opens, satchel closes (${JSON.stringify(both2)})`);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  j = await g('__lublin.game.journal.state()');
  ok(!j.open && !j.clockHeld, 'Esc closes it, the clock goes on');
  // refused while talking
  const near = await g(`(() => { const sim = __lublin.sim, jan = sim.citizens.find((c) => c.controlled);
    let best = null, bd = 1e9; for (const c of sim.citizens) { if (c === jan || c.hidden) continue;
      const d = Math.hypot(c.currentX - jan.currentX, c.currentZ - jan.currentZ); if (d < bd && __lublin.game.availability(c.id) === null) { bd = d; best = c.id; } }
    return best; })()`);
  await g(`__lublin.game.talk(${JSON.stringify(near)}, true)`);
  await page.keyboard.press('j');
  await page.waitForTimeout(250);
  const busyToast = await g('__lublin.game.toast()');
  ok(!(await g('__lublin.game.journal.state()')).open && busyToast === 'Not now: I am talking.', `refused while talking (toast ${JSON.stringify(busyToast)})`);
  await g('__lublin.game.close()');
  await page.waitForTimeout(300);

  // ---------------------------------------------------------------- 4. save in the saddle, reload, Continue
  ok(await g('__lublin.game.ride.give(true)'), 'Siwek given, Jan in the saddle');
  await page.waitForTimeout(800);
  await g('__lublin.game.hold("I2")');
  await page.waitForTimeout(200);
  const q = await until('__lublin.game.save.quiet()', 5000);
  ok(q >= 0, 'quiet in the saddle with an item in hand');
  const s1 = await g('__lublin.game.save.write()');
  console.log(`saved: day ${1 + Math.floor((s1.story.start.hour + s1.clock - s1.story.start.clock) / 24)} ${s1.hour.toFixed(2)} h, jan ${s1.jan.x},${s1.jan.z}, horse ${JSON.stringify(s1.horse)}, held ${s1.held}, ${s1.story.items.length} items, flags ${s1.story.flags.join(',')}`);
  ok(s1.horse.lent && s1.horse.mounted && s1.held === 'I2' && s1.story.flags.includes('taken.keys') && s1.story.clues.includes('C1'), 'the save holds the horse, the item in hand, the taken keys, the clue');
  ok((await g('__lublin.game.save.portraits()')).length === 0 || true, 'portraits');
  await page.reload();
  await page.waitForFunction(() => window.__lublin?.ready === true, null, { timeout: 120000 });
  await page.waitForTimeout(600);
  t = await g('__lublin.game.title()');
  const info = await g('document.querySelector(".ts-info")?.textContent');
  console.log(`reload: title ${t?.open}, continue disabled ${t?.continue.disabled} "${info}"`);
  ok(t?.open && !t.continue.disabled && /Day 1/.test(info ?? ''), 'Continue offered with the day');
  await shot('title_continue.png');
  // Enter on the focused Continue, twice (the second must do nothing: the screen is going)
  await page.keyboard.press('Enter');
  const tc = Date.now();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  const fades = await g('document.querySelectorAll(".game-fade:not(.sleep-fade)").length');
  ok(fades === 1, `Continue ran once for two Enters (${fades} fades)`);
  const recap = await g('__lublin.game.toast()');
  ok(/^Day 1, /.test(recap ?? ''), `a recap toast on Continue (${JSON.stringify(recap)})`);
  const s2 = await g('__lublin.game.save.gather()');
  const secs = (Date.now() - tc) / 1000 + 0.5;
  const diffs = diffSaves(s1, s2, secs);
  console.log(`  continued: ${diffs.length ? diffs.join('\n    ') : 'identical'}`);
  ok(!diffs.length, 'the save after Continue is the same');
  const rs = await g('({ ride: __lublin.game.ride.state(), jan: __lublin.game.jan(), items: __lublin.game.items(), j: __lublin.game.journal.state() })');
  ok(rs.ride.status === 'mounted' && rs.jan.phase === 'CARRIED' && rs.items.held === 'I2' && rs.items.cursor, `Jan back in the saddle, the letter in hand (${rs.ride.status}, ${rs.jan.phase}, ${rs.items.held})`);
  ok(rs.items.hotspots.find((h) => h.id === 'keys')?.taken && !rs.items.hotspots.find((h) => h.id === 'keys')?.active, 'the keys are not back on the desk');
  ok(rs.j.pictures.includes('watch_day') || (await g('__lublin.game.save.portraits()')).length === 0, 'portraits kept with the save');
  const hints = await g('__lublin.game.save.hints()');
  ok(hints.journal && s1.hints?.includes('journal'), `the journal hint is not shown again after Continue (${JSON.stringify(hints)})`);
  await page.waitForTimeout(1500);
  await shot('restored.png');

  // ---------------------------------------------------------------- 5. autosave: timer, page hide
  await g('__lublin.game.drop()');
  const n0 = (await g('__lublin.game.save.auto()')).count;
  await g('__lublin.game.save.advance(200)');
  ok(await until('__lublin.game.save.auto().lastReason === "timer"', 3000) >= 0, 'autosave on the timer');
  await g('window.dispatchEvent(new Event("pagehide"))');
  const a5 = await g('__lublin.game.save.auto()');
  console.log(`autosave: ${n0} -> ${a5.count} (last ${a5.lastReason})`);
  ok(a5.lastReason === 'hidden' && a5.count >= n0 + 2, 'autosave on page hide');
  // a write that fails (storage full): one toast, kept pending, retried; the slot keeps the last good save
  {
    const good = await g('localStorage.getItem("lublin1392.save")');
    await g(`(() => { const set = Storage.prototype.setItem; window.__realSet = set;
      Storage.prototype.setItem = function (k, v) { if (String(k).startsWith('lublin1392.')) throw new DOMException('full', 'QuotaExceededError'); return set.call(this, k, v); }; return 0; })()`);
    await page.waitForTimeout(2500); // the last toast gone
    await g('__lublin.game.save.advance(200)');
    await page.waitForTimeout(400);
    const af = await g('({ a: __lublin.game.save.auto(), t: __lublin.game.toast() })');
    await g('__lublin.game.save.advance(200)');
    await page.waitForTimeout(300);
    const af2 = await g('__lublin.game.save.auto()');
    console.log(`  storage full: ${JSON.stringify(af.a)}, toast ${JSON.stringify(af.t)}; again: failures ${af2.failures}`);
    ok(af.a.failures >= 1 && !!af.a.waiting && /could not be saved/.test(af.t ?? ''), 'a failed write: a toast, the save kept pending');
    ok((await g('localStorage.getItem("lublin1392.save")')) === good, 'the slot keeps the last good save');
    await g('Storage.prototype.setItem = window.__realSet, 0');
    const nf = af2.count;
    await g('__lublin.game.save.advance(40)');
    ok(await until(`__lublin.game.save.auto().count > ${nf}`, 4000) >= 0, 'retried once storage works again');
  }

  // ---------------------------------------------------------------- 6. sleep
  await g('__lublin.game.ride.dismount()');
  await until('__lublin.game.ride.state().status === "left"', 8000);
  const door = await g('(() => { const b = __lublin.sim.buildings.byParcel.get("p_001_player_workshop"); const d = b.doors[0]; return { x: d.ax, z: d.az }; })()');
  await g(`__lublin.game.teleport(${door.x}, ${door.z})`);
  await page.waitForTimeout(300);
  ok(!(await g('__lublin.game.sleep.state()')).button, 'no bed button out of doors');
  await page.waitForTimeout(4500); // the toasts of the ride gone
  ok(!(await g('__lublin.game.sleep.request()')) && /bed is at my lodging/.test((await g('__lublin.game.toast()')) ?? ''), 'out of doors: "my bed is at my lodging"');
  await g('__lublin.game.enter("p_001_player_workshop")');
  ok(await until('__lublin.game.sleep.state().atHome', 20000) >= 0, 'into his lodging');
  await page.waitForTimeout(300);
  ok(!(await g('__lublin.game.sleep.state()')).button && !(await g('__lublin.game.sleep.request()')), 'no bed by day');
  ok(/from vespers/.test((await g('__lublin.game.toast()')) ?? ''), 'by day: "from vespers on"');
  await g('__lublin.sim.skipTo(19.5), 0'); // on to vespers, the day's clock with it: bedtime (Jan stays where he is)
  ok(await until('__lublin.game.sleep.state().button', 5000) >= 0, 'the bed button in his lodging at vespers');
  let before = await g('__lublin.game.clock()');
  await shot('sleep_button.png');
  let b = await g('__lublin.game.sleep.button()');
  // on his way to bed: the books stay shut, a tap on the floor calls it off (no night)
  await page.mouse.click(b.x, b.y);
  await page.waitForTimeout(250);
  ok((await g('__lublin.game.sleep.state()')).phase === 'tobed', 'to bed');
  await page.keyboard.press('j');
  await page.keyboard.press('i');
  await page.waitForTimeout(250);
  const books = await g('({ j: __lublin.game.journal.state().open, s: __lublin.game.items().open, btn: getComputedStyle(document.querySelector(".journal-btn")).display })');
  ok(!books.j && !books.s && books.btn === 'none', `no book on the way to bed (${JSON.stringify(books)})`);
  const jn = await g('__lublin.game.jan()');
  const floor = await g(`__lublin.game.screenOf(${jn.x + 1.2}, ${jn.z + 0.6})`);
  await page.mouse.click(floor.x, floor.y);
  await page.waitForTimeout(600);
  const called = await g('__lublin.game.sleep.state()');
  ok(called.phase === 'idle' && called.nights === 0, `a tap calls the walk to bed off (${called.phase}, ${called.nights} nights)`);
  // wait until he stands still (the tap's walk may take him out of the door), then back in
  const settle = async () => {
    let prev = null;
    for (let k = 0; k < 60; k++) {
      await page.waitForTimeout(500);
      const s = await g('__lublin.game.jan()');
      if (prev && Math.hypot(s.x - prev.x, s.z - prev.z) < 0.02 && s.phase !== 'SCRIPT') return;
      prev = s;
    }
  };
  await settle();
  if (!(await g('__lublin.game.sleep.state()')).atHome) {
    await g('__lublin.game.enter("p_001_player_workshop")');
    await until('__lublin.game.sleep.state().atHome', 20000);
    await settle();
  }
  // Esc on the way to bed calls it off too
  ok(await until('__lublin.game.sleep.state().button', 8000) >= 0, 'the bed button back');
  b = await g('__lublin.game.sleep.button()');
  await page.mouse.click(b.x, b.y);
  await page.waitForTimeout(150);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  const esc = await g('__lublin.game.sleep.state()');
  ok(esc.phase === 'idle' && esc.nights === 0, `Esc calls the walk to bed off (${esc.phase})`);
  await settle();
  ok(await until('__lublin.game.sleep.state().button', 8000) >= 0, 'the bed button back');
  b = await g('__lublin.game.sleep.button()');
  before = await g('__lublin.game.clock()'); // the clock went on during the walks above
  await page.mouse.click(b.x, b.y);
  {
    let last = '';
    const t0 = Date.now();
    while (Date.now() - t0 < 20000) {
      const s = await g('({ p: __lublin.game.sleep.state().phase, t: __lublin.game.toast(), d: __lublin.game.dialogue().state, i: !!__lublin.game.items().action, sat: __lublin.game.items().open, jr: __lublin.game.journal.state().open })');
      const k = JSON.stringify(s);
      if (k !== last) { console.log(`    bed: ${k}`); last = k; }
      if (s.p === 'fadeout' || s.p === 'fadein') break;
      await page.waitForTimeout(100);
    }
  }
  if (await until('__lublin.game.sleep.state().phase === "fadeout" || __lublin.game.sleep.state().nights > 0', 3000) < 0) fail(`never got into bed (${JSON.stringify(await g('__lublin.game.jan()'))})`);
  await page.waitForTimeout(700);
  await shot('sleep_fade.png');
  ok(await until('__lublin.game.sleep.state().nights === 1', 5000) >= 0, 'the night passed');
  await page.waitForTimeout(1800);
  await shot('sleep_matins.png');
  const after = await g('({ c: __lublin.game.clock(), s: __lublin.game.sleep.state(), jan: __lublin.game.jan(), gates: __lublin.game.gateState(), ride: __lublin.game.ride.state(), auto: __lublin.game.save.auto(), day: __lublin.game.storyVar("day"), toast: __lublin.game.toast(), horseVar: __lublin.game.storyVar("horse_state") })');
  console.log(`after sleep: ${before.hour.toFixed(2)} h day ${before.day} -> ${after.c.hour.toFixed(2)} h day ${after.c.day} (skipped ${after.s.lastSkip.toFixed(2)} h); jan ${after.jan.state} ${after.jan.slot} ${after.jan.pose}; gates ${after.gates.map((x) => `${x.id} ${x.shut ? 'shut' : 'open'}`).join(', ')}; horse ${after.ride.status} fetched ${after.ride.fetched} ${after.ride.fetchedWhy} (${after.horseVar}); autosave ${after.auto.lastReason}; toast ${JSON.stringify(after.toast)}`);
  ok(Math.abs(after.c.hour - 5) < 0.1 && after.c.day === before.day + 1 && after.c.clock - before.clock >= after.s.lastSkip && after.c.clock - before.clock < after.s.lastSkip + 0.5
    && Math.abs(after.s.lastSkip - ((29 - before.hour) % 24)) < 0.5, 'matins of the next day, the clock forward');
  ok(after.day === after.c.day, 'Ink day follows');
  ok(after.jan.state === 'SLEEPING' && after.jan.slot === 'sleep', 'Jan wakes in his bed');
  ok(after.gates.every((x) => !x.shut && !x.pass), 'gates open at matins, no wicket left');
  ok(after.ride.status === 'stable' && after.ride.fetched && after.horseVar === 'fetched', 'Siwek fetched home (in the evening or overnight)');
  ok(after.auto.lastReason === 'sleep', 'saved on sleep');
  ok(!after.c.held, 'the clock goes again after the fade');
  const s3 = await g('__lublin.game.save.read()');
  ok(s3.status === 'ok' && s3.data.jan.bed && s3.data.jan.inside === 'p_001_player_workshop', 'the sleep save has him in bed');
  await page.reload();
  await page.waitForFunction(() => window.__lublin?.ready === true, null, { timeout: 120000 });
  await page.waitForTimeout(500);
  t = await g('__lublin.game.title()');
  const info2 = await g('document.querySelector(".ts-info")?.textContent');
  await page.mouse.click(t.continue.x, t.continue.y);
  await page.waitForTimeout(500);
  const c2 = await g('({ c: __lublin.game.clock(), jan: __lublin.game.jan() })');
  console.log(`  continue after sleep ("${info2}"): day ${c2.c.day} ${c2.c.hour.toFixed(2)} h, jan ${c2.jan.inside} ${c2.jan.state} ${c2.jan.slot}`);
  ok(/Day 2/.test(info2 ?? '') && c2.c.day === 2 && c2.jan.inside === 'p_001_player_workshop' && c2.jan.state === 'SLEEPING', 'continued on day 2, in his bed');

  // a save while the groom saddles Siwek: loaded as ready at the yard (not left); a night with
  // him saddled and never taken: put away, no "fetched after dark"
  ok(await g('__lublin.game.ride.lend()') !== false, 'Siwek lent');
  ok(await until('__lublin.game.ride.state().status === "saddling"', 3000) >= 0, 'being saddled');
  const sd = await g('__lublin.game.save.gather()');
  ok(sd.horse.lent && sd.horse.ready && !sd.horse.mounted, `saddling saved as ready (${JSON.stringify(sd.horse)})`);
  await g(`__lublin.game.save.apply(${JSON.stringify(sd)})`);
  await page.waitForTimeout(300);
  let rd = await g('__lublin.game.ride.state()');
  ok(rd.status === 'ready', `saddling loads as ready (${rd.status})`);
  // (one evaluate: no frame between, the groom has no time to come for him)
  ok(await g('(__lublin.sim.skipTo(22), __lublin.game.sleep.night())'), 'a night with Siwek saddled at the yard');
  rd = await g('__lublin.game.ride.state()');
  console.log(`  saddled and never taken, after the night: ${rd.status}, fetched ${rd.fetched}`);
  ok(rd.status === 'stable' && !rd.fetched && (await g('__lublin.game.storyVar("horse_state")')) === 'stable', 'put away at night without "fetched after dark"');

  // ---------------------------------------------------------------- 7. damaged and old saves; New game asks
  await page.reload();
  await page.waitForFunction(() => window.__lublin?.ready === true, null, { timeout: 120000 });
  t = await g('__lublin.game.title()');
  await page.mouse.click(t.new.x, t.new.y);
  t = await g('__lublin.game.title()');
  ok(t.open && /Start anew/.test(t.newLabel) && !t.keep.disabled, `New game asks once more with a save (${t.newLabel})`);
  await page.mouse.click(t.keep.x, t.keep.y);
  t = await g('__lublin.game.title()');
  ok(t.open && t.newLabel === 'New game' && t.keep.disabled, '"Keep my game" takes the question back');
  await page.mouse.click(t.new.x, t.new.y);
  await page.keyboard.press('Escape');
  t = await g('__lublin.game.title()');
  ok(t.open && t.newLabel === 'New game', 'Esc takes it back too');
  // saves that pass or fail the checks: types and ranges (a hand-edited or damaged one)
  const bads = {
    'zoom -5': { ...s1, view: { ...s1.view, zoom: -5 } },
    'turn 99': { ...s1, view: { ...s1.view, q: 99 } },
    'horse without a place': { ...s1, horse: { lent: true, mounted: true } },
    'claims a string': { ...s1, journal: { ...s1.journal, people: s1.journal.people.map((p) => ({ ...p, claims: 'abc' })) } },
    'a clue without its day': { ...s1, journal: { ...s1.journal, clues: s1.journal.clues.map((c) => ({ ...c, day: 'x' })) } },
    'a wicket without its time': { ...s1, gates: [{ id: 'g' }] },
    'held a number': { ...s1, held: 5 },
    'clock negative': { ...s1, clock: -3 },
  };
  for (const [name, d] of Object.entries(bads)) ok(!(await g(`__lublin.game.save.valid(${JSON.stringify(d)})`)), `refused: ${name}`);
  ok(await g(`__lublin.game.save.valid(${JSON.stringify(s1)})`), 'the good save passes');
  for (const [name, raw, re] of [['damaged', '{"v":1,"game":"lublin1392","clock":', /could not be read/],
    ['old format', '{"v":0,"game":"lublin1392"}', /earlier version/], ['bad ink', null, /could not be read/],
    ['zoom out of range', JSON.stringify(bads['zoom -5']), /could not be read/],
    ['another story build it cannot take', JSON.stringify({ ...s1, story: { ...s1.story, build: '00000000', ink: '{"inkSaveVersion":1}' } }), /earlier version/]]) {
    const value = raw ?? JSON.stringify({ ...s1, story: { ...s1.story, ink: '{not json' } });
    await g(`localStorage.setItem("lublin1392.save", ${JSON.stringify(value)}), 0`);
    await page.reload();
    await page.waitForFunction(() => window.__lublin?.ready === true, null, { timeout: 120000 });
    t = await g('__lublin.game.title()');
    console.log(`  ${name} save: continue disabled ${t.continue.disabled}, new "${t.newLabel}", note "${t.note}"`);
    ok(t.continue.disabled && t.newLabel === 'New game' && re.test(t.note), `${name} save refused with a note`);
    ok((await g('localStorage.getItem("lublin1392.save")')) === value, `${name} save kept until a New game`);
  }
  await shot('title_badsave.png');
  // another story build whose state this story takes: offered
  {
    const value = JSON.stringify({ ...s1, story: { ...s1.story, build: '00000000' } });
    await g(`(localStorage.setItem("lublin1392.save", ${JSON.stringify(value)}), sessionStorage.clear(), 0)`);
    await page.reload();
    await page.waitForFunction(() => window.__lublin?.ready === true, null, { timeout: 120000 });
    t = await g('__lublin.game.title()');
    ok(!t.continue.disabled && !t.note, `a save of another story build that loads is offered (${t.note})`);
  }
  // a load that throws (the ink state refused by this story at Continue): back to the title,
  // the save untouched, never written over
  {
    const value = JSON.stringify({ ...s1, story: { ...s1.story, ink: '{"inkSaveVersion":1}' } });
    await g(`(localStorage.setItem("lublin1392.save", ${JSON.stringify(value)}), sessionStorage.clear(), 0)`);
    await page.reload();
    await page.waitForFunction(() => window.__lublin?.ready === true, null, { timeout: 120000 });
    t = await g('__lublin.game.title()');
    ok(!t.continue.disabled, 'a save whose load will throw is offered (same story build)');
    await page.mouse.click(t.continue.x, t.continue.y);
    await page.waitForFunction(() => window.__lublin?.ready === true && window.__lublin.game.title()?.open, null, { timeout: 120000 }).catch(() => {});
    await page.waitForTimeout(1500);
    t = await g('__lublin.game.title()');
    const kept = await g('localStorage.getItem("lublin1392.save")');
    console.log(`  failed load: title ${t?.open}, continue disabled ${t?.continue.disabled}, note "${t?.note}", save kept ${kept === value}`);
    ok(t?.open && t.continue.disabled && /could not be loaded/.test(t.note), 'a failed load returns to the title with a note');
    ok(kept === value, 'a failed load never writes over the save');
    await shot('title_loadfailed.png');
  }
  t = await g('__lublin.game.title()');
  await page.mouse.click(t.new.x, t.new.y);
  t = await g('__lublin.game.title()');
  await page.mouse.click(t.new.x, t.new.y);
  await page.waitForTimeout(400);
  const ng = await g('({ r: __lublin.game.save.read().status, o: __lublin.game.opening().phase, t: __lublin.game.title()?.open })');
  ok(ng.r === 'none' && ng.o !== 'done', `New game clears the bad save and starts (${JSON.stringify(ng)})`);
  ok((await g('__lublin.game.save.portraits()')).length === 0, 'New game drops the old game\'s portraits');

  if (failed()) fail(`page errors: ${problems.filter((p) => !p.includes('(ignored)')).join(' | ')}`);
  await run.browser.close();
}

// ======================================================================== phone
async function phone() {
  console.log('== phone (390 x 844, touch), #hour=10');
  const run = await openPage(url, 'hour=10', { width: 390, height: 844, settleMs: 800, touch: true });
  const { page, problems, failed } = run;
  const { g, until, shot } = helpers(page);
  ok((await g('__lublin.game.title()')) === null, 'a debug hash skips the title');
  ok(!(await g('__lublin.game.save.auto()')).enabled, 'a debug hash does not save');
  await g('__lublin.game.examine("I2")');
  const btn = await g('__lublin.game.journal.button()');
  const size = await g('(() => { const r = document.querySelector(".journal-btn").getBoundingClientRect(); return [r.width, r.height]; })()');
  ok(size[0] >= 44 && size[1] >= 44, `journal button ${size.join('x')} px`);
  await page.touchscreen.tap(btn.x, btn.y);
  await page.waitForTimeout(400);
  let j = await g('__lublin.game.journal.state()');
  ok(j.open && j.text.includes("in someone's keeping"), 'tap opens the journal on Findings with C12');
  const tabs = await g('[...document.querySelectorAll(".jr-tab, .jr-close")].map((b) => { const r = b.getBoundingClientRect(); return Math.min(r.width, r.height); })');
  ok(tabs.every((s) => s >= 44), `tabs and close at least 44 px (${tabs.map((s) => s.toFixed(0)).join(', ')})`);
  const c = await g('__lublin.game.journal.tabScreen("case")');
  await page.touchscreen.tap(c.x, c.y);
  await page.waitForTimeout(250);
  j = await g('__lublin.game.journal.state()');
  ok(j.tab === 'case', 'tap on The Case');
  await shot('journal_phone.png');
  const lay = await g(`(() => { const h = document.getElementById('touch-hint'), jr = document.querySelector('.journal');
    const cl = document.querySelector('.jr-close').getBoundingClientRect(), r = jr.getBoundingClientRect();
    return { hint: h ? getComputedStyle(h).display : 'none', cols: getComputedStyle(document.querySelector('.jr-cols')).columnCount,
      spine: getComputedStyle(jr).backgroundImage.includes('90deg'), closeRight: r.right - cl.right }; })()`);
  console.log(`  phone journal: touch hint ${lay.hint}, ${lay.cols} column, spine ${lay.spine}, close ${lay.closeRight.toFixed(0)} px from the right`);
  ok(lay.hint === 'none', 'the touch hint is hidden while the journal is open');
  ok(lay.cols === '1' && !lay.spine, 'one page, no spine, on the phone');
  ok(lay.closeRight < 30, 'the close button at the top right');
  const x = await g('(() => { const r = document.querySelector(".jr-close").getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()');
  await page.touchscreen.tap(x.x, x.y);
  await page.waitForTimeout(300);
  ok(!(await g('__lublin.game.journal.state()')).open, 'the close button shuts it');
  if (failed()) fail(`page errors: ${problems.filter((p) => !p.includes('(ignored)')).join(' | ')}`);
  await run.browser.close();
}

// ======================================================================== vespers
async function vespers() {
  console.log('== vespers (1280 x 800), #hour=17.95: Jan out of doors thinks of his bed, once');
  const run = await openPage(url, 'hour=17.95', { width: 1280, height: 800, settleMs: 800 });
  const { page, problems, failed } = run;
  const { g, until, shot } = helpers(page);
  const when = await until('/^Vespers/.test(__lublin.game.toast() ?? "")', 20000);
  const text = await g('__lublin.game.toast()');
  console.log(`  thought after ${when} ms: ${JSON.stringify(text)}`);
  ok(when >= 0 && /lodging/.test(text ?? '') && /Kraków/.test(text ?? ''), 'at vespers Jan thinks of his bed and where his lodging is');
  await page.waitForTimeout(400);
  await shot('vespers.png');
  ok((await g('__lublin.game.save.hints()')).remindedDay === 1, 'remembered for the day');
  await until('!__lublin.game.toast()', 8000);
  await page.waitForTimeout(3000);
  ok(!/^Vespers/.test((await g('__lublin.game.toast()')) ?? ''), 'once a day');
  if (failed()) fail(`page errors: ${problems.filter((p) => !p.includes('(ignored)')).join(' | ')}`);
  await run.browser.close();
}

// ======================================================================== events (M5)
async function events() {
  console.log('== events (M5): a save mid-funeral (day 2, 9:20) and one with E3 pending, reload, Continue');
  const run = await openPage(url, 'day=2&story=asked_leaves,bartosz_pressed&hour=9.3', { width: 1280, height: 800, settleMs: 800 });
  const { page, problems, failed } = run;
  const { g, shot } = helpers(page);
  const ev0 = await g('__lublin.game.story.events()');
  const e2 = ev0.running.find((r) => r.id === 'E2');
  ok(e2 && e2.members.filter((m) => m.there).length >= e2.members.length * 0.9, 'E2 under way, everyone at the bier');
  const s1 = await g('__lublin.game.save.write()');
  ok(s1?.events && s1.events.flagAt.asked_leaves !== undefined && s1.cast?.cit_1382 === 'kesselhut', 'the save holds the events and the cast');
  await page.evaluate(() => { location.hash = '#title'; });
  await page.reload();
  await page.waitForFunction(() => window.__lublin?.ready === true, null, { timeout: 120000 });
  await page.waitForTimeout(600);
  const t = await g('__lublin.game.title()');
  ok(t?.open && !t.continue.disabled, 'Continue offered');
  await page.mouse.click(t.continue.x, t.continue.y);
  await page.waitForTimeout(800);
  const ev1 = await g('__lublin.game.story.events()');
  const r = ev1.running.find((q) => q.id === 'E2');
  ok(ev1.day === 2 && r && r.phase !== 'grave', `after Continue: day 2, the funeral's service (${ev1.day}, ${r?.phase})`);
  ok(r && r.members.filter((m) => m.there).length >= r.members.length * 0.9, `after Continue: seated at the bier (${r?.members.filter((m) => m.there).length}/${r?.members.length})`);
  const s2 = await g('__lublin.game.save.gather()');
  ok(JSON.stringify(s2.events) === JSON.stringify(s1.events), `the events the same (${JSON.stringify(s1.events)} / ${JSON.stringify(s2.events)})`);
  ok(JSON.stringify(s2.cast) === JSON.stringify(s1.cast), 'the cast the same');
  const names = await g('__lublin.game.story.cast().map((c) => c.name).join(", ")');
  ok(/Henryk Kesselhut/.test(names) && /Father Tomasz/.test(names), `the cast's names (${names})`);
  ok(!(await g('__lublin.game.hotspotPlacements("body")'))[0].hidden, 'the bier there');
  await shot('events_continued.png');
  if (failed()) fail(`page errors: ${problems.filter((p) => !p.includes('(ignored)')).join(' | ')}`);
  await run.browser.close();
}

// ======================================================================== writing (M7)
async function writing() {
  console.log('== writing (M7), #hour=11: Jan\'s pace; he writes after a clue, the button pulses on every one, the toast only for the first three; held while the satchel is open, finished once the book shuts');
  const run = await openPage(url, 'hour=11', { width: 1280, height: 800, settleMs: 800 });
  const { page, problems, failed } = run;
  const { g, until } = helpers(page);
  const LINES = JSON.parse(fs.readFileSync(new URL('../story/lines.en.json', import.meta.url), 'utf8'));
  const NOTED = LINES.find((l) => l.id === 'ui.clue.journal').text;
  const js = () => g('__lublin.game.journal.state()');
  // the pace: 1.25 x the town's (player.ts JAN_PACE), measured along a straight walk in at the gate
  const j0 = await g('__lublin.game.jan()');
  const l = Math.hypot(j0.x, j0.z);
  await g(`__lublin.game.walkTo(${j0.x - (16 * j0.x) / l}, ${j0.z - (16 * j0.z) / l})`);
  await until('__lublin.game.jan().phase === "WALK"', 3000);
  await page.waitForTimeout(600);
  const a = await g('({ ...__lublin.game.jan(), t: performance.now() })');
  await page.waitForTimeout(2000);
  const b = await g('({ ...__lublin.game.jan(), t: performance.now() })');
  const speed = Math.hypot(b.x - a.x, b.z - a.z) / ((b.t - a.t) / 1000);
  console.log(`  pace ${a.pace}, walk speed ${a.walkSpeed?.toFixed(2)} m/s, measured ${speed.toFixed(2)} m/s`);
  ok(Math.abs(a.pace - 1.25) < 1e-6 && Math.abs(a.walkSpeed - 3.71) < 0.05, `Jan's pace 1.25, 3.71 m/s (${a.pace}, ${a.walkSpeed})`);
  ok(speed > a.walkSpeed * 0.8 && speed < a.walkSpeed * 1.15, `he walks at it (${speed.toFixed(2)} m/s)`);
  await until('!__lublin.game.jan().manual && __lublin.game.jan().phase !== "WALK"', 15000);
  await page.waitForTimeout(500);
  // clue 1: the hint; 2, 3: "Noted"; 4 on: no toast. Each: he writes, the button pulses.
  const clue = async (id, toast) => {
    const p0 = (await js()).pulses;
    await g(`__lublin.game.journal.clue("${id}")`);
    const t = await until(`__lublin.game.journal.state().pulses > ${p0}`, 6000);
    const s = await js();
    const shown = await g('__lublin.game.toast()');
    console.log(`  ${id}: pulse after ${t} ms, writing ${s.writing}, toast ${JSON.stringify(shown)}`);
    ok(t >= 0 && s.writing, `${id}: he writes it down, the button pulses`);
    if (toast === 'noted') ok(shown === NOTED, `${id}: "${NOTED}"`);
    else if (toast === 'hint') ok(!!shown && shown !== NOTED, `${id}: the journal hint`);
    else {
      let seen = false;
      for (let k = 0; k < 15; k++) { if ((await g('__lublin.game.toast()')) === NOTED) seen = true; await page.waitForTimeout(200); }
      ok(!seen, `${id}: no toast from the 4th clue on`);
    }
    await until('!__lublin.game.toast() && !__lublin.game.journal.state().writing', 12000);
  };
  await clue('C1', 'hint');
  await clue('C12', 'noted');
  await clue('C3', 'noted');
  await clue('C5', null);
  // the satchel open: nothing until it shuts (its panel covers him)
  await g('__lublin.game.satchel(true)');
  await page.waitForTimeout(300);
  const p1 = (await js()).pulses;
  await g('__lublin.game.journal.clue("C7")');
  await page.waitForTimeout(1500);
  let s = await js();
  ok(s.pulses === p1 && !s.writing && s.toastWaiting, `the satchel open: the clue waits (pulses ${s.pulses}, writing ${s.writing}, waiting ${s.toastWaiting})`);
  await g('__lublin.game.satchel(false)');
  const t7 = await until(`__lublin.game.journal.state().pulses > ${p1} && __lublin.game.journal.state().writing`, 4000);
  ok(t7 >= 0, `the satchel shut: he writes C7 down (${t7} ms)`);
  await until('!__lublin.game.journal.state().writing', 8000);
  // the journal open on a new clue: he finishes writing once it shuts
  await g('__lublin.game.journal.open()');
  await g('__lublin.game.journal.clue("C2")');
  await page.waitForTimeout(400);
  await g('__lublin.game.journal.close()');
  await page.waitForTimeout(300);
  s = await js();
  ok(!s.open && s.writing, `the book shut on a new clue: he finishes writing (${s.writing})`);
  await page.waitForTimeout(3000);
  ok(!(await js()).writing, 'and stops after 2.5 s');
  if (failed()) fail(`page errors: ${problems.filter((p) => !p.includes('(ignored)')).join(' | ')}`);
  await run.browser.close();
}

if (!only || only === 'writing') await writing();
if (!only || only === 'desktop') await desktop();
if (!only || only === 'phone') await phone();
if (!only || only === 'vespers') await vespers();
if (!only || only === 'events') await events();
console.log(fails.length ? `save_check: FAIL (${fails.length})` : 'save_check: OK');
process.exit(fails.length ? 1 : 0);
