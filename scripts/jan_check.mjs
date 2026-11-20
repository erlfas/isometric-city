// Jan (the player, src/game/player.ts) walks where he is sent and never through walls:
// click-to-move to N random reachable points, into his lodging and to his bed, by hand (WASD),
// the gates at night (the watch opens the wicket for the scribe, one full crossing each way;
// declined, he stays inside), a click over a ghosted house walks to the ground there, and a
// double-click runs. noClip (walking with the grid off) must never be set for him.
//
// usage: node scripts/jan_check.mjs [--url http://localhost:5173/] [--n 20] [--seed 1]
// Needs the dev server (npm run dev). The simulation is stepped inside the page (no frames
// needed, except for the ghost and double-click checks), so it takes about a minute.
// Exit code 1 on any failure.
import { openPage } from './lib/open-page.mjs';

const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf(name);
  return i < 0 ? dflt : args[i + 1];
};
const url = opt('--url', 'http://localhost:5173/');
const n = Number(opt('--n', '20'));
const seed = Number(opt('--seed', '1'));

const { browser, page, problems, failed } = await openPage(url, 'hour=10');

// Shared helpers in the page: run(secs, done) steps the sim with the view on Jan and counts
// the steps noClip was set for him.
await page.evaluate(() => {
  const L = window.__lublin, sim = L.sim, g = L.game;
  window.__jc = {
    noClip: 0,
    run(secs, done) {
      for (let k = 0; k < secs * 20; k++) {
        // The camera follows him: walkers near him steer in full, the rest glide (as in play).
        if (k % 10 === 0) { const j = g.jan(); sim.setView(j.x - 30, j.z - 20, j.x + 30, j.z + 20); }
        g.gates.update(); // main.ts does this each frame
        sim.update(0.05);
        if (g.jan().noClip) this.noClip++;
        if (done()) return k * 0.05;
      }
      return -1;
    },
    idleAt() { const j = g.jan(); return j.phase === 'IDLE' && Math.hypot(j.x - j.destX, j.z - j.destZ) < 0.3; },
  };
});

const out = await page.evaluate(({ n, seed }) => {
  const L = window.__lublin, sim = L.sim, nav = sim.nav, g = L.game, J = window.__jc;
  let s = seed >>> 0;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  sim.isPaused = false;
  const run = (secs, done) => J.run(secs, done), idleAt = () => J.idleAt();
  const report = { walks: [], fails: [] };
  const fail = (what) => report.fails.push(what);

  // 1. Click-to-move: random free points 15-80 m from where he stands, reachable on the grid.
  for (let k = 0; k < n; k++) {
    const j = g.jan();
    let tx = 0, tz = 0, ok = false;
    for (let t = 0; t < 400 && !ok; t++) {
      const a = rnd() * Math.PI * 2, r = 15 + rnd() * 65;
      tx = j.x + Math.cos(a) * r; tz = j.z + Math.sin(a) * r;
      const c = nav.cellOf(tx, tz);
      if (c < 0 || nav.blocked[c] || nav.dist[c] < 3) continue;
      ok = !!nav.route(nav.nearestFree(j.x, j.z, 6), c);
    }
    if (!ok) { report.walks.push({ k, skipped: true }); continue; }
    g.walkTo(tx, tz);
    const t = run(240, idleAt);
    const e = g.jan();
    const miss = Math.hypot(e.x - tx, e.z - tz);
    const arrived = t >= 0 && miss < 2.5;
    if (!arrived) fail(`walk ${k}`);
    report.walks.push({ k, to: [+tx.toFixed(1), +tz.toFixed(1)], secs: +t.toFixed(1), miss: +miss.toFixed(2), arrived });
  }

  // 2. Into his lodging, to his own bed (lying), and out again.
  g.enter('p_001_player_workshop');
  const tIn = run(400, () => g.jan().phase === 'INSIDE' && g.jan().inside === 'p_001_player_workshop');
  report.lodging = { secs: +tIn.toFixed(1), inside: g.jan().inside };
  if (tIn < 0) fail('lodging');
  g.restInBed();
  const tBed = run(60, () => g.jan().pose === 'lie');
  const jb = g.jan();
  report.bed = { secs: +tBed.toFixed(1), pose: jb.pose, slot: jb.slot, state: jb.state };
  if (tBed < 0 || jb.slot !== 'sleep') fail('bed');
  const jIn = g.jan();
  g.walkTo(jIn.x + 12, jIn.z + 12);
  const tOut = run(120, idleAt);
  report.outAgain = { secs: +tOut.toFixed(1), phase: g.jan().phase, state: g.jan().state };
  if (tOut < 0 || g.jan().state === 'SLEEPING') fail('out again');

  // 3. By hand: two seconds of WASD-style steering moves him; letting go stops him.
  const a0 = g.jan();
  let moved = 0;
  for (const [dx, dz] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
    const p = g.jan();
    g.steer(dx, dz);
    run(1, () => false);
    moved += Math.hypot(g.jan().x - p.x, g.jan().z - p.z);
  }
  g.steer(0, 0);
  run(0.5, () => false);
  report.manual = { moved: +moved.toFixed(1), phase: g.jan().phase, from: [a0.x, a0.z] };
  if (moved < 3 || g.jan().phase !== 'IDLE') fail('manual');
  // Pushing into a house wall by hand for 5 s: he stays on walkable ground.
  const lodge = sim.buildings.byParcel.get('p_001_player_workshop');
  if (lodge) {
    const d = lodge.doors[0];
    g.walkTo(d.ax + d.nx * 3 + d.nz * 4, d.az + d.nz * 3 - d.nx * 4);
    run(200, idleAt);
    g.steer(-d.nx, -d.nz);
    let off = 0;
    for (let k = 0; k < 100; k++) { run(0.05, () => false); const j = g.jan(); if (!nav.isFree(j.x, j.z)) off++; }
    g.steer(0, 0);
    run(0.5, () => false);
    report.wallPush = { offGridSteps: off };
    if (off > 5) fail('wall push');
  }

  // 4. The gates. By day the wicket is not a thing (the gate is open).
  sim.setTime(15);
  report.wicketByDay = g.openWicket('gate_krakow');
  if (report.wicketByDay) fail('wicket by day');
  g.walkTo(-100, -40);   // into the town by day
  run(400, idleAt);
  sim.setTime(22);       // compline has rung
  const outside = [-195, -100], inside = [-140, -60];
  // + = outside the walls: the side of the closure line (along the wall) away from the Rynek.
  const cl = g.gates.lines.find((c) => c.id === 'gate_krakow');
  const raw = (x, z) => (cl.bx - cl.ax) * (z - cl.az) - (cl.bz - cl.az) * (x - cl.ax);
  const sOut = Math.sign(raw(-195, -100));
  const side = (x, z) => Math.sign(raw(x, z)) * sOut;
  // Unit normal of the line pointing out of town, and the gate's middle.
  const ll = Math.hypot(cl.bx - cl.ax, cl.bz - cl.az);
  let nx = -(cl.bz - cl.az) / ll, nz = (cl.bx - cl.ax) / ll;
  if (side((cl.ax + cl.bx) / 2 + nx, (cl.az + cl.bz) / 2 + nz) < 0) { nx = -nx; nz = -nz; }
  const mx = (cl.ax + cl.bx) / 2, mz = (cl.az + cl.bz) / 2;
  const gate = () => g.gateState().find((x) => x.id === 'gate_krakow');

  // 4a. The watch declines (what M2's dialogue may do): he stops short, inside the walls.
  const request = g.gates.request;
  let asked = 0;
  g.gates.request = () => { asked++; };
  g.walkTo(outside[0], outside[1]);
  const tShut = run(400, idleAt);
  const js = g.jan();
  // Into the closed gate by hand too: held at the line, and not asked again on this approach.
  g.steer(nx, nz);
  run(3, () => false);
  g.steer(0, 0);
  run(0.5, () => false);
  const jh = g.jan();
  report.declined = { secs: +tShut.toFixed(1), at: [+js.x.toFixed(1), +js.z.toFixed(1)], held: [+jh.x.toFixed(1), +jh.z.toFixed(1)], asked };
  if (tShut < 0 || side(js.x, js.z) > 0 || side(jh.x, jh.z) > 0 || asked !== 1) fail('declined');
  g.gates.request = request;

  // 4b. Walk away and come back: the default watch opens the wicket, and he goes out.
  g.walkTo(inside[0], inside[1]);
  run(400, idleAt);
  g.walkTo(outside[0], outside[1]);
  let toast = null, passSeen = false, passed = 0;
  // the first toast shown on this walk (not one still up from before: these steps run no
  // frames, so a toast shown earlier, such as the items hint, never fades meanwhile)
  const toastBefore = g.toast();
  g.gates.onPassed = () => { passed++; };
  const tOut2 = run(400, () => { const t = g.toast(); if (t !== toastBefore) toast = toast ?? t; passSeen ||= !!gate().pass; return idleAt(); });
  const jo = g.jan();
  report.outByWicket = { secs: +tOut2.toFixed(1), at: [+jo.x.toFixed(1), +jo.z.toFixed(1)], toast, passSeen, passed, pass: gate().pass };
  if (tOut2 < 0 || side(jo.x, jo.z) <= 0 || !toast || !passSeen || passed !== 1 || gate().pass) fail('out by wicket');

  // 4c. And back in the same way (a fresh pass for the new approach).
  g.walkTo(inside[0], inside[1]);
  const tIn2 = run(400, idleAt);
  const ji = g.jan();
  report.inByWicket = { secs: +tIn2.toFixed(1), at: [+ji.x.toFixed(1), +ji.z.toFixed(1)], passed, pass: gate().pass };
  if (tIn2 < 0 || side(ji.x, ji.z) > 0 || passed !== 2) fail('in by wicket');

  // 4d. WASD jitter over the line does not use a pass up: open it, step out 2 m and back
  //     twice, the pass stays (and saves as plain data); walk on out and it is used.
  g.walkTo(mx - nx * 1.5, mz - nz * 1.5);
  run(200, idleAt);
  g.openWicket('gate_krakow');
  const jit = [];
  for (const dir of [1, -1, 1, -1]) {
    g.steer(nx * dir, nz * dir);
    run(1.6, () => false);
    jit.push(side(g.jan().x, g.jan().z));
  }
  g.steer(0, 0);
  run(0.5, () => false);
  const keptPass = !!gate().pass;
  const pState = JSON.parse(JSON.stringify(g.gates.passState()));
  g.walkTo(outside[0], outside[1]);
  const tJ = run(400, idleAt);
  report.jitter = { sides: jit, keptPass, passState: pState, secs: +tJ.toFixed(1), out: side(g.jan().x, g.jan().z) > 0, pass: gate().pass };
  if (!keptPass || !jit.includes(1) || tJ < 0 || side(g.jan().x, g.jan().z) <= 0 || gate().pass) fail('jitter');
  g.gates.onPassed = null;

  sim.setTime(10);
  return report;
}, { n, seed });

// 5. A click over a house dithered to a ghost (between the camera and Jan) walks to the ground
//    there, not into the house. Real frames: the cutaway decides what is a ghost.
const frames = (k) => page.evaluate((k) => new Promise((res) => {
  const f = () => (--k <= 0 ? res() : requestAnimationFrame(f));
  requestAnimationFrame(f);
}), k);
await page.evaluate(() => {
  const L = window.__lublin, g = L.game;
  // The old opening spot, where a log house south-west of him ghosts in the NE view.
  g.walkTo(-177.9, -88.9);
  window.__jc.run(400, () => window.__jc.idleAt());
  L.sim.isPaused = true;
  L.renderer.snapTo(-177.9, -88.9, 30, 2);
  L.renderer.recentre();
});
await frames(30);
out.ghost = await page.evaluate(() => {
  const L = window.__lublin, r = L.renderer, sim = L.sim, g = L.game;
  const b = sim.buildings.all.find((x) => x.doors.length && r.isGhost(x.index));
  if (!b) return { ghost: null };
  const p = g.screenOf(b.x, b.z);
  const picked = r.pickBuilding(p.x, p.y, sim.buildings.all);
  g.tap(p.x, p.y);
  sim.isPaused = false;
  window.__jc.run(200, () => window.__jc.idleAt() || g.jan().phase === 'INSIDE');
  const j = g.jan();
  return { ghost: b.parcelId ?? b.name, picked: picked ? picked.parcelId ?? picked.name : null, inside: j.inside, phase: j.phase };
});
if (!out.ghost.ghost || out.ghost.picked === out.ghost.ghost || out.ghost.inside === out.ghost.ghost) out.fails.push('ghost tap');

// 6. A real double-click on open ground 22 m off: he runs.
const dbl = await page.evaluate(() => {
  const L = window.__lublin, g = L.game, sim = L.sim;
  sim.isPaused = false;
  L.renderer.recentre();
  const j = g.jan();
  for (let a = 0; a < 16; a++) {
    const x = j.x + Math.cos(a * 0.4) * 22, z = j.z + Math.sin(a * 0.4) * 22;
    if (sim.nav.isFree(x, z) && sim.nav.dist[sim.nav.cellOf(x, z)] >= 3) return { x, z };
  }
  return null;
});
await frames(20);
if (dbl) {
  const p = await page.evaluate(({ x, z }) => window.__lublin.game.screenOf(x, z), dbl);
  await page.mouse.dblclick(p.x, p.y);
  await page.waitForTimeout(600);
  out.run = await page.evaluate(() => window.__lublin.game.jan());
  if (!out.run.running) out.fails.push('double-click run');
} else out.fails.push('double-click: no ground');
out.noClip = await page.evaluate(() => window.__jc.noClip);
if (out.noClip) out.fails.push('noClip set');
await browser.close();

const arrived = out.walks.filter((w) => w.arrived).length, tried = out.walks.filter((w) => !w.skipped).length;
for (const w of out.walks) console.log(JSON.stringify(w));
console.log(`click-to-move: ${arrived}/${tried} arrived`);
for (const k of ['lodging', 'bed', 'outAgain', 'manual', 'wallPush', 'wicketByDay', 'declined', 'outByWicket',
  'inByWicket', 'jitter', 'ghost', 'run', 'noClip']) console.log(`${k}: ${JSON.stringify(out[k])}`);
console.log(out.fails.length ? `FAIL (${out.fails.join(', ')})` : 'OK');
for (const p of problems) console.error(p);
process.exit(out.fails.length || failed() || tried < n ? 1 : 0);
