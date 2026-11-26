// Conversations (RPG M2, src/game/conversation.ts) end to end, through __lublin.game:
//   1. the opening (E1): the game starts at 10:00 by the halted wagon, the gate's day warden
//      walks up and questions Jan. The first line waits for the player (click pacing: it does
//      not go on by itself), a second advance straight after a new line is ignored (the
//      double-click guard). Esc on the first line: everything is put back (camera, sound, clock,
//      Jan's loops, the warden let go) and the warden calls after Jan; talking to him again
//      takes the questioning up from the start, played to the end taking every aside (who
//      asks, refusing the letter, "Show him something..." with the satchel: Mikołaj's letter
//      too early, the wrong thing for the seal, then the letter, the drowned scribe); the clock
//      stands meanwhile, portraits are drawn, the Ink variables and flags are set, the controls
//      hint follows;
//   2. the postilion, talked to while the wagon stands at the gate (he sits his horse);
//   3. three ambient citizens of three different trade groups: Jan walks up (they wait), the
//      generic reply goes on by itself (auto pacing), the town's talk (a rumour), leave-taking,
//      and Esc while the choices are up;
//   4. interruptions: a tap elsewhere while Jan walks up calls it off; the partner moved away
//      ends it; Esc mid-line; the postilion on the road cannot be talked to (a toast says why).
//   After every end: no camera override, no ghosting pair, town sound back to full, the
//   partner let go, Jan's talking loops and gestures gone, the clock running.
//
// usage: node scripts/dialogue_check.mjs [--url http://localhost:5173/]
// Needs the dev server (npm run dev). Takes about two minutes. Exit code 1 on any failure.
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
    await page.waitForTimeout(150);
  }
  return -1;
};
const D = () => g('__lublin.game.dialogue()');
// audio: a context, so the duck can be measured (headless may keep it suspended)
await g('__lublin.audio.init(), 0');

/** After a conversation has ended: everything is back as it was. */
async function clean(what, partnerId) {
  await page.waitForTimeout(700); // the town bus eases back (time constant 0.1 s)
  const s = await g(`(() => {
    const L = __lublin, sim = L.sim, d = L.game.dialogue(), jan = sim.citizens.find((c) => c.controlled);
    const i = ${JSON.stringify(partnerId ?? '')} ? sim.indexOf(${JSON.stringify(partnerId ?? '')}) : -1;
    return { state: d.state, cam: d.cameraOverride, pair: d.talkPair, held: sim.clockHeld,
      gain: L.audio.debugState().townGain, dialogue: L.audio.debugState().dialogue,
      summoned: i >= 0 ? sim.isSummoned(i) : false, carried: i >= 0 ? sim.isCarried(i) : false,
      janAnim: jan.activityAnim ?? null, janGesture: jan.gesture ?? null, janFace: jan.faceYaw ?? null,
      inDialogue: document.body.classList.contains('in-dialogue'),
      satchel: L.game.items().open || L.audio.debugState().satchel === true };
  })()`);
  const bad = [];
  if (s.satchel) bad.push('satchel left open');
  if (s.state !== 'idle') bad.push(`state ${s.state}`);
  if (s.cam) bad.push('camera override left');
  if (s.pair) bad.push('ghosting pair left');
  if (s.held) bad.push('clock held');
  if (s.dialogue || (s.gain !== null && Math.abs(s.gain - 1) > 0.05)) bad.push(`town gain ${s.gain}`);
  if (s.summoned && !s.carried) bad.push('partner still held');
  if (s.janAnim === 'talk' || s.janAnim === 'listen' || s.janGesture || s.janFace !== null) bad.push(`Jan anim ${s.janAnim} gesture ${JSON.stringify(s.janGesture)} face ${s.janFace}`);
  if (s.inDialogue) bad.push('body.in-dialogue left');
  console.log(`  ${what}: ${bad.length ? bad.join(', ') : 'clean'} (town gain ${s.gain})`);
  if (bad.length) fail(`${what}: ${bad.join(', ')}`);
}

/** Play the open conversation, choosing by `prefer` (ids in order); returns the picks (and
 *  `show:<item>` for each item shown from the satchel). "Show him something..." is taken once
 *  before the letter is asked for (Mikołaj's letter: the warden wants the questions answered
 *  first) and at the letter: first the wrong item (turned away), then the letter (I1). */
async function play(prefer) {
  const picked = [];
  let shows = 0, wrong = false;
  for (let steps = 0; steps < 200; steps++) {
    const d = await D();
    if (d.state !== 'open') break;
    if (!d.clockHeld) fail('clock not held while talking');
    if (d.showing) {
      const it = await g('__lublin.game.items()');
      if (it.mode !== 'show' || !it.open) fail(`satchel not open to show (mode ${it.mode})`);
      const atLetter = d.history.includes('watch.day.e1.scribe.02') || d.history.includes('watch.day.e1.clerk.02');
      const item = atLetter && wrong ? 'I1' : 'I2';
      if (atLetter) wrong = true;
      picked.push(`show:${item}`);
      await g(`__lublin.game.showItem(${JSON.stringify(item)})`);
    } else if (d.choices.length) {
      const ids = d.choices.map((c) => c.id);
      let id = prefer.find((p) => ids.includes(p) && (!p.startsWith('choice.show.') || shows === 0));
      if (!id) id = ids.find((x) => !x.startsWith('choice.show.')) ?? ids[0];
      if (id.startsWith('choice.show.')) shows++;
      picked.push(id);
      await g(`__lublin.game.choose(${ids.indexOf(id) + 1})`);
    } else await g('__lublin.game.advance()');
    await page.waitForTimeout(60);
  }
  return picked;
}

// ---------------------------------------------------------------- 1. the opening
const op0 = await g('__lublin.game.opening()');
const start = await g('({ hour: __lublin.sim.simTimeHours, wagon: __lublin.wagon.stats(), jan: __lublin.game.jan() })');
console.log(`opening: ${JSON.stringify(op0)}  clock ${start.hour.toFixed(2)}  wagon te ${start.wagon.te} (arrive ${start.wagon.tArrive}, leave ${start.wagon.tLeave})`);
if (!op0.warden) fail('no warden cast');
if (Math.abs(start.hour - 10) > 0.1) fail(`clock at start ${start.hour}`);
const wagonAt = Math.hypot(start.jan.x - start.wagon.x, start.jan.z - start.wagon.z);
if (start.wagon.te < start.wagon.tArrive || start.wagon.te > start.wagon.tLeave || wagonAt > 5) fail(`not by the halted wagon (te ${start.wagon.te}, ${wagonAt.toFixed(1)} m from it)`);
const tOpen = await until('__lublin.game.dialogue().state === "open"', 40000);
const d0 = await D();
console.log(`  warden came and the questioning opened after ${tOpen} ms: knot ${d0.knot}, line ${d0.line}, pace ${d0.pace}`);
if (tOpen < 0 || d0.knot !== 'watch_day' || d0.partner !== op0.warden) fail('E1 did not open');
// click pacing: the first line stays
await page.waitForTimeout(3500);
const d1 = await D();
if (d1.line !== d0.line || d1.pace !== 'click' || d1.lineLeft !== -1) fail(`story line went on by itself (${d0.line} -> ${d1.line}, pace ${d1.pace}, left ${d1.lineLeft})`);
else console.log(`  click pacing: ${d1.line} still shown after 3.5 s`);
const audioIn = await g('__lublin.audio.debugState()');
console.log(`  town gain while talking ${audioIn.townGain} (dialogue ${audioIn.dialogue})`);
if (audioIn.townGain !== null && Math.abs(audioIn.townGain - 0.5) > 0.06) fail(`town not ducked (${audioIn.townGain})`);
// Esc on the very first line
await page.keyboard.press('Escape');
await clean('Esc on the first line', op0.warden);
const callout = await g('__lublin.game.toast()');
const opR = await g('__lublin.game.opening()');
console.log(`  after Esc: opening ${opR.phase}, toast ${JSON.stringify(callout)}, e1_done ${await g('__lublin.game.storyVar("e1_done")')}`);
if (opR.phase !== 'resume') fail(`opening not resumable (${opR.phase})`);
if (!callout) fail('the warden did not call out');
// talk to him again: the questioning from the start
await g('__lublin.game.talk("watch_day")');
if (await until('__lublin.game.dialogue().state === "open"', 30000) < 0) fail('could not talk to the warden again');
const dR = await D();
if (dR.history[0] !== 'watch.day.e1.hail.01') fail(`resumed at ${dR.history[0]}`);
// the double-click guard: an advance straight after a new line is ignored, one later is not
await page.waitForTimeout(350);
await g('__lublin.game.advance(false)'); // hail.01 -> hail.02 and the first choices
const dc = await D();
const askN = dc.choices.findIndex((c) => c.id === 'choice.e1.name.ask') + 1;
const pre = [];
if (!askN) fail('no choice.e1.name.ask');
else {
  await g(`__lublin.game.choose(${askN})`); // a new line now
  pre.push('choice.e1.name.ask');
  const a1 = (await D()).line;
  await g('__lublin.game.advance(false)');
  const a2 = (await D()).line;
  await page.waitForTimeout(350);
  await g('__lublin.game.advance(false)');
  const a3 = (await D()).line;
  if (a1 !== a2 || a3 === a2) fail(`double-click guard (${a1} -> ${a2} -> ${a3})`);
  else console.log(`  double-click guard: advance at once ignored (${a1} stays), 350 ms later it goes on (${a3})`);
}
await until('__lublin.game.dialogue().ease >= 1 && __lublin.game.dialogue().portraits >= 2', 5000);
const hourOpen = await g('__lublin.sim.simTimeHours');
const PREFER = ['choice.e1.name.ask', 'choice.show.him', 'choice.e1.name.scribe', 'choice.e1.letter.refuse',
  'choice.e1.ask.scribe', 'choice.e1.thanks'];
const picked = [...pre, ...await play(PREFER)];
const e1 = await g('({ d: __lublin.game.dialogue(), hour: __lublin.sim.simTimeHours, done: __lublin.game.storyVar("e1_done"), letter: __lublin.game.storyVar("letter_shown") })');
console.log(`  picked: ${picked.join(' > ')}`);
console.log(`  ${e1.d.history.length} lines; e1_done ${e1.done}, letter_shown ${e1.letter}, flags ${e1.d.flags.join(',')}; portraits ${e1.d.portraits}`);
console.log(`  clock ${hourOpen.toFixed(3)} at the first line -> ${e1.hour.toFixed(3)} at the end`);
if (!e1.done || !e1.letter || !e1.d.flags.includes('e1_done')) fail('E1 variables/flags not set');
for (const p of ['choice.e1.name.ask', 'choice.show.him', 'choice.e1.letter.refuse', 'show:I2', 'show:I1', 'choice.e1.ask.scribe', 'choice.e1.thanks']) {
  if (!picked.includes(p)) fail(`choice ${p} never offered`);
}
// the satchel's show (M3): the early answer (before the letter), the wrong item turned away
for (const id of ['watch.day.show.early.01', 'watch.day.e1.letter.wrong.01', 'jan.e1.letter.show.01']) {
  if (!e1.d.history.includes(id)) fail(`line ${id} never said`);
}
const itAfter = await g('__lublin.game.items()');
if (itAfter.open || itAfter.mode) fail('satchel left open after E1');
if (!e1.d.history.includes('jan.e1.ask.scribe.02')) fail('Jan\'s thought never came');
if (Math.abs(e1.hour - hourOpen) > 0.01) fail('the clock ran during the conversation');
await clean('E1 to the end', op0.warden);
const toast = await g('__lublin.game.toast()');
const after = await g('__lublin.game.opening()');
console.log(`  toast after: ${JSON.stringify(toast)}; opening ${after.phase}`);
if (!toast) fail('no controls hint after E1');
if (after.phase !== 'done') fail(`opening phase ${after.phase}`);

// ---------------------------------------------------------------- 2. the postilion, the wagon standing
const post = await g('(() => { const w = __lublin.wagon.stats(), c = __lublin.sim.citizens[w.postilion]; return { id: c?.id, carried: w.postilionPhase, v: w.v, te: w.te, tLeave: w.tLeave }; })()');
if (post.id && post.carried === 'CARRIED' && post.v === 0 && post.te < post.tLeave - 2) {
  const av = await g(`__lublin.game.availability(${JSON.stringify(post.id)})`);
  const ok = await g(`__lublin.game.talk(${JSON.stringify(post.id)})`);
  const t = await until('__lublin.game.dialogue().state === "open"', 25000);
  const d = await D();
  console.log(`postilion (wagon standing): availability ${av}, talk ${ok}, opened after ${t} ms, knot ${d.knot}, line ${d.line}`);
  if (av !== null || !ok || t < 0) fail('could not talk to the postilion while the wagon stands');
  await g('__lublin.game.close()');
  await clean('postilion', post.id);
} else console.log(`postilion: skipped (phase ${post.carried}, v ${post.v}, te ${post.te})`);

// ---------------------------------------------------------------- 3. ambient citizens
const GROUP = `(t) => /halberdier|watch|guard/i.test(t) ? 'guard' : /groom|farrier|stablemaster|hay boy|saddler|postilion/i.test(t) ? 'stable'
  : /merchant|factor/i.test(t) ? 'merchant' : /friar|vicar|priest|brother|monk/i.test(t) ? 'clergy' : /baker|miller/i.test(t) ? 'baker'
  : /brewer|maltster/i.test(t) ? 'brewer' : /butcher/i.test(t) ? 'butcher'
  : /quarry|woodcutter|bog|collier|smelter|carter|laborer|labourer/i.test(t) ? 'labour' : 'craft'`;
const pick = (n, radius, exclude) => g(`(() => {
  const L = __lublin, sim = L.sim, j = L.game.jan(), group = ${GROUP}, seen = new Set(), out = [];
  const ex = new Set(${JSON.stringify(exclude)});
  const cands = sim.citizens.filter((c) => !c.hidden && !c.controlled && c.name !== 'Mszczuj' && c.state !== 'SLEEPING'
    && !ex.has(c.id) && sim.nav.isFree(c.currentX, c.currentZ) && L.game.availability(c.id) === null)
    .map((c) => ({ id: c.id, name: c.name, trade: c.trade, g: group(c.trade), d: Math.hypot(c.currentX - j.x, c.currentZ - j.z) }))
    .filter((c) => c.d < ${radius} && c.g !== 'stable').sort((a, b) => a.d - b.d);
  for (const c of cands) if (!seen.has(c.g) && out.length < ${n}) { seen.add(c.g); out.push(c); }
  return out;
})()`);
// one per trade group, nearest first; someone Jan cannot get to in time (a long way round:
// the walk-up gives up with a toast, as it should) is passed over for the next group
const people = await pick(8, 160, []);
console.log(`ambient candidates: ${people.map((p) => `${p.g} ${p.name} (${p.trade}, ${p.d.toFixed(0)} m)`).join('; ')}`);
let k = 0;
const groupsTalked = new Set();
for (const p of people) {
  if (k >= 3) break;
  const ok = await g(`__lublin.game.talk(${JSON.stringify(p.id)})`);
  // the walk-up's own limit: 20 s and 0.9 s a metre (conversation.ts)
  const t = await until('__lublin.game.dialogue().state !== "approach"', 25000 + p.d * 1500);
  const d = await D();
  const apart = await g(`(() => { const j = __lublin.game.jan(), c = __lublin.sim.citizens.find((x) => x.id === ${JSON.stringify(p.id)}); return Math.hypot(j.x - c.currentX, j.z - c.currentZ); })()`);
  const why = await g('__lublin.game.toast()');
  console.log(`  ${p.g.padEnd(8)} ${p.name}: ${d.state} after ${t} ms, ${apart.toFixed(1)} m apart, knot ${d.knot}, line ${d.line}, pace ${d.pace}${d.state === 'open' ? '' : `, toast ${JSON.stringify(why)}`}`);
  if (d.state !== 'open' && why) { await clean(`ambient ${p.g}: walk-up given up`, p.id); continue; }
  if (!ok || t < 0 || d.knot !== 'ambient' || !/^ambient\./.test(d.line ?? '')) { fail(`ambient ${p.id}`); await g('__lublin.game.close()'); k++; continue; }
  groupsTalked.add(p.g);
  if (apart > 3.2) fail(`ambient ${p.id}: ${apart.toFixed(1)} m apart`);
  if (d.pace !== 'auto') fail(`ambient pace ${d.pace}`);
  // the reply goes on by itself (auto pacing): the choices come without an advance
  const tAuto = await until('__lublin.game.dialogue().choices.length > 0 || __lublin.game.dialogue().state !== "open"', 16000);
  if (tAuto < 0) fail(`ambient ${p.id}: the reply did not go on by itself`);
  if (k === 2) {
    // Esc while the choices are up
    await page.keyboard.press('Escape');
    await clean(`ambient ${p.g}: Esc mid-choice`, p.id);
  } else {
    const want = k === 0 ? 'choice.ambient.news' : 'choice.ambient.bye';
    const x = await D();
    const n = x.choices.findIndex((c) => c.id === want) + 1;
    if (!n) fail(`ambient ${p.id}: no ${want}`);
    else await g(`__lublin.game.choose(${n})`);
    // the rest paces itself to the end
    if (await until('__lublin.game.dialogue().state === "idle"', 30000) < 0) { fail(`ambient ${p.id} did not end by itself`); await g('__lublin.game.close()'); }
    const end = await D();
    console.log(`    ${end.history.join(' > ')}`);
    if (k === 0 && !end.history.some((h) => h.startsWith('ambient.rumour.'))) fail('no rumour');
    await clean(`ambient ${p.g}`, p.id);
  }
  k++;
}
console.log(`  trade groups talked to: ${[...groupsTalked].join(', ')}`);
if (groupsTalked.size < 3) fail(`only ${groupsTalked.size} trade groups talked to`);

// ---------------------------------------------------------------- 4. interruptions
const [q, r] = await pick(2, 160, people.map((p) => p.id));
if (q) {
  // a tap elsewhere while Jan walks up calls it off
  await g(`__lublin.game.talk(${JSON.stringify(q.id)})`);
  const st = (await D()).state;
  const j = await g('__lublin.game.jan()');
  await g(`__lublin.game.walkTo(${j.x + 4}, ${j.z + 4})`);
  await page.waitForTimeout(400);
  const after1 = await D();
  console.log(`walk-up called off by a tap elsewhere: ${st} -> ${after1.state}`);
  if (st === 'approach' && after1.state !== 'idle') fail('approach not cancelled by a tap elsewhere');
  await clean('approach cancelled', q.id);
  // the partner taken away: it ends
  await g(`__lublin.game.talk(${JSON.stringify(q.id)}, true)`);
  if ((await D()).state === 'open') {
    // 13 m farther from Jan, straight away from him: opened at once, the two may stand far apart
    // and a fixed +9, +9 could bring the partner nearer (it did once Jan walked faster, M7)
    await g(`(() => { const s = __lublin.sim, i = s.indexOf(${JSON.stringify(q.id)}), j = __lublin.game.jan();
      const dx = s.px[i] - j.x, dz = s.pz[i] - j.z, l = Math.hypot(dx, dz) || 1;
      s.px[i] += dx / l * 13; s.pz[i] += dz / l * 13; })()`);
    const tEnd = await until('__lublin.game.dialogue().state === "idle"', 3000);
    console.log(`partner moved 13 m away: conversation ended after ${tEnd} ms`);
    if (tEnd < 0) { fail('conversation did not end when the partner moved away'); await g('__lublin.game.close()'); }
    await clean('partner moved away', q.id);
  } else fail('could not open with the interruption partner');
}
if (r) {
  // Esc mid-line
  await g(`__lublin.game.talk(${JSON.stringify(r.id)}, true)`);
  await page.waitForTimeout(300);
  const st = (await D()).state;
  await page.keyboard.press('Escape');
  if (st !== 'open') fail('could not open for Esc mid-line');
  await clean('Esc mid-line', r.id);
}
// the postilion on the road (the wagon set off): no talk, a toast says why
await g('__lublin.sim.setTime(11.0), 0');
await page.waitForTimeout(2500);
const w2 = await g('__lublin.wagon.stats()');
const busy = await g(`(() => { const w = __lublin.wagon.stats(), c = __lublin.sim.citizens[w.postilion];
  return c ? { id: c.id, av: __lublin.game.availability(c.id), ok: __lublin.game.talk(c.id), toast: __lublin.game.toast() } : null; })()`);
console.log(`wagon on the road (te ${w2.te}, v ${w2.v}): postilion ${JSON.stringify(busy)}`);
if (busy && Math.abs(w2.v) > 0.01) {
  if (busy.av !== 'talk.busy.team' || busy.ok || !busy.toast) fail('talk to the postilion on the road was not refused with a toast');
  await clean('carried citizen refused', busy.id);
} else console.log('  (wagon not moving: skipped)');

await browser.close();
for (const p of problems) console.error(p);
console.log(fails.length ? `FAIL (${fails.join(', ')})` : 'OK');
process.exit(fails.length || failed() ? 1 : 0);
