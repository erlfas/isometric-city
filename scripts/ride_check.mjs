// Riding (stable plan M6, src/game/riding.ts): the council's palfrey Siwek, outside the walls only.
//   1. the stablemaster lends him (story/stablemaster.ink): a groom saddles him at the yard post;
//      the ride=1 hash puts him there at once
//   2. mount (walk to his near side, get up), get down, remount
//   3. 20 random rideable points (30-160 m off) reached at walk / trot / canter; every step the
//      horse stands on a rideable cell (clearance >= the threshold), never inside the walls, never
//      in a gate's mouth
//   4. gait up / down (Shift / Ctrl, the HUD) and the camera's zoom (1 / 1.15 / 1.25) and the
//      simulation's full-steering margin while he rides
//   5. a target inside the walls: ridden to the gate's hitching post (its tie place), the gate toast;
//      M there (no teleport): tied at the post; riding into the gate by hand: held short of it;
//      the gate tower ghosts while he is mounted; a building's door: stopped 2-3.5 m out, clear of
//      the way in, and Jan walks in
//   6. a narrow target (between houses or trees): refused with the toast
//   7. ground-tied (grazing), remount; state() / restore() round trip mounted and dismounted
//   8. left at compline, Jan away: a groom leads him home; the stablemaster has words and lends
//      him again; left 6 h out by the ironworks: fetched along a horse route, never inside the walls or
//      in a gate's mouth; handed back in the dialogue and asked for again at once (saddled where met)
//   the wagon on its road with the horse standing or ridden in its way: it waits, he steps aside
//   a walk to a hotspot, then M: the pick-up is called off
//   9. real clicks (desktop): click the horse to mount, Shift, a click rides there (his own
//      hoofbeats counted), M; the phone (390x844, touch):
//      tap the horse, the HUD's buttons (44 px), tap Jan to get down, double-tap one gait faster
// After each part: no clock hold, no camera override, no conversation, Jan not left carried.
// Expected toasts and labels are read from story/lines.en.json.
//
// usage: node scripts/ride_check.mjs [--url http://localhost:5173/] [--n 20] [--seed 3] [--shots <dir>]
// Needs the dev server (npm run dev). Exit code 1 on any failure.
import fs from 'node:fs';
import path from 'node:path';
import { openPage } from './lib/open-page.mjs';

const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf(name);
  return i < 0 ? dflt : args[i + 1];
};
const url = opt('--url', 'http://localhost:5173/');
const n = Number(opt('--n', '20'));
const seed = Number(opt('--seed', '3'));
const shots = opt('--shots', null);
if (shots) fs.mkdirSync(shots, { recursive: true });

const lines = JSON.parse(fs.readFileSync(new URL('../story/lines.en.json', import.meta.url), 'utf8'));
const T = Object.fromEntries(lines.map((l) => [l.id, l.text]));
const fails = [];
const fail = (what) => { fails.push(what); console.log(`  FAIL ${what}`); };
const log = (k, v) => console.log(`${k}: ${JSON.stringify(v)}`);

// ------------------------------------------------------------------ stepped (desktop)
{
  const { browser, page, problems, failed } = await openPage(url, 'hour=10', { width: 1280, height: 800 });
  const shot = async (name) => { if (shots) await page.screenshot({ path: path.join(shots, name) }); };
  const frames = (k) => page.evaluate((k) => new Promise((res) => { const f = () => (--k <= 0 ? res() : requestAnimationFrame(f)); requestAnimationFrame(f); }), k);
  await page.evaluate(() => {
    const L = window.__lublin, g = L.game, r = g.ride;
    window.__rc = {
      /** Step until done(), sampling the horse every step while ridden. */
      run(secs, done = () => false) {
        const s = window.__rc.sample;
        return r.step(secs, () => {
          const st = r.state();
          if (st.status === 'mounted') {
            s.steps++;
            const q = r.rideable(st.x, st.z);
            if (!q.ok) s.off.push([st.x, st.z, q.clearance]);
            if (q.town) s.town++;
            if (q.gate >= 0) s.gate++;
            s.minClear = Math.min(s.minClear, q.clearance);
          }
          return done(st);
        });
      },
      sample: { steps: 0, off: [], town: 0, gate: 0, minClear: 99 },
      clean() {
        const d = g.dialogue();
        const j = g.jan(), st = r.state();
        return { clockHeld: L.sim.clockHeld, cameraOverride: !!L.renderer.cameraOverride, dialogue: d.state,
          janCarriedButNotRiding: j.phase === 'CARRIED' && !['mounting', 'mounted', 'dismounting'].includes(st.status),
          noClip: j.noClip };
      },
      arrived: (st) => st.route === 0 && st.v < 0.15,
    };
  });
  const clean = async (part) => {
    const c = await page.evaluate(() => window.__rc.clean());
    if (c.clockHeld || c.cameraOverride || c.dialogue !== 'idle' || c.janCarriedButNotRiding || c.noClip) fail(`${part}: left over ${JSON.stringify(c)}`);
  };

  // 0. the threshold, measured
  const m = await page.evaluate(() => window.__lublin.game.ride.measure([0.6, 0.75, 0.9, 1.0, 1.25, 1.5]));
  console.log(`clearance map: ${m.buildMs} ms, threshold ${m.threshold} m`);
  for (const r of m.rows) console.log(`  ${JSON.stringify(r)}`);
  const posts = await page.evaluate(() => window.__lublin.game.ride.posts());
  log('hitching posts (rideable)', posts.map((p) => `${p.id}:${p.rideable}`));
  if (!posts.find((p) => p.id === 'prop_hitch_gate_krakow')?.rideable) fail('the Krakow gate post is not rideable');

  // 1. the stablemaster lends him
  const lend = await page.evaluate(() => {
    const L = window.__lublin, sim = L.sim, g = L.game, r = g.ride;
    const sm = sim.citizens.find((c) => c.trade === 'Stablemaster');
    for (const h of [10, 13, 14, 16, 8]) {
      sim.setTime(h);
      window.__rc.run(4);
      if (!g.availability(sm.id)) break;
    }
    const [x, z] = sim.posOf(sim.indexOf(sm.id));
    g.teleport(x + 1.3, z);
    const before = r.state().status;
    const talked = g.talk('stablemaster', true);
    const knot = g.dialogue().knot;
    const pick = (id) => { const c = g.dialogue().choices.find((q) => q.id === id); return c ? g.choose(c.n) : false; };
    let guard = 0;
    while (g.dialogue().state === 'open' && !g.dialogue().choices.length && guard++ < 10) g.advance(true);
    const offered = g.dialogue().choices.map((c) => c.id);
    const chose = pick('choice.stable.lend');
    guard = 0;
    while (g.dialogue().state === 'open' && guard++ < 20) g.advance(true);
    const hist = g.dialogue().history;
    const after = r.state().status, var1 = g.storyVar('horse_state');
    const t = window.__rc.run(400, (st) => st.status === 'ready');
    const st = r.state();
    return { before, talked, knot, offered, chose, hist, after, var1, secs: t, status: st.status, tack: st.tack, tiedTo: st.tiedTo,
      holder: st.holder, var2: g.storyVar('horse_state'), toast: g.toast(), crew: r.crew().saddled };
  });
  log('lend', lend);
  if (!lend.talked || lend.knot !== 'stablemaster' || !lend.chose || lend.after !== 'saddling' || lend.var1 !== 'saddling'
    || lend.secs < 0 || lend.status !== 'ready' || (lend.tack & 3) !== 3 || lend.tiedTo !== 'prop_stable_2' || lend.var2 !== 'out'
    || !lend.hist.includes('stable.master.lend.01') || lend.toast !== T['ride.ready.keys']) fail('lend');
  await clean('lend');
  await frames(10);

  // 2. mount, get down, remount
  const mount = await page.evaluate(() => {
    const L = window.__lublin, g = L.game, r = g.ride;
    const ok = r.mount();
    const s0 = r.state().status;
    const t = window.__rc.run(60, (st) => st.status === 'mounted');
    const j = g.jan();
    const hint = g.toast();
    const t2 = r.dismount() && window.__rc.run(10, (st) => st.status === 'left');
    const jd = g.jan(), sd = r.state();
    const side = Math.hypot(jd.x - sd.x, jd.z - sd.z);
    r.mount();
    const t3 = window.__rc.run(60, (st) => st.status === 'mounted');
    return { ok, s0, secs: t, phase: j.phase, pose: j.pose, hint, down: t2, downPhase: jd.phase, side: +side.toFixed(2), tiedAfterDown: sd.tiedTo,
      remount: t3, status: r.state().status };
  });
  log('mount', mount);
  if (!mount.ok || mount.secs < 0 || mount.phase !== 'CARRIED' || mount.pose !== 'ride' || mount.hint !== T['hint.ride.keys']
    || mount.down < 0 || mount.downPhase !== 'IDLE' || mount.side > 2.2 || mount.remount < 0) fail('mount');

  // 3. 20 random rideable points
  const rides = await page.evaluate(({ n, seed }) => {
    const g = window.__lublin.game, r = g.ride, out = [];
    for (let k = 0; k < n; k++) {
      const s = r.state();
      const p = r.randomPoint(seed * 1000 + k, s.x, s.z, 30, 160);
      if (!p) { out.push({ k, skipped: true }); continue; }
      r.setGait(k % 3);
      const ok = r.rideTo(p.x, p.z, false);
      const t = ok ? window.__rc.run(240, window.__rc.arrived) : -1;
      const e = r.state();
      const miss = Math.hypot(e.x - p.x, e.z - p.z);
      out.push({ k, gait: k % 3, to: [+p.x.toFixed(1), +p.z.toFixed(1)], ok, secs: +t.toFixed(1), miss: +miss.toFixed(2), arrived: ok && t >= 0 && miss < 2.5 });
    }
    return { out, sample: window.__rc.sample };
  }, { n, seed });
  for (const w of rides.out) console.log(`  ${JSON.stringify(w)}`);
  const arrived = rides.out.filter((w) => w.arrived).length, tried = rides.out.filter((w) => !w.skipped).length;
  log('rides', { arrived, tried, steps: rides.sample.steps, off: rides.sample.off.length, town: rides.sample.town, gate: rides.sample.gate,
    minClearance: rides.sample.minClear });
  if (arrived < n || tried < n) fail(`rides ${arrived}/${tried}`);
  if (rides.sample.off.length || rides.sample.town || rides.sample.gate) fail(`horse off the rideable map (${JSON.stringify(rides.sample.off.slice(0, 5))})`);
  await clean('rides');

  // 4. gaits and the camera
  const gaits = await page.evaluate(() => {
    const L = window.__lublin, g = L.game, r = g.ride;
    r.setGait(0);
    const keys = [g.ride.key('ShiftLeft', 'Shift'), r.state().gait, g.ride.key('ShiftLeft', 'Shift'), r.state().gait,
      g.ride.key('ShiftLeft', 'Shift'), r.state().gait, g.ride.key('ControlLeft', 'Control'), r.state().gait];
    const out = { keys };
    // open ground: a straight 70 m line with room, near the stable
    let line = null;
    for (let k = 0; k < 400 && !line; k++) {
      const p = r.randomPoint(77 + k, -230, 120, 20, 140);
      if (!p) continue;
      const a = (k % 16) / 16 * Math.PI * 2, dx = Math.cos(a), dz = Math.sin(a);
      let ok = true;
      for (let d = 0; d <= 70 && ok; d += 1) { const q = r.rideable(p.x + dx * d, p.z + dz * d); ok = q.ok && q.clearance > 2; }
      if (ok) line = { x: p.x, z: p.z, dx, dz };
    }
    out.line = line;
    for (const gait of [2, 1, 0]) {
      r.teleport(line.x, line.z);
      r.setGait(0);
      r.steer(line.dx, line.dz);
      window.__rc.run(1.5); // turned along the line
      r.teleport(line.x, line.z);
      r.setGait(gait);
      const s = r.state();
      window.__rc.run(4);
      const e = r.state();
      out[['walk', 'trot', 'canter'][gait]] = { v: e.v, zoom: e.rideZoom, margin: e.viewMargin, moved: +Math.hypot(e.x - s.x, e.z - s.z).toFixed(1) };
    }
    r.steer(0, 0);
    window.__rc.run(3);
    out.stopped = { v: r.state().v, zoom: r.state().rideZoom, margin: r.state().viewMargin };
    return out;
  });
  log('gaits', gaits);
  if (gaits.keys.join() !== 'true,1,true,2,true,2,true,1' || Math.abs(gaits.canter.zoom - 1.25) > 0.02 || Math.abs(gaits.trot.zoom - 1.15) > 0.02
    || Math.abs(gaits.walk.zoom - 1) > 0.02 || gaits.canter.margin < 60 || Math.abs(gaits.stopped.zoom - 1) > 0.01 || gaits.stopped.margin !== 30
    || !(gaits.canter.v > gaits.trot.v && gaits.trot.v > gaits.walk.v && gaits.walk.v > 2)) fail('gaits / camera');

  // 5. the gate: a target inside the walls, by hand into the gate, tied at its post
  const gate = await page.evaluate(() => {
    const L = window.__lublin, g = L.game, r = g.ride;
    r.teleport(-200, -70);
    r.setGait(1);
    const ok = r.rideTo(-120, -70, false); // inside, by the Krakow Gate: ridden to its post
    const t = window.__rc.run(120, window.__rc.arrived);
    const s = r.state(), toast = g.toast();
    const kg = g.gates.lines.find((c) => c.id === 'gate_krakow');
    const gx = (kg.ax + kg.bx) / 2, gz = (kg.az + kg.bz) / 2;
    const dist = Math.hypot(s.x - gx, s.z - gz);
    const post = r.posts().find((p) => p.id === 'prop_hitch_gate_krakow');
    const dPlace = Math.hypot(s.x - post.place.x, s.z - post.place.z);
    // M where he stopped, as the toast says: tied at the post (no teleport)
    window.__rc.run(0.3);
    const down = g.ride.key('KeyM', 'm');
    window.__rc.run(6, (st) => st.status === 'left' && false);
    const tied = r.state();
    const toast2 = g.toast();
    const ghost = window.__lublin.renderer.ghostGates;
    // up again and by hand straight at the gate for 4 s: held short of it
    r.mount();
    const up = window.__rc.run(30, (st) => st.status === 'mounted');
    const ghostUp = window.__lublin.renderer.ghostGates;
    const s2 = r.state();
    r.steer(gx - s2.x, gz - s2.z);
    let minD = 99;
    window.__rc.run(4, (st) => { minD = Math.min(minD, Math.hypot(st.x - gx, st.z - gz)); return false; });
    r.steer(0, 0);
    window.__rc.run(1);
    const held = r.state();
    return { ok, secs: t, at: [s.x, s.z], dist: +dist.toFixed(1), dPlace: +dPlace.toFixed(2), town: r.rideable(s.x, s.z).town, toast, minD: +minD.toFixed(2),
      heldTown: r.rideable(held.x, held.z).town, down, tiedTo: tied.tiedTo, act: tied.act, toast2, horse: tied.horseAt, up, ghost, ghostUp };
  });
  log('gate', gate);
  if (!gate.ok || gate.secs < 0 || gate.dist > 14 || gate.dPlace > 1 || gate.town || gate.toast !== T['ride.gate.post.keys'] || gate.minD < 5.0 || gate.heldTown
    || !gate.down || gate.tiedTo !== 'prop_hitch_gate_krakow' || gate.toast2 !== T['ride.tied.post'] || gate.up < 0 || gate.ghost || !gate.ghostUp) fail('gate');
  await clean('gate');

  // 5b. a building's door: he stops 2-3.5 m out and clear of the way in; Jan walks in
  const door = await page.evaluate(() => {
    const g = window.__lublin.game, r = g.ride;
    r.teleport(-250, 140);
    const q = r.rideToBuilding(-262, 148);
    const t = window.__rc.run(60, (st) => st.status === 'left');
    const s = r.state(), d = q.door;
    const out = Math.hypot(s.x - d.x, s.z - d.z);
    // distance from the way in (sill to a metre past the approach point)
    const ex = d.ax + d.nx, ez = d.az + d.nz, sx = ex - d.x, sz = ez - d.z, l2 = sx * sx + sz * sz;
    const k = Math.max(0, Math.min(1, ((s.x - d.x) * sx + (s.z - d.z) * sz) / l2));
    const way = Math.hypot(s.x - d.x - sx * k, s.z - d.z - sz * k);
    const inT = window.__rc.run(30, () => g.jan().phase === 'INSIDE');
    // out again and up
    g.walkTo(s.x + 3, s.z + 3);
    window.__rc.run(30, () => g.jan().phase === 'IDLE');
    r.mount();
    const up = window.__rc.run(40, (st) => st.status === 'mounted');
    return { ok: q.ok, b: q.b, t, out: +out.toFixed(2), way: +way.toFixed(2), inT, up };
  });
  log('door', door);
  if (!door.ok || door.t < 0 || door.out < 2 || door.out > 4.5 || door.way < 1.9 || door.inT < 0 || door.up < 0) fail('door');
  if (shots) {
    await page.evaluate(() => { const L = window.__lublin; L.renderer.recentre(); });
    await frames(30);
    await shot('ride_door.png');
  }
  await clean('door');

  // remount at the post, then 6. a narrow target, 7. ground-tie and save / restore
  const rest = await page.evaluate(() => {
    const L = window.__lublin, g = L.game, r = g.ride, sim = L.sim, nav = sim.nav;
    r.mount();
    const tm = window.__rc.run(60, (st) => st.status === 'mounted');
    r.teleport(-215, 60);
    // narrow: a walkable cell outside the walls with no rideable cell within 3 m (between houses)
    let narrow = null;
    let s = 99;
    const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
    for (let k = 0; k < 20000 && !narrow; k++) {
      const x = -340 + rnd() * 680, z = -270 + rnd() * 540;
      const q = r.rideable(x, z);
      // a lane between two houses: walkable, under a metre from the walls either side
      if (!nav.isFree(x, z) || q.town || q.gate >= 0 || q.ok || nav.clearance(x, z) < 0.5 || q.clearance > 0.8) continue;
      if (Math.hypot(x, z) > 300 || r.nearRideable(x, z, 3)) continue;
      if (!sim.buildings.all.some((b) => Math.hypot(b.x - x, b.z - z) < 8)) continue;
      narrow = { x, z };
    }
    const nOk = narrow ? r.rideTo(narrow.x, narrow.z) : null;
    const nToast = g.toast();
    // ground-tied in the open
    window.__rc.run(0.2);
    r.dismount();
    window.__rc.run(5, (st) => st.status === 'left' && false);
    const gt = r.state(), gToast = g.toast();
    const saveLeft = r.save();
    r.restore(saveLeft);
    const saveLeft2 = r.save();
    r.mount();
    const tm2 = window.__rc.run(60, (st) => st.status === 'mounted');
    const saveRide = r.save();
    r.restore({ lent: false, mounted: false, x: 0, z: 0, heading: 0 });
    const inStable = r.state().status, janAfter = g.jan().phase;
    // a bad save: lent, standing inside the walls (no rideable ground near): back in the stable
    r.restore({ lent: true, mounted: false, x: 0, z: 0, heading: 0 });
    const badSave = r.state().status;
    // how long he stood alone survives the save
    r.restore({ ...saveLeft, leftH: 2.5 });
    const aged = r.save();
    r.restore(saveRide);
    const saveRide2 = r.save(), j = g.jan();
    return { tm, narrow, nOk, nToast, groundTied: { tiedTo: gt.tiedTo, act: gt.act, toast: gToast }, saveLeft, saveLeft2, tm2, saveRide, saveRide2,
      inStable, janAfter, restoredPhase: j.phase, restoredPose: j.pose, status: r.state().status, badSave, agedLeftH: aged.leftH };
  });
  log('narrow / ground-tie / save', rest);
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  if (rest.tm < 0) fail('remount at the post');
  if (!rest.narrow || rest.nOk !== false || rest.nToast !== T['ride.narrow.keys']) fail('narrow');
  if (rest.groundTied.tiedTo || rest.groundTied.act !== 'graze' || rest.groundTied.toast !== T['ride.tied.ground']) fail('ground-tie');
  if (!same(rest.saveLeft, rest.saveLeft2) || rest.saveLeft.mounted || !rest.saveLeft.lent) fail('save round trip (dismounted)');
  if (!same(rest.saveRide, rest.saveRide2) || !rest.saveRide.mounted || rest.restoredPhase !== 'CARRIED' || rest.restoredPose !== 'ride'
    || rest.inStable !== 'stable' || rest.janAfter === 'CARRIED' || rest.status !== 'mounted') fail('save round trip (mounted)');
  if (rest.badSave !== 'stable' || Math.abs(rest.agedLeftH - 2.5) > 0.05) fail('restore: bad place / leftH');

  // 8. left at compline: fetched home; the stablemaster lends him again; left 6 h; handed back
  const fetch = await page.evaluate((fetchedText) => {
    window.__T_fetched = fetchedText;
    const L = window.__lublin, g = L.game, r = g.ride, sim = L.sim;
    r.teleport(-200, 150);
    r.dismount();
    window.__rc.run(4);
    const s0 = r.state();
    g.walkTo(s0.x + 25, s0.z + 12);
    window.__rc.run(30, () => g.jan().phase === 'IDLE');
    sim.setTime(21.05);
    let toast = null, led = false;
    const t = window.__rc.run(600, (st) => {
      if (!toast && g.toast() === window.__T_fetched) toast = g.toast();
      if (st.holder === 'lead') led = true;
      return st.status === 'stable';
    });
    const st = r.state();
    const h = L.horses?.horses?.find((x) => x.name === 'Siwek');
    const out = { secs: t, toast, led, fetched: st.fetched, var: g.storyVar('horse_state'), inStall: h?.inStall, crew: r.crew().fetched };
    // next morning: the stablemaster has words, and lends him again
    const sm = sim.citizens.find((c) => c.trade === 'Stablemaster');
    for (const hr of [10, 13, 14, 16, 8]) { sim.setTime(hr); window.__rc.run(4); if (!g.availability(sm.id)) break; }
    const [x, z] = sim.posOf(sim.indexOf(sm.id));
    g.teleport(x + 1.3, z);
    g.talk('stablemaster', true);
    let guard = 0;
    while (g.dialogue().state === 'open' && !g.dialogue().choices.length && guard++ < 10) g.advance(true);
    const c = g.dialogue().choices.find((q) => q.id === 'choice.stable.lend');
    if (c) g.choose(c.n);
    guard = 0;
    while (g.dialogue().state === 'open' && guard++ < 20) g.advance(true);
    out.again = { hist: g.dialogue().history, status: r.state().status };
    out.ready = window.__rc.run(400, (s) => s.status === 'ready');
    // left 6 h by day: fetched too
    r.mount();
    window.__rc.run(60, (s) => s.status === 'mounted');
    // ... out by the ironworks, far beyond the Krakow suburb: the groom leads him home round
    // the walls (a horse route), never inside them nor through a gate's mouth
    r.teleport(200, -125);
    r.dismount();
    window.__rc.run(4);
    g.teleport(-240, 110);
    r.age(6.2);
    window.__rc.run(1);
    out.sixHours = r.state().status;
    const path = { n: 0, town: 0, gate: 0 };
    out.sixHome = window.__rc.run(1500, (s) => {
      if (s.horseAt) { const q = r.rideable(s.horseAt.x, s.horseAt.z); path.n++; if (q.town) path.town++; if (q.gate >= 0) path.gate++; }
      return s.status === 'stable';
    });
    out.sixPath = path;
    out.sixWhy = { fetched: r.state().fetched, why: r.state().fetchedWhy, var: g.storyVar('horse_fetched') };
    // lent again and handed back in the dialogue (horse_state "out": the return choice)
    r.give(false);
    for (const hr of [10, 13, 14, 16, 8]) { sim.setTime(hr); window.__rc.run(4); if (!g.availability(sm.id)) break; }
    const [x2, z2] = sim.posOf(sim.indexOf(sm.id));
    g.teleport(x2 + 1.3, z2);
    g.talk('stablemaster', true);
    guard = 0;
    while (g.dialogue().state === 'open' && !g.dialogue().choices.length && guard++ < 10) g.advance(true);
    const offered = g.dialogue().choices.map((q) => q.id);
    const ret = g.dialogue().choices.find((q) => q.id === 'choice.stable.return');
    if (ret) g.choose(ret.n);
    guard = 0;
    while (g.dialogue().state === 'open' && guard++ < 20) g.advance(true);
    out.giveBack = { offered, status: r.state().status, var: g.storyVar('horse_state'), fetched: r.state().fetched };
    // ... and asked for again at once, while the groom is still bringing him in
    g.talk('stablemaster', true);
    guard = 0;
    while (g.dialogue().state === 'open' && !g.dialogue().choices.length && guard++ < 10) g.advance(true);
    const offered2 = g.dialogue().choices.map((q) => q.id);
    const lend2 = g.dialogue().choices.find((q) => q.id === 'choice.stable.lend');
    if (lend2) g.choose(lend2.n);
    guard = 0;
    while (g.dialogue().state === 'open' && guard++ < 20) g.advance(true);
    out.relend = { offered: offered2, hist: g.dialogue().history.filter((h) => h === 'stable.master.returning.01'), status: r.state().status,
      ready: window.__rc.run(400, (s) => s.status === 'ready') };
    return out;
  }, T['ride.fetched.dark']);
  log('fetch', fetch);
  if (fetch.secs < 0 || !fetch.led || !fetch.fetched || fetch.var !== 'fetched' || fetch.toast !== T['ride.fetched.dark'] || fetch.crew < 1) fail('fetched at compline');
  if (!fetch.again.hist.includes('stable.master.fetched.01') || fetch.again.status !== 'saddling' || fetch.ready < 0) fail('lent again after the fetch');
  if (fetch.sixHours !== 'fetching' || fetch.sixHome < 0 || fetch.sixWhy.why !== 'long' || fetch.sixWhy.var !== 'long') fail('fetched after 6 h');
  if (!fetch.sixPath.n || fetch.sixPath.town || fetch.sixPath.gate) fail(`fetched from the ironworks through the walls or a gate (${JSON.stringify(fetch.sixPath)})`);
  if (!fetch.giveBack.offered.includes('choice.stable.return') || fetch.giveBack.status !== 'fetching' || fetch.giveBack.fetched
    || fetch.giveBack.var !== 'returning') fail('handed back');
  if (!fetch.relend.offered.includes('choice.stable.lend') || !fetch.relend.hist.length || fetch.relend.status !== 'saddling' || fetch.relend.ready < 0) fail('lent again while returning');
  await clean('fetch');
  if (failed()) fail('page errors');
  for (const p of problems) if (!p.includes('(ignored)')) console.log(`  page: ${p}`);
  await browser.close();
}

// ------------------------------------------------------------------ the wagon on its road
// the horse standing (ground-tied) and ridden (stopped) in the wagon's way: the wagon waits,
// he steps aside, they never overlap
{
  const { browser, page, failed } = await openPage(url, 'hour=10&ride=mounted&wagon=run', { width: 1280, height: 800 });
  const res = await page.evaluate(() => {
    const L = window.__lublin, W = L.wagon, r = L.game.ride, g = L.game;
    const out = [];
    for (const how of ['standing', 'mounted']) {
      if (how === 'mounted' && r.state().status !== 'mounted') { r.mount(); r.step(30, (s) => s.status === 'mounted'); }
      r.step(how === 'standing' ? 20 : 4);
      const a = W.stats(); r.step(1); const b = W.stats();
      const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz) || 1;
      let put = null;
      for (const ahead of [18, 22, 26, 14]) { const x = b.x + dx / d * ahead, z = b.z + dz / d * ahead; if (r.rideable(x, z).ok && r.teleport(x, z)) { put = { x, z }; break; } }
      if (!put) { out.push({ how, put }); continue; }
      if (how === 'standing') { r.dismount(); r.step(3, (s) => s.status === 'left'); g.teleport(put.x + 20, put.z + 20); }
      let minD = 99;
      const b0 = W.stats().blockedS;
      r.step(40, (s) => { const p = W.stats(); minD = Math.min(minD, Math.hypot(p.x - s.x, p.z - s.z)); return false; });
      const e = r.state();
      out.push({ how, put, minD: +minD.toFixed(2), waited: +(W.stats().blockedS - b0).toFixed(1), moved: +Math.hypot(e.x - put.x, e.z - put.z).toFixed(1), off: e.offMap });
    }
    return out;
  });
  log('wagon', res);
  if (res.some((w) => !w.put || w.minD < 2 || w.moved < 1 || w.off)) fail('the wagon and the horse');
  if (failed()) fail('page errors (wagon)');
  await browser.close();
}

// ------------------------------------------------------------------ real clicks (desktop)
{
  const { browser, page, problems, failed } = await openPage(url, 'ride=1,12&hour=10', { width: 1280, height: 800 });
  const shot = async (name) => { if (shots) await page.screenshot({ path: path.join(shots, name) }); };
  await page.waitForTimeout(800);
  const st = () => page.evaluate(() => window.__lublin.game.ride.state());
  const hp = await page.evaluate(() => window.__lublin.game.ride.horseScreen());
  await page.mouse.click(hp.x, hp.y);
  await page.waitForTimeout(400);
  const s1 = (await st()).status;
  let s = s1;
  for (let k = 0; k < 40 && s !== 'mounted'; k++) {
    if (k === 2 || (s === 'mounting' && shots)) { await shot('ride_mounting.png'); }
    await page.waitForTimeout(250);
    s = (await st()).status;
  }
  const hud0 = await page.evaluate(() => window.__lublin.game.ride.hud());
  await page.keyboard.press('Shift');
  await page.waitForTimeout(150);
  const hud1 = await page.evaluate(() => window.__lublin.game.ride.hud());
  // a click on open ground rides there
  const target = await page.evaluate(() => {
    const r = window.__lublin.game.ride, s = r.state();
    for (let k = 0; k < 50; k++) { const p = r.randomPoint(5 + k, s.x, s.z, 5, 8); if (!p) continue; const q = window.__lublin.game.screenOf(p.x, p.z); if (q.x > 300 && q.x < innerWidth - 100 && q.y > 100 && q.y < innerHeight - 200) return p; } return null;
  });
  const hoofs0 = (await st()).hoofs;
  const tp = await page.evaluate(({ x, z }) => window.__lublin.game.screenOf(x, z), target);
  await page.mouse.click(tp.x, tp.y);
  await page.waitForTimeout(300);
  const riding = await st();
  await page.waitForTimeout(1200);
  await shot('ride_trot.png');
  for (let k = 0; k < 40 && (await st()).route; k++) await page.waitForTimeout(250);
  const hoofs = (await st()).hoofs - hoofs0;
  await page.keyboard.press('KeyM');
  for (let k = 0; k < 20 && (await st()).status !== 'left'; k++) await page.waitForTimeout(200);
  const down = await st();
  const hud2 = await page.evaluate(() => window.__lublin.game.ride.hud());
  // a pick-up on the way (walking to a hotspot), then M: the walk is called off, no reach, nothing in hand
  const pick = await page.evaluate(() => {
    const g = window.__lublin.game, r = g.ride;
    const h = g.items().hotspots.find((q) => q.active && !q.taken);
    const started = h ? g.pickUp(h.id) : false;
    const before = g.items().action;
    const m = r.key('KeyM', 'm');
    const after = g.items();
    const t = r.step(40, (st) => st.status === 'mounted');
    return { hotspot: h?.id, started, before: before?.phase ?? null, m, action: after.action, held: after.held, gesture: g.items().janGesture, t };
  });
  const out = { s1, mounted: s, hud0: { shown: hud0.shown, gait: hud0.gait }, hud1: { gait: hud1.gait }, route: riding.route > 0, hoofs, down: down.status, hud2: hud2.shown, pick };
  log('desktop clicks', out);
  if (!pick.started || !pick.before || !pick.m || pick.action || pick.held || pick.t < 0) fail('a pick-up called off by M');
  if (!['approach', 'mounting'].includes(s1) || s !== 'mounted' || !hud0.shown || hud0.gait !== T['ride.gait.walk'] || hud1.gait !== T['ride.gait.trot']
    || !out.route || hoofs < 8 || down.status !== 'left' || hud2.shown) fail('desktop clicks');
  if (failed()) fail('page errors (desktop clicks)');
  for (const p of problems) if (!p.includes('(ignored)')) console.log(`  page: ${p}`);
  await browser.close();
}

// ------------------------------------------------------------------ the phone
{
  const { browser, page, problems, failed } = await openPage(url, 'ride=1,22&hour=10', { width: 390, height: 844, touch: true });
  const shot = async (name) => { if (shots) await page.screenshot({ path: path.join(shots, name) }); };
  await page.waitForTimeout(800);
  const st = () => page.evaluate(() => window.__lublin.game.ride.state());
  const hp = await page.evaluate(() => window.__lublin.game.ride.horseScreen());
  await page.touchscreen.tap(hp.x, hp.y);
  let s = (await st()).status;
  for (let k = 0; k < 40 && s !== 'mounted'; k++) { await page.waitForTimeout(250); s = (await st()).status; }
  await page.waitForTimeout(300);
  const hint = await page.evaluate(() => window.__lublin.game.toast());
  const hud = await page.evaluate(() => window.__lublin.game.ride.hud());
  await shot('ride_phone.png');
  await page.touchscreen.tap(hud.faster.x, hud.faster.y);
  await page.waitForTimeout(200);
  const g1 = (await st()).gait;
  await page.touchscreen.tap(hud.slower.x, hud.slower.y);
  await page.waitForTimeout(200);
  const g0 = (await st()).gait;
  // a double-tap on open ground: rides there one gait faster
  const target = await page.evaluate(() => { const r = window.__lublin.game.ride, s = r.state(); for (let k = 0; k < 50; k++) { const p = r.randomPoint(9 + k, s.x, s.z, 4, 7); if (!p) continue; const q = window.__lublin.game.screenOf(p.x, p.z); if (q.x > 40 && q.x < innerWidth - 40 && q.y > 120 && q.y < innerHeight - 260) return p; } return null; });
  const tp = await page.evaluate(({ x, z }) => window.__lublin.game.screenOf(x, z), target);
  await page.touchscreen.tap(tp.x, tp.y);
  await page.waitForTimeout(60);
  await page.touchscreen.tap(tp.x, tp.y);
  await page.waitForTimeout(400);
  const dbl = await st();
  for (let k = 0; k < 40 && (await st()).route; k++) await page.waitForTimeout(250);
  await page.waitForTimeout(500);
  // tap Jan: he gets down
  const jp = await page.evaluate(() => { const j = window.__lublin.game.jan(); const p = window.__lublin.renderer.worldToScreen(j.x, 1.9, j.z); return { x: p.x, y: p.y }; });
  await page.touchscreen.tap(jp.x, jp.y);
  for (let k = 0; k < 20 && (await st()).status !== 'left'; k++) await page.waitForTimeout(200);
  const down = await st();
  const out = { mounted: s, hint, hudShown: hud.shown, sizes: ['down', 'slower', 'faster'].map((k) => [Math.round(hud[k].w), Math.round(hud[k].h)]), g1, g0,
    double: { route: dbl.route, gait: dbl.gait }, down: down.status };
  log('phone', out);
  if (s !== 'mounted' || hint !== T['hint.ride.touch'] || !hud.shown || out.sizes.some(([w, h]) => w < 44 || h < 44) || g1 !== 1 || g0 !== 0
    || !(dbl.gait === 1) || down.status !== 'left') fail('phone');
  if (failed()) fail('page errors (phone)');
  for (const p of problems) if (!p.includes('(ignored)')) console.log(`  page: ${p}`);
  await browser.close();
}

console.log(fails.length ? `FAIL (${fails.join(', ')})` : 'OK');
process.exit(fails.length ? 1 : 0);
