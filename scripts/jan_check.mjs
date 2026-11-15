// Jan (the player, src/game/player.ts) walks where he is sent: click-to-move to N random
// reachable points, into his lodging, by hand (WASD), and the gates hold him at night.
//
// usage: node scripts/jan_check.mjs [--url http://localhost:5173/] [--n 20] [--seed 1]
// Needs the dev server (npm run dev). The simulation is stepped inside the page (no frames
// needed), so the whole check takes well under a minute. Exit code 1 on any failure.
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
const out = await page.evaluate(({ n, seed }) => {
  const L = window.__lublin, sim = L.sim, nav = sim.nav, g = L.game;
  let s = seed >>> 0;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  sim.isPaused = false;
  // Step the sim until Jan stands still at his destination (or the sim-second budget runs out).
  const run = (secs, done) => {
    for (let k = 0; k < secs * 20; k++) {
      // The camera follows him: walkers near him steer in full, the rest glide (as in play).
      if (k % 10 === 0) { const j = g.jan(); sim.setView(j.x - 30, j.z - 20, j.x + 30, j.z + 20); }
      g.gates.update(); // main.ts does this each frame
      sim.update(0.05);
      if (done()) return k * 0.05;
    }
    return -1;
  };
  const idleAt = () => { const j = g.jan(); return j.phase === 'IDLE' && Math.hypot(j.x - j.destX, j.z - j.destZ) < 0.3; };
  const report = { walks: [], fails: 0 };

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
    if (!arrived) report.fails++;
    report.walks.push({ k, to: [+tx.toFixed(1), +tz.toFixed(1)], secs: +t.toFixed(1), miss: +miss.toFixed(2), arrived });
  }

  // 2. Into his lodging and out again.
  g.enter('p_001_player_workshop');
  const tIn = run(400, () => g.jan().phase === 'INSIDE' && g.jan().inside === 'p_001_player_workshop');
  report.lodging = { secs: +tIn.toFixed(1), inside: g.jan().inside };
  if (tIn < 0) report.fails++;
  const jIn = g.jan();
  g.walkTo(jIn.x + 12, jIn.z + 12);
  const tOut = run(120, idleAt);
  report.outAgain = { secs: +tOut.toFixed(1), phase: g.jan().phase };
  if (tOut < 0) report.fails++;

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
  if (moved < 3 || g.jan().phase !== 'IDLE') report.fails++;

  // 4. The gates at night: from the Rynek, sent out past the Kraków Gate he stops short of it;
  //    with the wicket open he gets through.
  sim.setTime(15);
  g.walkTo(-100, -40);   // into the town by day
  run(400, idleAt);
  sim.setTime(22);       // compline has rung
  const outside = [-195, -100];
  const side = (x, z) => Math.sign((x - -160) * -0.894 + (z - -80) * -0.447); // + = outside the gate
  g.walkTo(outside[0], outside[1]);
  const tShut = run(400, idleAt);
  const js = g.jan();
  report.gateShut = { secs: +tShut.toFixed(1), at: [+js.x.toFixed(1), +js.z.toFixed(1)], outside: side(js.x, js.z) > 0, gates: g.gateState() };
  if (tShut < 0 || side(js.x, js.z) > 0 || Math.hypot(js.x - outside[0], js.z - outside[1]) < 5) report.fails++;
  g.openWicket('gate_krakow');
  g.walkTo(outside[0], outside[1]);
  const tWicket = run(400, idleAt);
  const jw = g.jan();
  report.wicket = { secs: +tWicket.toFixed(1), at: [+jw.x.toFixed(1), +jw.z.toFixed(1)], outside: side(jw.x, jw.z) > 0, gates: g.gateState() };
  if (tWicket < 0 || side(jw.x, jw.z) <= 0) report.fails++;
  // The pass is used up: back in is refused.
  g.walkTo(-140, -60);
  run(400, idleAt);
  const jb = g.jan();
  report.backIn = { at: [+jb.x.toFixed(1), +jb.z.toFixed(1)], outside: side(jb.x, jb.z) > 0 };
  if (side(jb.x, jb.z) <= 0) report.fails++;
  return report;
}, { n, seed });
await browser.close();

const arrived = out.walks.filter((w) => w.arrived).length, tried = out.walks.filter((w) => !w.skipped).length;
for (const w of out.walks) console.log(JSON.stringify(w));
console.log(`click-to-move: ${arrived}/${tried} arrived`);
for (const k of ['lodging', 'outAgain', 'manual', 'gateShut', 'wicket', 'backIn']) console.log(`${k}: ${JSON.stringify(out[k])}`);
console.log(out.fails ? `FAIL (${out.fails})` : 'OK');
for (const p of problems) console.error(p);
process.exit(out.fails || failed() || tried < n ? 1 : 0);
