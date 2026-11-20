// Conversations (RPG M2, src/game/conversation.ts) end to end, through __lublin.game:
//   1. the opening (E1): the game starts at 10:00 by the halted wagon, the gate's day warden
//      walks up and questions Jan; play it to the end, taking every aside (who asks, refusing
//      the letter, the standing "Show him something...", the drowned scribe); the clock stands
//      while the panel is open, portraits are drawn, the Ink variables and flags are set, the
//      controls hint toast follows;
//   2. three ambient citizens of different trade groups: Jan walks up (they wait), the
//      generic reply, the town's talk (a rumour) or leave-taking, and the end.
//
// usage: node scripts/dialogue_check.mjs [--url http://localhost:5173/]
// Needs the dev server (npm run dev). Takes about a minute. Exit code 1 on any failure.
import { openPage } from './lib/open-page.mjs';

const args = process.argv.slice(2);
const ui = args.indexOf('--url');
const url = ui >= 0 ? args[ui + 1] : 'http://localhost:5173/';

const { browser, page, problems, failed } = await openPage(url, 'opening', { settleMs: 500 });
const fails = [];
const fail = (what) => { fails.push(what); console.log(`  FAIL ${what}`); };
const g = (expr) => page.evaluate((e) => (0, eval)(e), expr);
const until = async (expr, ms) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (await g(expr)) return Date.now() - t0;
    await page.waitForTimeout(200);
  }
  return -1;
};

// ---------------------------------------------------------------- 1. the opening
const op0 = await g('__lublin.game.opening()');
const start = await g('({ hour: __lublin.sim.simTimeHours, wagon: __lublin.wagon.stats(), jan: __lublin.game.jan() })');
console.log(`opening: ${JSON.stringify(op0)}  clock ${start.hour.toFixed(2)}  wagon te ${start.wagon.te} (arrive ${start.wagon.tArrive}, leave ${start.wagon.tLeave})`);
if (!op0.warden) fail('no warden cast');
if (Math.abs(start.hour - 10) > 0.1) fail(`clock at start ${start.hour}`);
// beside the wagon (on its side toward the camera: src/game/opening.ts)
const wagonAt = Math.hypot(start.jan.x - start.wagon.x, start.jan.z - start.wagon.z);
if (start.wagon.te < start.wagon.tArrive || start.wagon.te > start.wagon.tLeave || wagonAt > 5) fail(`not by the halted wagon (te ${start.wagon.te}, ${wagonAt.toFixed(1)} m from it)`);
const tOpen = await until('__lublin.game.dialogue().state === "open"', 40000);
const d0 = await g('__lublin.game.dialogue()');
console.log(`  warden came and the questioning opened after ${tOpen} ms: knot ${d0.knot}, line ${d0.line}`);
if (tOpen < 0 || d0.knot !== 'watch_day' || d0.partner !== op0.warden) fail('E1 did not open');
await until('__lublin.game.dialogue().ease >= 1 && __lublin.game.dialogue().portraits >= 2', 5000);
const hourOpen = await g('__lublin.sim.simTimeHours');

// Preferred picks, in order; the first available one is taken at each choice.
const PREFER = ['choice.e1.name.ask', 'choice.show.him', 'choice.e1.name.scribe', 'choice.e1.letter.refuse',
  'choice.e1.letter.show', 'choice.e1.ask.scribe', 'choice.e1.thanks'];
const picked = [];
let shown = false, steps = 0;
for (; steps < 200; steps++) {
  const d = await g('__lublin.game.dialogue()');
  if (d.state !== 'open') break;
  if (!d.clockHeld) fail('clock not held while talking');
  if (d.choices.length) {
    const ids = d.choices.map((c) => c.id);
    let id = PREFER.find((p) => ids.includes(p) && (p !== 'choice.show.him' || !shown));
    if (!id) id = ids.find((x) => x !== 'choice.show.him');
    if (id === 'choice.show.him') shown = true;
    picked.push(id);
    await g(`__lublin.game.choose(${ids.indexOf(id) + 1})`);
  } else await g('__lublin.game.advance()');
  await page.waitForTimeout(60);
}
const e1 = await g('({ d: __lublin.game.dialogue(), hour: __lublin.sim.simTimeHours, done: __lublin.game.storyVar("e1_done"), letter: __lublin.game.storyVar("letter_shown"), held: __lublin.sim.clockHeld })');
const hist = e1.d.history;
console.log(`  picked: ${picked.join(' > ')}`);
console.log(`  ${hist.length} lines in the last stretch; e1_done ${e1.done}, letter_shown ${e1.letter}, flags ${e1.d.flags.join(',')}`);
console.log(`  clock ${hourOpen.toFixed(3)} at the first line -> ${e1.hour.toFixed(3)} at the end`);
if (e1.d.state !== 'idle') fail('E1 did not end');
if (!e1.done || !e1.letter || !e1.d.flags.includes('e1_done')) fail('E1 variables/flags not set');
for (const p of ['choice.e1.name.ask', 'choice.show.him', 'choice.e1.letter.refuse', 'choice.e1.letter.show', 'choice.e1.ask.scribe', 'choice.e1.thanks']) {
  if (!picked.includes(p)) fail(`choice ${p} never offered`);
}
if (Math.abs(e1.hour - hourOpen) > 0.01) fail('the clock ran during the conversation');
if (e1.held) fail('clock still held after the end');
const toast = await g('__lublin.game.toast()');
console.log(`  toast after: ${JSON.stringify(toast)}`);
if (!toast) fail('no controls hint after E1');
const after = await g('__lublin.game.opening()');
if (after.phase !== 'done') fail(`opening phase ${after.phase}`);

// ---------------------------------------------------------------- 2. ambient citizens
const people = await g(`(() => {
  const L = __lublin, sim = L.sim, j = L.game.jan(), groups = new Map();
  const group = (t) => /halberdier|watch/i.test(t) ? 'guard' : /groom|farrier|stable|hay boy|saddler|postilion/i.test(t) ? 'stable'
    : /merchant|factor/i.test(t) ? 'merchant' : /friar|vicar/i.test(t) ? 'clergy' : /baker|brewer|butcher|miller/i.test(t) ? 'food'
    : /quarry|woodcutter|bog|collier|smelter|carter/i.test(t) ? 'labour' : 'craft';
  const cands = sim.citizens.filter((c) => !c.hidden && !c.controlled && c.name !== 'Mszczuj' && c.state !== 'SLEEPING'
    && sim.nav.isFree(c.currentX, c.currentZ) && !sim.isCarried(sim.indexOf(c.id)))
    .map((c) => ({ id: c.id, name: c.name, trade: c.trade, g: group(c.trade), d: Math.hypot(c.currentX - j.x, c.currentZ - j.z) }))
    .filter((c) => c.d < 60).sort((a, b) => a.d - b.d);
  for (const c of cands) if (!groups.has(c.g)) groups.set(c.g, c);
  // one per trade group first (the stable's crew last: they give no choice), then the nearest others
  const out = [...groups.values()].sort((a, b) => (a.g === 'stable') - (b.g === 'stable'));
  for (const c of cands) if (out.length < 3 && !out.includes(c)) out.push(c);
  return out.slice(0, 3);
})()`);
if (people.length < 3) fail(`only ${people.length} ambient citizens near Jan`);
let k = 0;
for (const p of people) {
  const ok = await g(`__lublin.game.talk(${JSON.stringify(p.id)})`);
  const t = await until('__lublin.game.dialogue().state === "open"', 30000);
  const d = await g('__lublin.game.dialogue()');
  const jan = await g('__lublin.game.jan()');
  const pc = await g(`__lublin.game.player.jan && __lublin.sim.citizens.find((c) => c.id === ${JSON.stringify(p.id)})`);
  const apart = Math.hypot(jan.x - pc.currentX, jan.z - pc.currentZ);
  console.log(`ambient ${p.g.padEnd(8)} ${p.name} (${p.trade}), ${p.d.toFixed(0)} m off: walked up in ${t} ms, ${apart.toFixed(1)} m apart, knot ${d.knot}, line ${d.line}`);
  if (!ok || t < 0 || d.knot !== 'ambient' || !/^ambient\./.test(d.line ?? '')) { fail(`ambient ${p.id}`); await g('__lublin.game.close()'); continue; }
  if (apart > 3) fail(`ambient ${p.id}: ${apart.toFixed(1)} m apart`);
  // the first asks for news, the others take leave
  for (let s = 0; s < 20; s++) {
    const x = await g('__lublin.game.dialogue()');
    if (x.state !== 'open') break;
    if (x.choices.length) {
      const want = k === 0 ? 'choice.ambient.news' : 'choice.ambient.bye';
      const n = x.choices.findIndex((c) => c.id === want) + 1;
      if (!n) { fail(`ambient ${p.id}: no ${want}`); await g('__lublin.game.close()'); break; }
      await g(`__lublin.game.choose(${n})`);
    } else await g('__lublin.game.advance()');
    await page.waitForTimeout(60);
  }
  const end = await g('__lublin.game.dialogue()');
  console.log(`  ${end.history.join(' > ')}`);
  if (end.state !== 'idle') fail(`ambient ${p.id} did not end`);
  if (k === 0 && !end.history.some((h) => h.startsWith('ambient.rumour.'))) fail('no rumour');
  k++;
}

await browser.close();
for (const p of problems) console.error(p);
console.log(fails.length ? `FAIL (${fails.join(', ')})` : 'OK');
process.exit(fails.length || failed() ? 1 : 0);
