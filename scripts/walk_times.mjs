// Jan's walk times between the case's places (RPG M7 tuning): real seconds = sim minutes.
// Each route teleports him to the start, sends him with walkTo (as a click would; --run as a
// double-click) and reads the clock until he stands within 3 m of the target.
//
// usage: node scripts/walk_times.mjs [--run] [--url http://localhost:5173/]
// Exit code 1 if a walk was refused or did not arrive within 6 sim hours.
import { openPage } from './lib/open-page.mjs';

const args = process.argv.slice(2);
const run = args.includes('--run');
const ui = args.indexOf('--url');
const url = ui >= 0 ? args[ui + 1] : 'http://localhost:5173/';

// [name, from x, z, to x, z]: outside the Kraków Gate, before the town hall's arcade, before
// the Fara's south porch, the footbridge's south end, the friary gate, Mikołaj's lodgings'
// yard, Jan's lodging in the Kraków suburb.
const ROUTES = [
  ['gate -> town hall', -175, -88, 0, 14],
  ['town hall -> Fara', 0, 14, 128, 34],
  ['Fara -> bridge', 128, 34, 96.5, -188],
  ['town hall -> friary', 0, 14, 70, -50],
  ['town hall -> lodgings', 0, 14, 66, -16],
  ['lodging -> town hall', -232, -112, 0, 14],
];

const page = await openPage(url, 'hour=8', { settleMs: 2000 });
let failed = false;
for (const [name, fx, fz, tx, tz] of ROUTES) {
  const r = await page.page.evaluate(async ([fx, fz, tx, tz, run]) => {
    window.__walk = null;
    const L = window.__lublin, g = L.game;
    const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
    g.teleport(fx, fz);
    await wait(500);
    // the nearest free point to the target (a click on a wall is refused)
    let to = null;
    for (let d = 0; d <= 6 && !to; d += 1) {
      for (let a = 0; a < 8 && !to; a++) {
        const x = tx + Math.cos(a * Math.PI / 4) * d, z = tz + Math.sin(a * Math.PI / 4) * d;
        if (g.walkTo(x, z, run)) to = { x, z };
        if (d === 0) break;
      }
    }
    if (!to) return { refused: true };
    const j0 = g.jan();
    window.__walk = { to, c0: L.sim.clockHours, straight: Math.hypot(to.x - j0.x, to.z - j0.z), path: 0, px: j0.x, pz: j0.z,
      lastPath: 0, lastAt: 0 };
    return {};
  }, [fx, fz, tx, tz, run]);
  // polled from here: one evaluate held open for minutes loses its context
  while (!r.refused) {
    await new Promise((ok) => setTimeout(ok, 250));
    const s = await page.page.evaluate(() => {
      const w = window.__walk, j = window.__lublin.game.jan();
      w.path += Math.hypot(j.x - w.px, j.z - w.pz); w.px = j.x; w.pz = j.z;
      const mins = (window.__lublin.sim.clockHours - w.c0) * 60;
      // there: within 3 m, or stopped where the walk ended (a target off the free cells)
      const off = Math.hypot(j.x - w.to.x, j.z - w.to.z);
      if (w.path > w.lastPath + 0.05) { w.lastPath = w.path; w.lastAt = mins; }
      const stopped = mins - (w.lastAt ?? 0) > 3 && off < 8;
      return { mins: stopped ? w.lastAt : mins, straight: w.straight, path: w.path, there: off < 3 || stopped };
    });
    Object.assign(r, s);
    if (s.there) break;
    if (s.mins > 360) { r.late = true; break; }
  }
  if (r.refused || r.late) failed = true;
  console.log(`${name.padEnd(24)} ${r.refused ? 'refused' : `${r.mins.toFixed(0).padStart(4)} sim min (= real s)  ` +
    `${r.straight.toFixed(0).padStart(4)} m straight, ${r.path.toFixed(0).padStart(4)} m walked, ` +
    `${(r.path / r.mins).toFixed(2)} m/real s${r.late ? '  NOT ARRIVED' : ''}`}`);
}
await page.browser.close();
process.exit(failed ? 1 : 0);
