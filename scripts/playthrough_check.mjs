// Scripted play-throughs of the case (RPG M6; docs/rpg_plan.md section 4), in headless Edge
// against the dev server. Jan is driven through __lublin.game as a player would: put down near
// a person or a thing (teleport: the long walks are skipped), then the same calls a click makes
// (talk, choose, "Show him something...", pick up, look, use, combine), and the clock run on
// to the council (sim.skipTo). Each fails if a step is refused or never ends, or the wrong
// clue / item / ending comes of it.
//   justice  the shortest full-proof route: the letter (C12), the wójt (C1, the leaves:
//            asked_leaves), the spectacles and the lantern at the bridge (C4), the register's
//            index read with the spectacles (C2), the body (C3), Brother Wincenty shown the
//            letter (the packet I11, C13), Bartosz shown the spectacles and promised silence
//            (the purse I7, C6), the note dried by the priest's candle (C5), Barbara shown the
//            note (her lead proof I10, C7), Dorota (C10, the florin I12), then the council on
//            day 3: Kesselhut, struck, the forged entries: ending "justice". The game is saved
//            before the council and played from the title's Continue, so the slot after the
//            ending must still be the game from before the accusation; the end card's button
//            goes back to the title and Continue is offered again.
//   word     Kesselhut accused with only the body's evidence (C4): "the councillor's word".
//   wrong    Bartosz accused (C4 found): "the wrong man".
//   refused  an incomplete accusation: "he fell" is refused, and accusing Kesselhut with
//            nothing to lay out is refused: no ending, the session goes on, then "Not yet".
// After each: no conversation, clock hold, camera override or town duck left over.
//
// usage: node scripts/playthrough_check.mjs [--url http://localhost:5173/] [--shots <dir>] [--only justice,word,wrong,refused]
// Needs the dev server (npm run dev). Exit code 1 on any failure.
import fs from 'node:fs';
import path from 'node:path';
import { openPage } from './lib/open-page.mjs';

const args = process.argv.slice(2);
const arg = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
const url = arg('--url') ?? 'http://localhost:5173/';
const shots = arg('--shots');
const only = arg('--only')?.split(',');
if (shots) fs.mkdirSync(shots, { recursive: true });

const fails = [];
const fail = (what) => { fails.push(what); console.log(`  FAIL ${what}`); };
const ok = (cond, what) => { if (!cond) fail(what); return cond; };

let page;
const g = (expr) => page.evaluate((e) => (0, eval)(e), expr);
const until = async (expr, ms) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (await g(expr).catch(() => false)) return Date.now() - t0; // (a page still loading)
    await page.waitForTimeout(100);
  }
  return -1;
};
const shot = async (name, wait = 400) => { if (shots) { await page.waitForTimeout(wait); await page.screenshot({ path: path.join(shots, `${name}.png`) }); } };
const I = () => g('__lublin.game.items()');
const D = () => g('__lublin.game.dialogue()');
const clues = async () => (await I()).clues;
const satchel = async () => (await I()).satchel;

/** Where a story speaker stands now (the cast). */
async function castAt(sp) {
  const c = (await g('__lublin.game.story.cast()')).find((q) => q.speaker === sp);
  if (!c) throw new Error(`no ${sp} in the cast`);
  return c;
}

/** Put Jan down a little way from (x, z) on walkable ground. */
async function near(x, z, r = 2.5) {
  for (const [dx, dz] of [[r, 0], [0, r], [-r, 0], [0, -r], [r, r], [-r, -r], [r * 2, 0], [0, r * 2]]) {
    if (await g(`__lublin.game.teleport(${x + dx}, ${z + dz})`)) { await page.waitForTimeout(300); return true; }
  }
  throw new Error(`cannot put Jan down near ${x.toFixed(1)}, ${z.toFixed(1)}`);
}

/** Walk up to a story speaker and talk; the conversation open. */
async function talk(sp) {
  const c = await castAt(sp);
  if (c.hidden) throw new Error(`${sp} is out of reach (indoors, ${c.state})`);
  await near(c.x, c.z);
  if (!(await g(`__lublin.game.talk(${JSON.stringify(sp)})`))) throw new Error(`talk to ${sp} refused: ${await g('__lublin.game.toast()')}`);
  if (await until('__lublin.game.dialogue().state === "open"', 25000) < 0) throw new Error(`talk to ${sp}: never opened`);
}

/** Play the open conversation: `plan` is a list of choice ids to pick in turn when offered
 *  (`show:<item>` = the standing "Show him something..." with that item); anything else
 *  offered meanwhile is passed by advancing, and when the plan is done, the bye. */
async function play(plan, { end = true, record, lineShots = {} } = {}) {
  const todo = [...plan];
  const said = [];
  for (let steps = 0; ; steps++) {
    const d = await D();
    if (d.state !== 'open') break;
    if (steps >= 400) throw new Error(`the conversation never ended (at ${d.line ?? '?'})`);
    if (d.line && said[said.length - 1] !== d.line) { said.push(d.line); if (lineShots[d.line]) await shot(lineShots[d.line], 900); }
    if (d.showing) {
      const want = todo[0]?.startsWith('show:') ? todo.shift().slice(5) : null;
      await g(`__lublin.game.showItem(${JSON.stringify(want)})`);
      await page.waitForTimeout(60);
      continue;
    }
    if (d.choices.length) {
      const ids = d.choices.map((c) => c.id);
      let id = null;
      if (todo.length) {
        const next = todo[0];
        if (next.startsWith('show:')) id = ids.find((i) => i.startsWith('choice.show.'));
        else if (ids.includes(next)) id = next;
        if (!id) throw new Error(`choice ${next} not offered (offered: ${ids.join(', ')})`);
        if (!next.startsWith('show:')) todo.shift();
      } else if (!end) break;
      else id = ids.find((i) => i === 'choice.cast.bye' || i === 'choice.council.nothing') ?? null;
      if (!id) throw new Error(`no way out of the choices: ${ids.join(', ')}`);
      if (record) await record(id);
      await g(`__lublin.game.choose(${ids.indexOf(id) + 1})`);
    } else await g('__lublin.game.advance()');
    await page.waitForTimeout(30);
  }
  if (todo.length) throw new Error(`plan not finished: ${todo.join(', ')}`);
  return said;
}

/** Pick up an item hotspot (walk there from near it, reach): in the satchel after. */
async function pickUp(h, item) {
  const s = await g(`__lublin.game.hotspotStand(${JSON.stringify(h)})`);
  if (!s) throw new Error(`no hotspot ${h}`);
  await near(s.x, s.z, 1.5);
  if (!(await g(`__lublin.game.pickUp(${JSON.stringify(h)})`))) throw new Error(`pick up ${h} refused: ${await g('__lublin.game.toast()')}`);
  if (await until(`__lublin.game.items().satchel.includes(${JSON.stringify(item)})`, 30000) < 0) throw new Error(`${h}: ${item} never in the satchel (${await g('__lublin.game.toast()')})`);
  await until('!__lublin.game.items().action', 8000);
}

/** Use an item on a fixed hotspot (walk, reach, Ink use_on): the remarks said. */
async function useOn(h, item) {
  const s = await g(`__lublin.game.hotspotStand(${JSON.stringify(h)})`);
  await near(s.x, s.z, 1.5);
  const before = (await I()).said.length;
  if (!(await g(`__lublin.game.useOn(${JSON.stringify(h)}, ${JSON.stringify(item)})`))) throw new Error(`use ${item} on ${h} refused`);
  if (await until(`__lublin.game.items().said.length > ${before}`, 30000) < 0) throw new Error(`use ${item} on ${h}: nothing said (${await g('__lublin.game.toast()')})`);
  await until('!__lublin.game.items().action', 8000);
}

/** Look at a hotspot from where Jan stands near it. */
async function look(h) {
  const s = await g(`__lublin.game.hotspotStand(${JSON.stringify(h)})`);
  await near(s.x, s.z, 1.0);
  if (!(await g(`__lublin.game.lookAt(${JSON.stringify(h)}, false)`))) throw new Error(`look at ${h} refused`);
  await page.waitForTimeout(200);
}

/** Wait for the remarks to finish (a clue noted after them). */
const quiet = () => until('!__lublin.game.items().remark && __lublin.game.dialogue().state === "idle"', 20000);

/** Nothing left over: conversation, clock hold, camera override, town duck. */
async function clean(what) {
  await page.waitForTimeout(600);
  // (the first sight of the council eases the camera in on it for a few seconds: E7, events.ts)
  await until('!__lublin.renderer.cameraOverride', 8000);
  const s = await g(`(() => { const L = __lublin, d = L.game.dialogue(), a = L.audio.debugState();
    return { state: d.state, cam: L.renderer.cameraOverride, held: L.sim.clockHeld, duck: a.dialogue || a.satchel }; })()`);
  ok(s.state === 'idle', `${what}: conversation left ${s.state}`);
  ok(!s.cam, `${what}: camera override left`);
  ok(!s.held, `${what}: clock left held`);
  ok(!s.duck, `${what}: town left ducked`);
}

/** Run the clock on to the council in session (day `minDay` or later, after 15:00). */
async function toCouncil(minDay = 3) {
  for (let k = 0; k < 5; k++) {
    const c = await g('__lublin.game.clock()');
    if (c.day >= minDay && c.hour >= 15.05 && c.hour < 16.3) break;
    await g('__lublin.sim.skipTo(15.25)');
    await page.waitForTimeout(800);
  }
  const c = await g('__lublin.game.clock()');
  ok(c.day >= minDay, `the council: day ${c.day}`);
  if (await until('__lublin.game.storyVar("council_now") === true', 20000) < 0) throw new Error('the council never sat');
}

const ACCUSE = (who, how, why) => ['choice.council.accuse', `choice.accuse.${who}`, `choice.accuse.how.${how}`, `choice.accuse.why.${why}`];

/** Accuse before the council and play the verdict to its end. */
async function accuse(who, how, why, name, more = []) {
  await talk('wojt');
  const d = await D();
  ok(d.knot === 'wojt', `the wójt's knot (${d.knot})`);
  const said = await play([...ACCUSE(who, how, why), ...more], { lineShots: { 'kesselhut.end.word.02': `${name}_final`, 'wojt.end.justice.05': `${name}_final`, 'kesselhut.end.wrong.02': `${name}_final`, 'wojt.accuse.ev.leaves.01': `${name}_leaves` }, record: async (id) => { if (id === 'choice.accuse.kesselhut' || id === 'choice.accuse.bartosz') await shot(`${name}_accuse`); } });
  return said;
}

/** After an ending: the card up, the clock held, and no key under it opens a book. */
async function endCardHolds(name, text) {
  if (await until('__lublin.game.ending().card', 5000) < 0) { fail(`${name}: no end card`); return; }
  const e = await g('__lublin.game.ending()');
  ok(e.held, `${name}: the clock held under the end card`);
  if (text) ok(e.text === text, `${name}: the epilogue ${e.text} (want ${text})`);
  await page.keyboard.press('j');
  await page.keyboard.press('i');
  await page.waitForTimeout(300);
  ok(!(await g('__lublin.game.journal.state()')).open, `${name}: J under the end card opened the journal`);
  ok(!(await I()).open, `${name}: I under the end card opened the satchel`);
}

async function scene(name, hash, run) {
  if (only && !only.includes(name)) return;
  console.log(name);
  const o = await openPage(url, hash, { settleMs: 800 });
  page = o.page;
  try {
    await run();
  } catch (e) {
    fail(`${name}: ${e.message}`);
  }
  for (const p of o.problems) console.log(`  ${p}`);
  if (o.failed()) fail(`${name}: page errors`);
  await o.browser.close();
}
// ---------------------------------------------------------------- timing (the cast's hours)
// Every speaker a clue needs can be talked to through the hours the case gives (W1-W5, V1):
// sampled every half hour of day 1 and day 3, each must be out of doors and available.
const HOURS = { wojt: [9, 17.5], agnieszka: [7.5, 16.5], wincenty: [7.5, 16.5], barbara: [7.5, 17.5], dorota: [7.5, 20.5], priest: [8.5, 18.5] };
await scene('timing', 'day=1&hour=7.2', async () => {
  const bad = {};
  for (const day of [1, 3]) {
    if (day === 3) { await g('__lublin.sim.skipTo(7.2)'); await g('__lublin.sim.skipTo(7.2)'); }
    for (let h = 7.5; h <= 20.5; h += 0.5) {
      await g(`__lublin.sim.skipTo(${h})`);
      await page.waitForTimeout(250);
      const c = await g('__lublin.game.clock()');
      const st = await g(`JSON.stringify(__lublin.game.story.cast().map((q) => [q.speaker, q.hidden, __lublin.game.availability(q.id)]))`);
      for (const [sp, hidden, why] of JSON.parse(st)) {
        const w = HOURS[sp];
        if (!w || h < w[0] || h > w[1]) continue;
        if (sp === 'priest' && day !== 1) continue; // (the vigil lasts until the burial on day 2)
        if (day === 3 && sp === 'wojt' && h >= 14 && h <= 16.5) continue; // the council: he presides (E7)
        if (hidden || why) (bad[sp] ??= []).push(`d${c.day} ${h}${hidden ? ' indoors' : ''}${why ? ` ${why}` : ''}`);
      }
    }
  }
  for (const [sp, v] of Object.entries(bad)) fail(`${sp} out of reach in their hours: ${v.slice(0, 6).join(', ')}${v.length > 6 ? ` (+${v.length - 6})` : ''}`);
  if (!Object.keys(bad).length) console.log('  all of the cast reachable in their hours');
});

// ---------------------------------------------------------------- refused (incomplete)
await scene('refused', 'day=3&hour=15.2', async () => {
  await toCouncil();
  await talk('wojt');
  // "he fell": the council will not hear it; the conversation ends
  let said = await play(['choice.council.accuse', 'choice.accuse.kesselhut', 'choice.accuse.how.fell']);
  ok(said.includes('wojt.accuse.refused.01'), '"he fell": refused');
  ok((await D()).state === 'idle', 'a refusal ends the conversation');
  // the same session: heard today, the accusation is not offered again
  await talk('wojt');
  said = await play([], { end: false });
  let d = await D();
  ok(d.choices.length && !d.choices.some((c) => c.id === 'choice.council.accuse'), `refused today: no second accusation in the same session (${d.choices.map((c) => c.id)})`);
  ok(said.includes('wojt.council.refused.01'), 'the wójt: you have had your hearing today');
  await play(['choice.council.nothing']);
  // the next day's session: Kesselhut, struck, forged, with nothing at all to lay out: refused
  await toCouncil(4);
  await talk('wojt');
  await play([], { end: false });
  d = await D();
  ok(d.choices.some((c) => c.id === 'choice.council.accuse'), 'the next day: the accusation offered again');
  said = await play(ACCUSE('kesselhut', 'struck', 'forged'));
  ok(said.includes('jan.accuse.ev.none.01') && said.includes('wojt.accuse.refused.01'), 'nothing to lay out: refused');
  await shot('refused');
  const e = await g('__lublin.game.ending()');
  ok(e.name === null && !e.card, `no ending after a refusal (${e.name})`);
  await clean('refused');
});

// ---------------------------------------------------------------- the councillor's word
await scene('word', 'day=3&hour=14.5', async () => {
  await pickUp('spectacles', 'I3');
  ok((await clues()).includes('C4'), 'the spectacles at the bridge: C4');
  await toCouncil();
  const said = await accuse('kesselhut', 'struck', 'forged', 'word');
  ok(said.includes('kesselhut.end.word.02'), 'Kesselhut thanks him for his discretion');
  ok(said.includes('jan.accuse.ev.bridge.01') && !said.includes('jan.accuse.ev.wound.01'), 'C4 alone: the bridge laid out, not the wound');
  const e = await g('__lublin.game.ending()');
  ok(e.name === 'word', `ending: the councillor's word (${e.name})`);
  await endCardHolds('word', 'end.word.text');
  await shot('end_word', 2200);
});

// ---------------------------------------------------------------- the wrong man
await scene('wrong', 'day=3&hour=14.5', async () => {
  await pickUp('spectacles', 'I3');
  await toCouncil();
  const said = await accuse('bartosz', 'pushed', 'theft', 'wrong');
  // (no purse found: the wójt does not call him a corpse-robber)
  ok(said.includes('wojt.end.wrong.bartosz.nopurse.01') && !said.includes('wojt.end.wrong.bartosz.01'), 'the miller to the pillory, without the purse');
  ok(said.includes('kesselhut.end.wrong.02'), 'Kesselhut offers his support');
  const e = await g('__lublin.game.ending()');
  ok(e.name === 'wrong', `ending: the wrong man (${e.name})`);
  await endCardHolds('wrong', 'end.wrong.text.bartosz');
  await shot('end_wrong', 2200);
});
// ---------------------------------------------------------------- routes (the other clue routes)
// routes: C13 by murder (C3 + C4 told to Wincenty); the promise to Bartosz broken at the wójt:
// silent after, talked to and with an item used on him; the hook on the grate (I16), the yard
// door, the tablet (C2), the chest (C8) and its thread (I9) used on the bales (C9); the groschen
// spent at Dorota's to the last (I13 gone, no more ale); Sędziwój shown her florin (C10, C11).
await scene('routes', 'day=1&hour=9', async () => {
  await look('body');
  await quiet();
  await pickUp('spectacles', 'I3');
  ok((await clues()).includes('C3') && (await clues()).includes('C4'), 'the body and the bridge (C3, C4)');
  await talk('wincenty');
  await play(['choice.wincenty.murder']);
  ok((await satchel()).includes('I11') && (await clues()).includes('C13'), 'told it was murder, Wincenty gives the packet (C13)');
  // the promise, then broken at the wójt's
  await talk('bartosz');
  await play(['choice.bartosz.purse', 'show:I3', 'choice.bartosz.promise']);
  ok((await I()).flags.includes('promised_bartosz') && (await satchel()).includes('I7'), 'promised silence: the purse');
  await talk('wojt');
  await play(['choice.wojt.bartosz']);
  ok((await I()).flags.includes('broke_promise'), 'told the wójt: the promise broken');
  await talk('bartosz');
  let said = await play([]);
  ok(said.includes('bartosz.broken.01') && !said.includes('bartosz.greet.again.01'), 'Bartosz silent when talked to');
  const c = await castAt('bartosz');
  await near(c.x, c.z);
  ok(await g('__lublin.game.useOn("bartosz", "I3")'), 'the spectacles used on Bartosz');
  if (await until('__lublin.game.dialogue().state === "open"', 25000) < 0) throw new Error('useOn Bartosz: no conversation');
  said = await play([]);
  ok(said.includes('bartosz.broken.01') && !said.some((l) => l.startsWith('bartosz.show.')), `Bartosz silent with an item used on him (${said.join(',')})`);
  // the lodgings by the fished key
  await pickUp('hook', 'I15');
  await useOn('wheel_grate', 'I15');
  ok((await satchel()).includes('I16') && (await I()).flags.includes('key_fished'), 'the key hooked out of the grate (I16)');
  await useOn('lodgings_door', 'I16');
  ok((await I()).flags.includes('lodgings_open'), 'the yard door opened');
  await pickUp('tablet', 'I6');
  await g('__lublin.game.examine("I6")');
  await quiet();
  ok((await clues()).includes('C2'), 'the wax tablet (C2)');
  await look('doc_chest');
  await quiet();
  ok((await clues()).includes('C8'), 'the document chest (C8)');
  await pickUp('thread', 'I9');
  await useOn('bales', 'I9');
  await quiet();
  ok((await clues()).includes('C9'), 'the thread on the bales (C9)');
  // the groschen: picked up at the gate, spent at Dorota's to the last
  await pickUp('groschen', 'I13');
  await talk('dorota');
  await play(['choice.dorota.news', 'choice.dorota.coin', ...Array(11).fill('choice.dorota.ale')], { end: false });
  const d = await D();
  ok(!d.choices.some((q) => q.id === 'choice.dorota.ale'), 'no ale after the last grosz');
  await play(['choice.cast.bye']);
  ok(!(await satchel()).includes('I13') && (await g('__lublin.game.storyVar("groschen")')) === 0, `the last grosz spent (${await g('__lublin.game.storyVar("groschen")')})`);
  // Sędziwój at the gate in the evening, shown the florin
  await g('__lublin.sim.skipTo(19.5)');
  await page.waitForTimeout(800);
  const s = await castAt('sedziwoj');
  await near(s.x, s.z);
  ok(await g('__lublin.game.useOn("sedziwoj", "I12")'), 'the florin used on Sędziwój');
  if (await until('__lublin.game.dialogue().state === "open"', 25000) < 0) throw new Error('useOn Sędziwój: no conversation');
  await play([]);
  ok((await clues()).includes('C10') && (await clues()).includes('C11'), 'Sędziwój confesses (C10, C11)');
  await clean('routes');
});

// routes_bin: the grain bin refused while Bartosz is at the mill, searched while he drinks at
// Dorota's (E5); the note's wax on the mark over Pod Kotłem's door (C7); then Bartosz accused
// with Kesselhut's seal laid out: refused.
await scene('routes_bin', 'day=1&hour=13', async () => {
  await talk('bartosz');
  await play(['choice.bartosz.purse']);
  await look('grain_bin');
  await quiet();
  const it = await I();
  ok(it.said.includes('jan.examine.bin.watched.01') && !it.satchel.includes('I7'), 'the bin not searched with the miller near');
  await g('__lublin.sim.skipTo(17.75)');
  if (await until('__lublin.game.story.events().running.some((r) => r.id === "E5")', 20000) < 0) fail('E5 never ran');
  // (he walks off to the tavern: searched once he is out of sight, 30 m)
  const bin = await g('__lublin.game.hotspotStand("grain_bin")');
  for (let k = 0; k < 20; k++) {
    const b = await castAt('bartosz');
    if (Math.hypot(b.x - bin.x, b.z - bin.z) > 40) break;
    await g('__lublin.sim.skipTo((__lublin.game.clock().hour + 0.25) % 24)');
    await page.waitForTimeout(400);
  }
  await look('grain_bin');
  await quiet();
  const b = await castAt('bartosz');
  ok((await satchel()).includes('I7') && (await clues()).includes('C6'), `the purse in the grain bin while he is away (I7, C6; he is at ${b.x}, ${b.z}, ${(await I()).said.slice(-2)})`);
  await g('__lublin.game.examine("I7")');
  await quiet();
  await useOn('kettle_mark', 'I8');
  await quiet();
  ok((await clues()).includes('C7'), 'the note\'s wax on the mark over the door (C7)');
  await toCouncil();
  const said = await accuse('bartosz', 'pushed', 'theft', 'mixed');
  ok(said.includes('wojt.accuse.mixed.seal.01') && said.includes('wojt.accuse.refused.01'), 'Kesselhut\'s seal laid against the miller: refused');
  ok((await g('__lublin.game.ending()')).name === null, 'no ending');
  await clean('routes_bin');
});

// ---------------------------------------------------------------- justice
await scene('justice', 'day=1&hour=9', async () => {
  // the letter: "the one who keeps secrets" (C12)
  await g('__lublin.game.examine("I2")');
  await quiet();
  // the wójt before the town hall: Mikołaj's work (C1), the leaves (E3's flag), the council
  await talk('wojt');
  await shot('justice_wojt');
  await play(['choice.wojt.work', 'choice.wojt.leaves', 'choice.wojt.council']);
  ok((await clues()).includes('C1'), 'the wójt: pages missing (C1)');
  ok(await g('__lublin.game.items().flags.includes("asked_leaves")'), 'asked about the leaves (asked_leaves)');
  // the bridge: the spectacles and the lantern (C4)
  await pickUp('spectacles', 'I3');
  await pickUp('lantern', 'I4');
  await shot('justice_bridge');
  // the register: keys, chest, the index read with the spectacles (C2)
  await pickUp('keys', 'I5');
  await useOn('register_chest', 'I5');
  await useOn('register', 'I3');
  ok((await clues()).includes('C2'), 'the index read with his spectacles (C2)');
  // the body before the Fara (C3)
  await look('body');
  await quiet();
  ok((await clues()).includes('C3'), 'the body: struck from behind (C3)');
  // Brother Wincenty: his last confession, then the letter shown: the packet (C13)
  await talk('wincenty');
  await shot('justice_wincenty');
  await play(['choice.wincenty.confession', 'choice.wincenty.packet', 'show:I2']);
  ok((await satchel()).includes('I11') && (await clues()).includes('C13'), 'Wincenty gives the packet (I11, C13)');
  // Bartosz at the mill: the purse question, then the spectacles: he breaks down; a promise
  await talk('bartosz');
  await play(['choice.bartosz.purse', 'show:I3', 'choice.bartosz.promise']);
  ok((await satchel()).includes('I7') && (await clues()).includes('C6'), 'Bartosz hands over the purse (I7, C6)');
  // the purse opened: the wet note; the priest's candle dries it (C5)
  await g('__lublin.game.examine("I7")');
  await quiet();
  ok((await satchel()).includes('I8'), 'the note from the purse (I8)');
  await talk('priest');
  await play(['choice.priest.candle']);
  ok((await satchel()).includes('I14'), 'a candle from the priest (I14)');
  await g('__lublin.game.combine("I8", "I14")');
  await quiet();
  await g('__lublin.game.examine("I8")');
  await quiet();
  ok((await clues()).includes('C5'), 'the dried note: a meeting on the river (C5)');
  // Barbara: the note's seal is Kesselhut's; her lead proof (I10, C7)
  await talk('barbara');
  await shot('justice_barbara');
  await play(['show:I8']);
  ok((await satchel()).includes('I10') && (await clues()).includes('C7'), 'Barbara knows the mark (I10, C7)');
  // Dorota: the watchman's gold (C10) and the florin (I12)
  await talk('dorota');
  await play(['choice.dorota.news', 'choice.dorota.coin']);
  ok((await satchel()).includes('I12') && (await clues()).includes('C10'), 'Dorota: the florin (C10, I12)');
  const j = await g('__lublin.game.journal.state()');
  console.log(`  clues ${(await clues()).join(',')}; verdict ${j.verdict ?? ''}`);
  // saved here, and played on from the title's Continue (an ending keeps the slot as it was)
  ok(!!(await g('__lublin.game.save.write()')), 'saved before the council');
  await page.goto(`${url}#title`);
  await page.reload();
  if (await until('__lublin.ready && !!__lublin.game.title()', 60000) < 0) throw new Error('the title never came');
  await page.waitForTimeout(800);
  const t = await g('__lublin.game.title()');
  ok(t && !t.continue.disabled, 'Continue offered');
  await page.mouse.click(t.continue.x, t.continue.y);
  if (await until('!__lublin.game.title().open', 10000) < 0) throw new Error('Continue did nothing');
  await page.waitForTimeout(1500);
  await toCouncil();
  const before = await g('__lublin.game.clock()');
  // (promised silence to Bartosz: the wójt asks where the note came from; Jan keeps his word)
  const said = await accuse('kesselhut', 'struck', 'forged', 'justice', ['choice.accuse.note.keep']);
  ok(said.includes('wojt.accuse.ev.leaves.01'), 'the leaves read aloud');
  ok(said.includes('wojt.accuse.note.keep.01'), 'the note\'s source asked, the promise kept');
  ok(said.includes('jan.accuse.ev.wound.01') && said.includes('jan.accuse.ev.bridge.01'), 'the wound and the bridge laid out');
  ok(said.includes('wojt.end.justice.05'), 'Jan confirmed as scribe');
  ok(!(await I()).flags.includes('broke_promise'), 'the promise kept');
  const e = await g('__lublin.game.ending()');
  ok(e.name === 'justice', `ending: justice (${e.name})`);
  ok(e.kept && e.keptClock !== null && e.keptClock >= before.clock - 0.01, `the game from when the council's conversation opened kept (${e.keptClock} vs ${before.clock})`);
  await endCardHolds('justice', 'end.justice.text');
  await shot('end_justice', 2200);
  // the slot rewritten by the ending with that save (not the last autosave before it)
  const slot = await g('__lublin.game.save.read()');
  ok(slot.status === 'ok' && Math.abs(slot.data.clock - e.keptClock) < 1e-6, `the slot holds the game from before the accusation (${slot.status}, ${slot.data?.clock} vs ${e.keptClock})`);
  ok(!(await g('__lublin.game.save.auto()')).enabled, 'no saving after the ending');
  // the end card's button: the title, Continue there again
  const b = (await g('__lublin.game.ending()')).button;
  await page.mouse.click(b.x, b.y);
  await page.waitForTimeout(1500);
  if (await until('typeof __lublin !== "undefined" && __lublin.ready && !!__lublin.game.title()', 60000) < 0) throw new Error('no title after the end card');
  const t2 = await g('__lublin.game.title()');
  ok(t2.open && !t2.continue.disabled, 'back on the title, Continue offered (before the accusation)');
  // Continue: the council in session again, no ending, the accusation offered
  await page.mouse.click(t2.continue.x, t2.continue.y);
  if (await until('!__lublin.game.title().open', 10000) < 0) throw new Error('Continue after the ending did nothing');
  await page.waitForTimeout(1500);
  ok(await until('__lublin.game.storyVar("council_now") === true', 20000) >= 0, 'Continue: the council in session');
  const e2 = await g('__lublin.game.ending()');
  ok(e2.name === null && !e2.card, `Continue: no ending (${e2.name})`);
  await talk('wojt');
  await play([], { end: false });
  ok((await D()).choices.some((c) => c.id === 'choice.council.accuse'), 'Continue: the accusation offered again');
  await play(['choice.council.nothing']);
});

console.log(fails.length ? `playthrough_check: FAIL (${fails.length})` : 'playthrough_check: OK');
process.exit(fails.length ? 1 : 0);