// The story's events (RPG M5, src/game/events.ts), in headless Edge against the dev server. Each
// event is started from a debug hash (`story=flags&day=N&hour=h`) a little before its time and the
// game is stepped (no frames: __lublin.game.story.step) through it:
//   E2 the funeral (day 2, terce): from 5:00, Jan's morning thought, the passing bell at prime,
//      everyone at the bier by 9:00; from 8:24: the priest, the cast and the mourners at the
//      bier (most of them); the bier is shown; a save at 9:20; at 9:45 the procession
//      (e2_procession; the bier still there), once most are at the grave the burial (by the
//      wall: the bier goes, the wall grave shows; the priest "after" only at the end); a
//      mourner talked to speaks of the funeral; the save applied: the service again, everyone
//      seated at the bier, the bier back; on to the end: all let go (no overrides), they leave;
//      the same with `burial_holy` (the churchyard grave); the priest talked to (his knot);
//   E3 Kesselhut's visit (asked_leaves): he waits at Jan's lodging by vespers; a save while he
//      waits, applied: seated at the door again; Jan comes near: he walks up and the
//      conversation opens (knot kesselhut, e3_now); telling him of the friars sets
//      kesselhut_knows_friars and e3_done; the visit ends, he is let go;
//   E4 (kesselhut_knows_friars, the next evening): Kesselhut and Brother Wincenty at the friary
//      gate by 18:00; Jan near sees it (e4_seen); a save mid-way, applied (seated); let go at its end;
//   E5 (bartosz_pressed): Bartosz leaves the mill at 17:00, is inside Dorota's tavern later, let
//      go at compline; it repeats the next evening;
//   E7 the council (day 3, nones): the wójt and the councillors before the town hall by 15:00;
//      council_now; the wójt opens the session in Ink; a save mid-way, applied; let go at 16:30;
//      again on day 4; councillors all men; a councillor talked to speaks of the council;
//   E3 during E7 (day 3, asked_leaves): Kesselhut leaves the council for Jan's lodging, the
//      council's end does not let him go, he is at the door by vespers;
//   W1 the wójt before the town hall by day (not hidden: he can be talked to).
// After each: the clock not held, no camera override, the town not ducked, no override left
// that no running event owns, no conversation left open; few walkers stuck. Any page error
// fails the run.
//
// usage: node scripts/story_events_check.mjs [--url http://localhost:5173/] [--shots <dir>] [--only E2,E3,...]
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

async function scene(hash, run) {
  const { browser, page, problems, failed } = await openPage(url, hash, { settleMs: 600 });
  const g = (expr) => page.evaluate((e) => (0, eval)(e), expr);
  const ev = () => g('__lublin.game.story.events()');
  /** Step (sim minutes) until the expression on the events state `s` is true; minutes taken or -1. */
  const step = async (mins, cond = 'false') => {
    const t = await g(`__lublin.game.story.step(${mins}, (s) => (${cond}))`);
    return t < 0 ? -1 : +(t).toFixed(1);
  };
  const shot = async (name, cam) => {
    if (!shots) return;
    if (cam) await g(`__lublin.snapTo(${cam})`);
    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(shots, name) });
  };
  try {
    await run({ g, ev, step, shot, page });
    await clean(g);
  } catch (e) {
    fail(`${hash}: ${e.message}`);
  }
  for (const p of problems) console.log(`  ${p}`);
  if (failed()) fail(`${hash}: page errors`);
  await browser.close();
}

/** Nothing of an event left behind: clock, camera, duck, overrides, conversation. */
async function clean(g) {
  const s = await g(`(() => { const L = __lublin, d = L.game.dialogue(), e = L.game.story.events();
    return { state: d.state, cam: d.cameraOverride, held: L.sim.clockHeld, dialogue: L.audio.debugState().dialogue,
      leaked: e.leaked, running: e.running.map((r) => r.key), stuck: L.nav().stuckNow ?? 0 }; })()`);
  ok(s.state === 'idle', `conversation left ${s.state}`);
  ok(!s.cam, 'camera override left');
  ok(!s.held, 'clock left held');
  ok(!s.dialogue, 'town left ducked');
  ok(s.leaked === 0, `overrides left that no event owns (${s.leaked})`);
  ok(s.stuck <= 6, `walkers stuck: ${s.stuck}`);
}

/** The running instance of an event (by id; else the first that is no vigil or the wójt's day). */
const run = (r, id) => (id ? r.running.find((q) => q.id === id) : r.running.find((q) => !q.id.startsWith('V') && !q.id.startsWith('W'))) ?? null;
const there = (r) => (r ? r.members.filter((m) => m.there).length : 0);

/** Play a story conversation through, picking a choice id when offered (else the first / bye). */
async function talkThrough(g, page, prefer) {
  for (let k = 0; k < 120; k++) {
    const d = await g('__lublin.game.dialogue()');
    if (d.state !== 'open') return;
    if (d.choices.length) {
      const ids = d.choices.map((c) => c.id);
      const id = prefer.find((p) => ids.includes(p)) ?? ids.find((i) => i === 'choice.cast.bye') ?? ids[0];
      await g(`__lublin.game.choose(${ids.indexOf(id) + 1})`);
    } else await g('__lublin.game.advance()');
    await page.waitForTimeout(40);
  }
}

// ---------------------------------------------------------------- E2
if (!only || only.includes('E2')) {
  console.log('E2 the funeral');
  // announced: the morning thought, the passing bell at prime; called early enough for all
  await scene('day=2&hour=5.05', async ({ g, ev, step }) => {
    await step(5, "s.log.some((l) => l.what === 'told')");
    let s = await ev();
    ok(s.log.some((l) => l.key === 'E2' && l.what === 'told'), 'day 2: Jan\'s morning thought (the funeral at terce)');
    ok(s.done.includes('E2.told'), 'the thought kept (once)');
    await step(400, 's.hour >= 7.1');
    s = await ev();
    ok(s.log.some((l) => l.key === 'E2' && l.what === 'prime'), 'the passing bell at prime');
    await step(400, 's.hour >= 9.0');
    s = await ev();
    const r = run(s, 'E2'), n = r?.members.length ?? 0, at = there(r);
    console.log(`  at the bier at ${s.hour.toFixed(2)}: ${at}/${n}`);
    if (r && at < n) for (const m of r.members.filter((q) => !q.there)) console.log(`    not there: ${m.name} ${m.phase} ${m.x},${m.z} leave ${m.leave}`);
    ok(r && at >= n - 1, `everyone at the bier by 9:00 (${at}/${n})`);
  });
  await scene('cam=133,36,22,0&day=2&hour=8.4', async ({ g, ev, step, shot, page }) => {
    let s = await ev();
    ok(s.day === 2, `day ${s.day}`);
    const r0 = run(s);
    ok(r0?.id === 'E2', 'E2 called by 8:24');
    ok(r0 && r0.members.length >= 15, `mourners ${r0?.members.length}`);
    const body = await g('__lublin.game.hotspotPlacements("body")');
    ok(body.length && !body[0].hidden, 'the bier shown before the funeral');
    const t = await step(90, "s.hour >= 9.02");
    s = await ev();
    ok(t >= 0 && run(s)?.phase === 'on', `E2 begun at 9:00 (${run(s)?.phase})`);
    ok(s.log.some((l) => l.key === 'E2' && l.what === 'begin'), 'E2 begin logged (the knell)');
    await step(15, 's.hour >= 9.25');
    s = await ev();
    const n = run(s).members.length, at = there(run(s));
    console.log(`  at the bier by ${s.hour.toFixed(2)}: ${at}/${n}`);
    if (at < n * 0.8) for (const m of run(s).members.filter((q) => !q.there)) console.log(`    not there: ${m.name} ${m.phase} ${m.x},${m.z} -> ${m.loc} leave ${m.leave}`);
    ok(at >= n * 0.8, `at the bier ${at}/${n}`);
    const lead = run(s).members.find((m) => m.role === 'lead');
    ok(lead && lead.there && lead.anim === 'talk', `the priest at the bier saying the office (${lead?.anim})`);
    ok(run(s).members.some((m) => m.there && m.anim === 'listen'), 'mourners listening');
    await shot('e2_service.png', '133,35,14');
    // the priest's own words mid-funeral (his knot)
    await g('__lublin.game.teleport(130.8, 33.2)');
    await g('__lublin.game.talk("priest", true)');
    let d = await g('__lublin.game.dialogue()');
    ok(d.state === 'open' && d.knot === 'priest', `the priest's knot (${d.knot})`);
    ok(d.line === 'priest.funeral.01', `the priest busy at the funeral (${d.line})`);
    await page.waitForTimeout(1200);
    await shot('e2_priest_talking.png');
    await talkThrough(g, page, []);
    await g('__lublin.game.close()');
    const save = await g('__lublin.game.save.gather()');
    ok(save.events && Array.isArray(save.events.done), 'events in the save');
    ok(save.cast && Object.values(save.cast).includes('kesselhut'), 'the cast in the save');
    await step(40, 's.hour >= 9.62');
    s = await ev();
    ok(run(s)?.phase === 'grave', `the procession at 9:36 (${run(s)?.phase})`);
    let flags = await g('__lublin.game.items().flags');
    ok(flags.includes('e2_procession') && !flags.includes('e2_buried'), 'the procession: not buried yet');
    ok(!(await g('__lublin.game.hotspotPlacements("body")'))[0].hidden, 'the bier still there as they set off');
    ok((await g('__lublin.game.hotspotPlacements("grave_wall")'))[0].hidden, 'no grave before they are there');
    const tb = await step(60, "s.log.some((l) => l.key === 'E2' && l.what === 'buried')");
    s = await ev();
    console.log(`  buried at ${s.hour.toFixed(2)}: ${there(run(s))}/${run(s)?.members.length} at the grave`);
    ok(tb >= 0 && there(run(s)) >= run(s).members.length * 0.6, `buried once most are at the grave (${there(run(s))})`);
    flags = await g('__lublin.game.items().flags');
    ok(flags.includes('buried_wall') && flags.includes('e2_buried'), 'buried by the wall (no C3 shown)');
    ok((await g('__lublin.game.hotspotPlacements("body")'))[0].hidden, 'the bier gone at the burial');
    ok(!(await g('__lublin.game.hotspotPlacements("grave_wall")'))[0].hidden, 'the wall grave shown');
    // a mourner at the grave speaks of the funeral (not of his trade); the priest is still busy
    const mourner = run(s).members.find((m) => m.role === 'crowd' && m.there);
    if (ok(mourner, 'a mourner at the grave')) {
      await g(`__lublin.game.teleport(${mourner.x + 1.2}, ${mourner.z})`);
      await g(`__lublin.game.talk(${JSON.stringify(mourner.id)}, true)`);
      d = await g('__lublin.game.dialogue()');
      ok(/^ambient\.funeral\./.test(d.line ?? ''), `a mourner speaks of the funeral (${d.line})`);
      await g('__lublin.game.close()');
    }
    await g('__lublin.game.talk("priest", true)');
    d = await g('__lublin.game.dialogue()');
    ok(d.line === 'priest.funeral.01', `the priest at the grave: still the funeral (${d.line})`);
    await talkThrough(g, page, []);
    await g('__lublin.game.close()');
    await step(4);
    await shot('e2_grave_wall.png', '171,-10,16');
    // the save from 9:20 applied: the service again, seated at the bier
    await g(`__lublin.game.save.apply(${JSON.stringify(save)})`);
    s = await ev();
    ok(run(s)?.id === 'E2' && run(s).phase !== 'grave', `after the load: the service (${run(s)?.phase})`);
    ok(there(run(s)) >= run(s).members.length * 0.9, `after the load: seated at the bier ${there(run(s))}/${run(s)?.members.length}`);
    ok(!(await g('__lublin.game.hotspotPlacements("body")'))[0].hidden, 'after the load: the bier back');
    ok(!(await g('__lublin.game.items().flags')).includes('e2_buried'), 'after the load: not buried');
    const ids = run(s).members.map((m) => m.id);
    await step(120, 's.hour >= 11.05');
    s = await ev();
    ok(s.done.includes('E2') && !run(s), `E2 done at 11:00 (${s.done})`);
    ok(s.leaked === 0, `all let go (${s.leaked} overrides left)`);
    await g('__lublin.game.talk("priest", true)');
    d = await g('__lublin.game.dialogue()');
    ok(d.line === 'priest.after.01', `after the funeral: "He is buried" (${d.line})`);
    await g('__lublin.game.close()');
    const pos0 = await g(`${JSON.stringify(ids)}.map((id) => __lublin.citizen(id)).map((c) => [c.currentX, c.currentZ])`);
    await step(20);
    const pos1 = await g(`${JSON.stringify(ids)}.map((id) => __lublin.citizen(id)).map((c) => [c.currentX, c.currentZ, c.state])`);
    const moved = pos1.filter((p, k) => Math.hypot(p[0] - pos0[k][0], p[1] - pos0[k][1]) > 2 || p[2] !== 'PRAYING').length;
    ok(moved >= ids.length * 0.7, `back to their day: ${moved}/${ids.length} moved on`);
  });
  await scene('cam=149.5,-2,18,0&story=burial_holy&day=2&hour=9.5', async ({ g, ev, step, shot }) => {
    await step(20, 's.hour >= 9.62');
    await step(60, "s.log.some((l) => l.key === 'E2' && l.what === 'buried')");
    const s = await ev();
    ok(run(s)?.phase === 'grave', 'holy: the burial');
    const flags = await g('__lublin.game.items().flags');
    ok(flags.includes('buried_holy') && !flags.includes('buried_wall'), 'holy: buried in the churchyard');
    ok(!(await g('__lublin.game.hotspotPlacements("grave_holy")'))[0].hidden, 'holy: the churchyard grave shown');
    await step(10);
    await shot('e2_grave_holy.png');
  });
  // the body in the Fara's porch on day 1, looked at: C3; the priest then buries him in holy ground
  await scene('cam=133.3,34,9,0&day=1&hour=12', async ({ g, ev, page, shot }) => {
    const s = await ev();
    ok(run(s, 'V1')?.members[0].there, 'day 1: the priest keeps vigil by the bier');
    await shot('body_at_fara.png');
    await g('__lublin.game.teleport(133.3, 35.4)');
    await g('__lublin.game.lookAt("body", false)');
    await page.waitForTimeout(300);
    const st = await g('__lublin.game.items()');
    ok(st.clues.includes('C3'), `the body looked at: C3 (${st.clues})`);
    await g('__lublin.game.talk("priest", true)');
    await talkThrough(g, page, ['choice.priest.wound']);
    ok((await g('__lublin.game.items().flags')).includes('burial_holy'), 'the priest told of the wound: burial_holy');
  });
}

// ---------------------------------------------------------------- E3 (+ E4 the next evening)
if (!only || only.includes('E3')) {
  console.log('E3 Kesselhut calls on Jan');
  await scene('cam=-229,-114,20,0&story=asked_leaves&day=1&hour=15.6', async ({ g, ev, step, shot, page }) => {
    await g('__lublin.game.teleport(-212, -110)');
    let s = await ev();
    ok(run(s)?.id === 'E3', 'E3 called (asked_leaves)');
    const t = await step(200, "s.running.some((q) => q.id === 'E3' && q.members[0].there) && s.hour >= 18.02");
    s = await ev();
    ok(t >= 0, `Kesselhut at the lodging by vespers (${s.hour.toFixed(2)}, at ${run(s)?.members[0].x},${run(s)?.members[0].z})`);
    ok(await g('__lublin.game.storyVar("e3_now")') === true, 'e3_now');
    const save = await g('__lublin.game.save.gather()');
    await g(`__lublin.game.save.apply(${JSON.stringify(save)})`);
    s = await ev();
    ok(run(s)?.id === 'E3' && run(s).members[0].there, 'after the load: waiting at the door again');
    // (Jan can tell him of the friars only once he knows of them: the letter read, C12)
    await g('__lublin.game.examine("I2")');
    for (let k = 0; k < 150 && await g('!!__lublin.game.items().remark || !!__lublin.game.items().action'); k++) await page.waitForTimeout(100);
    ok((await g('__lublin.game.items().clues')).includes('C12'), 'the letter read: C12');
    await g('__lublin.game.teleport(-224, -110)');
    const t2 = await step(4, "s.running.some((q) => q.id === 'E3' && q.approached)");
    let d = await g('__lublin.game.dialogue()');
    ok(t2 >= 0 && d.state === 'open' && d.knot === 'kesselhut', `he walks up and talks (${d.state}, ${d.knot})`);
    ok(d.line === 'kesselhut.e3.01', `the visit's first line (${d.line})`);
    await shot('e3_visit.png');
    await talkThrough(g, page, ['choice.e3.truth']);
    const flags = await g('__lublin.game.items().flags');
    ok(flags.includes('e3_done') && flags.includes('kesselhut_knows_friars'), 'told of the friars: e3_done, kesselhut_knows_friars');
    await step(2);
    s = await ev();
    ok(s.done.includes('E3') && !s.running.some((r) => r.id === 'E3'), 'E3 done');
    ok(!s.running.some((r) => r.id === 'E4'), 'E4 not the same evening');
    const k = await g('__lublin.game.story.cast().find((c) => c.speaker === "kesselhut")');
    ok(k.override === null, `Kesselhut let go (${k.override})`);
  });
}

if (!only || only.includes('E4')) {
  console.log('E4 Kesselhut at the friary');
  await scene('cam=70,-42,16,1&story=kesselhut_knows_friars&day=2&hour=16.1', async ({ g, ev, step, shot }) => {
    await g('__lublin.game.teleport(66, -38)');
    let s = await ev();
    ok(run(s)?.id === 'E4', 'E4 called (kesselhut_knows_friars, the next day)');
    const t = await step(150, "s.hour >= 18.05 && s.running.some((q) => q.id === 'E4' && q.members.every((m) => m.there))");
    s = await ev();
    ok(t >= 0, `both at the friary gate by vespers (${s.hour.toFixed(2)}: ${run(s)?.members.map((m) => `${m.name} ${m.there}`)})`);
    await step(3);
    ok((await g('__lublin.game.items().flags')).includes('e4_seen'), 'Jan near, outdoors, both on screen: e4_seen');
    const tp = (await g('__lublin.game.dialogue()')).talkPair ?? [];
    ok(tp.length >= 3, `what stands in front of them ghosted (${tp.length} watched)`);
    await shot('e4_friary.png');
    const save = await g('__lublin.game.save.gather()');
    await g(`__lublin.game.save.apply(${JSON.stringify(save)})`);
    s = await ev();
    ok(run(s)?.id === 'E4' && run(s).members.every((m) => m.there), 'after the load: both at the gate');
    await step(100, 's.hour >= 19.55');
    s = await ev();
    ok(s.done.includes('E4') && s.leaked === 0, `E4 done, let go (${s.done}, ${s.leaked})`);
  });
}

// ---------------------------------------------------------------- E5
if (!only || only.includes('E5')) {
  console.log('E5 Bartosz at the tavern');
  await scene('cam=128,-214,30,0&story=bartosz_pressed&day=2&hour=16.8', async ({ g, ev, step }) => {
    const mill = [128.5, -215.2];
    await step(30, 's.hour >= 17.3');
    let s = await ev();
    const m = run(s)?.members[0];
    ok(run(s)?.id === 'E5' && m?.name === 'Bartosz', 'E5 runs (bartosz_pressed)');
    const away = m && Math.hypot(m.x - mill[0], m.z - mill[1]);
    ok(m && m.sent && m.phase !== 'SPOT', `Bartosz left the mill at 17:00 (${m?.phase}, ${away?.toFixed(0)} m)`);
    const t = await step(260, "s.running.some((q) => q.id === 'E5' && q.members[0].there)");
    s = await ev();
    const c = await g('__lublin.game.story.cast().find((c) => c.speaker === "bartosz")');
    ok(t >= 0 && c.hidden && c.state === 'DRINKING', `inside Dorota's (${s.hour.toFixed(2)}, ${c.state}, hidden ${c.hidden})`);
    const save = await g('__lublin.game.save.gather()');
    await g(`__lublin.game.save.apply(${JSON.stringify(save)})`);
    s = await ev();
    ok(run(s)?.id === 'E5' && run(s).members[0].there, 'after the load: still at the tavern');
    await step(200, 's.hour >= 20.3');
    s = await ev();
    ok(s.done.includes('E5.d2') && s.leaked === 0, `E5 over at 20:15 (home before the gates shut), let go (${s.done})`);
  });
  await scene('day=3&story=bartosz_pressed&hour=17.2', async ({ ev }) => {
    const s = await ev();
    ok(run(s)?.key === 'E5.d3', `E5 again the next evening (${run(s)?.key})`);
  });
}

// ---------------------------------------------------------------- E7
if (!only || only.includes('E7')) {
  console.log('E7 the council');
  await scene('cam=-1.6,8,16,0&day=3&hour=14.1', async ({ g, ev, step, shot, page }) => {
    await g('__lublin.game.teleport(-1.6, 12)');
    let s = await ev();
    ok(run(s)?.id === 'E7', 'E7 called (day 3)');
    const t = await step(80, 's.hour >= 15.02');
    await step(10);
    s = await ev();
    ok(t >= 0 && run(s)?.phase === 'on', `the council sits at nones (${run(s)?.phase})`);
    const n = run(s).members.length, at = there(run(s));
    ok(at >= n - 1, `the council in its places ${at}/${n}`);
    ok(await g('__lublin.game.storyVar("council_now")') === true, 'council_now');
    const sexes = await g(`${JSON.stringify(run(s).members.map((m) => m.id))}.map((id) => __lublin.sim.citizens.find((c) => c.id === id).gender)`);
    ok(sexes.every((x) => x === 'male'), `the council all men (${sexes})`);
    const cl = run(s).members.find((m) => m.role === 'crowd' && m.there);
    if (ok(cl, 'a councillor in his place')) {
      await g(`__lublin.game.talk(${JSON.stringify(cl.id)}, true)`);
      const dc = await g('__lublin.game.dialogue()');
      ok(/^ambient\.council\./.test(dc.line ?? ''), `a councillor speaks of the council (${dc.line})`);
      await g('__lublin.game.close()');
    }
    await shot('e7_council.png');
    await g('__lublin.game.talk("wojt", true)');
    const d = await g('__lublin.game.dialogue()');
    ok(d.line === 'wojt.council.01', `the wójt opens the session (${d.line})`);
    await talkThrough(g, page, ['choice.council.nothing']);
    const save = await g('__lublin.game.save.gather()');
    await g(`__lublin.game.save.apply(${JSON.stringify(save)})`);
    s = await ev();
    ok(run(s)?.id === 'E7' && there(run(s)) >= n - 1, `after the load: the council seated (${there(run(s))}/${n})`);
    await step(90, 's.hour >= 16.55');
    s = await ev();
    ok(s.done.includes('E7.d3') && s.leaked === 0, `E7 over at 16:30, let go (${s.done})`);
    ok(await g('__lublin.game.storyVar("council_now")') === false, 'council_now off');
  });
  // E3 while the council sits: Kesselhut leaves it for Jan's lodging; its end keeps his visit
  await scene('cam=-229,-114,20,0&story=asked_leaves&day=3&hour=14.1', async ({ g, ev, step }) => {
    await g('__lublin.game.teleport(-212, -110)');
    const kOver = async () => (await g('__lublin.game.story.cast().find((c) => c.speaker === "kesselhut")')).override;
    await step(120, 's.hour >= 15.6');
    let s = await ev();
    ok(run(s, 'E7')?.members.some((m) => m.name.includes('Kesselhut')), 'Kesselhut sits in council');
    ok(run(s, 'E3'), 'E3 called the same afternoon');
    await step(150, 's.hour >= 16.6');
    s = await ev();
    ok(s.done.includes('E7.d3'), 'the council over');
    const e3 = run(s, 'E3');
    ok(e3 && e3.members[0].sent && (await kOver()) === e3.members[0].loc, `the council's end kept his visit (${await kOver()})`);
    const t = await step(200, "s.running.some((q) => q.id === 'E3' && q.members[0].there) && s.hour >= 18.02");
    ok(t >= 0, 'Kesselhut at the lodging by vespers after the council');
  });
  // W1: the wójt outdoors before the town hall by day, talkable
  await scene('day=1&hour=12', async ({ g, ev }) => {
    const s = await ev();
    const w = await g('__lublin.game.story.cast().find((c) => c.speaker === "wojt")');
    ok(run(s, 'W1')?.members[0]?.there && !w.hidden, `the wójt before the town hall at noon (hidden ${w.hidden}, ${w.override})`);
    const why = await g(`__lublin.game.availability(${JSON.stringify(w.id)})`);
    ok(why === null, `the wójt can be talked to (${why})`);
  });
  await scene('day=4&hour=15.2', async ({ ev }) => {
    const s = await ev();
    ok(run(s)?.key === 'E7.d4', `the council again on day 4 (${run(s)?.key})`);
  });
}

// ---------------------------------------------------------------- the cast
if (!only || only.includes('cast')) {
  console.log('the cast');
  await scene('cam=-15.5,-25.5,6.5,0&pause&hour=12&lineup=cast,12', async ({ g, shot }) => {
    const c = await g('__lublin.game.story.cast()');
    ok(c.length === 9, `9 cast (${c.map((x) => x.speaker)})`);
    const names = Object.fromEntries(c.map((x) => [x.speaker, x.name]));
    ok(names.kesselhut === 'Henryk Kesselhut' && names.wojt === 'Piotr z Bychawy' && names.sedziwoj === 'Sędziwój', 'renamed');
    const again = await g('__lublin.game.story.cast()');
    ok(JSON.stringify(again.map((x) => x.id)) === JSON.stringify(c.map((x) => x.id)), 'the same cast');
    await shot('cast_lineup.png');
  });
}

console.log(fails.length ? `story_events_check: FAIL (${fails.length})` : 'story_events_check: OK');
process.exit(fails.length ? 1 : 0);
