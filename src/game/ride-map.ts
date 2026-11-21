import type { CityPlan } from '../types';
import type { NavGrid } from '../engine/nav-grid';
import { deckHeight } from '../engine/riverside';

/**
 * Where a horse may go (stable plan M6, riding outside the walls only): built once from the nav
 * grid, ahead of time in an idle callback while Jan is near the stable (Riding.prewarm), else
 * the first time riding needs it (lending the horse, the ride= hash, a restore). About 1 byte
 * of clearance, rideable and town per 0.5 m cell plus the A* scratch (g, parent, seen).
 *
 * - Clearance: the exact Euclidean distance from each 0.5 m cell to the nearest blocked cell
 *   (Felzenszwalb's two-pass transform), less half a cell, in metres: how far the cell's
 *   middle is from a wall's face. The nav grid's own distance field is a capped chamfer in
 *   whole cells (0.5 m steps), too coarse to set a threshold by.
 * - A cell is rideable when its clearance is at least THRESHOLD and it is outside the town:
 *   not inside the wall ring (the perimeter's towers and gates as a polygon, grown by WALL_PAD
 *   so the foot of the wall is not ridden either; rasterised once), not within GATE_R of a gate's middle (the
 *   horse is stopped short there), not on the footbridge deck nor on a quarry bench (ground
 *   patches). Only the part connected to the stable yard is kept (seeded at the yard's posts).
 * - Routes: A* on the rideable cells (8-way without cutting corners, a little dearer near
 *   walls, weighted heuristic), then pulled straight along lines that stay on rideable cells.
 *   (A coarser 1 m grid lost the one- or two-cell-wide passes, such as the Kraków suburb's.)
 *
 * THRESHOLD: measured with `measure()` (scripts/ride_check.mjs prints it): see KEY_FINDINGS §22.
 */
export const THRESHOLD = 0.9;
/** Half a cell: clearance is measured from a cell's middle to the blocked cell's edge. */
const HALF = 0.25;
/** Metres outside the wall ring that still count as the wall. */
const WALL_PAD = 3;
/** Metres from a gate's middle (on the wall line) where a horse is stopped: the passage and
 *  the mouth of its bridge, but not the hitching post beside it (6.5-7.5 m off). */
export const GATE_R = 5.5;
/** A* gives up after this many expansions. */
const MAX_EXPANSIONS = 1_500_000;
const HEURISTIC_W = 1.5;

type XZ = { x: number; z: number };
export interface GateLine { id: string; ax: number; az: number; bx: number; bz: number; x: number; z: number }

const DX = [1, -1, 0, 0, 1, 1, -1, -1];
const DZ = [0, 0, 1, -1, 1, -1, 1, -1];

/** Squared Euclidean distance transform of one line in place (Felzenszwalb & Huttenlocher). */
const FAR = 2 ** 40; // exact in a Float32
/** The clearance's step in the Uint8 map (m). */
const CLEAR_Q = 0.05;
function edt1(f: Float64Array, n: number, d: Float64Array, v: Int32Array, z: Float64Array): void {
  let k = 0;
  v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
  for (let q = 1; q < n; q++) {
    let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) {
      k--;
      s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    }
    k++; v[k] = q; z[k] = s; z[k + 1] = Infinity;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    const dq = q - v[k];
    d[q] = dq * dq + f[v[k]];
  }
}

function distToSeg(x: number, z: number, ax: number, az: number, bx: number, bz: number): number {
  const sx = bx - ax, sz = bz - az;
  const t = Math.max(0, Math.min(1, ((x - ax) * sx + (z - az) * sz) / (sx * sx + sz * sz || 1)));
  return Math.hypot(x - ax - sx * t, z - az - sz * t);
}

export class RideMap {
  readonly nav: NavGrid;
  readonly w: number; readonly h: number;
  /** Clearance per fine cell in CLEAR_Q m steps, rounded down (0 on blocked cells; capped at
   *  255 steps, 12.75 m): clearance() reads it in metres. */
  private readonly clear: Uint8Array;
  /** 1 = rideable. */
  readonly ok: Uint8Array;
  /** Per fine cell: 2 inside the wall ring, 1 within WALL_PAD m of it outside, 0 beyond. */
  private readonly town: Uint8Array;
  readonly gates: GateLine[];
  readonly buildMs: number;
  readonly threshold: number;
  private wall: XZ[];
  /** A*: cost so far, parent, and per cell 2*gen (seen this search) or 2*gen + 1 (closed). */
  private g: Float32Array; private parent: Int32Array; private seen: Uint32Array;
  private gen = 0;
  private heap: number[] = []; private heapF: number[] = [];
  /** Stats of the last route (debug). */
  last = { expanded: 0, ms: 0, ok: false };

  constructor(nav: NavGrid, plan: CityPlan, gates: GateLine[], seeds: XZ[], threshold = THRESHOLD) {
    const t0 = performance.now();
    this.nav = nav; this.gates = gates; this.threshold = threshold;
    const w = (this.w = nav.w), h = (this.h = nav.h), n = w * h;
    this.wall = plan.defense.perimeterPoints.map((p) => ({ x: p.x, z: p.z }));
    // clearance: columns, then rows (squared distances in whole cells: exact in a Float32)
    const f2 = new Float32Array(n);
    for (let i = 0; i < n; i++) f2[i] = nav.blocked[i] ? 0 : FAR;
    const m = Math.max(w, h);
    const fl = new Float64Array(m), dl = new Float64Array(m), v = new Int32Array(m), zz = new Float64Array(m + 1);
    for (let x = 0; x < w; x++) {
      for (let y = 0; y < h; y++) fl[y] = f2[y * w + x];
      edt1(fl, h, dl, v, zz);
      for (let y = 0; y < h; y++) f2[y * w + x] = dl[y];
    }
    const clear = (this.clear = new Uint8Array(n));
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) fl[x] = f2[y * w + x];
      edt1(fl, w, dl, v, zz);
      for (let x = 0; x < w; x++) {
        const d = dl[x];
        clear[y * w + x] = d === 0 ? 0 : d >= FAR ? 255 : Math.min(255, Math.floor(Math.max(0, Math.sqrt(d) * 0.5 - HALF) / CLEAR_Q));
      }
    }
    this.town = this.rasterTown();
    const ok = (this.ok = new Uint8Array(n));
    this.fill(ok, threshold, plan);
    // keep only what joins the stable yard
    this.keepConnected(ok, seeds);
    this.g = new Float32Array(n); this.parent = new Int32Array(n); this.seen = new Uint32Array(n);
    this.buildMs = performance.now() - t0;
  }

  /** The wall ring rasterised once: inside it (scanlines of the polygon), and the WALL_PAD m
   *  outside it (each side's box, cells nearer than the pad to the side). */
  private rasterTown(): Uint8Array {
    const { nav, w, h } = this, p = this.wall, out = new Uint8Array(w * h);
    const xs: number[] = [];
    for (let cz = 0; cz < h; cz++) {
      const z = nav.minZ + (cz + 0.5) * 0.5;
      xs.length = 0;
      for (let a = 0, b = p.length - 1; a < p.length; b = a++) {
        if ((p[a].z > z) !== (p[b].z > z)) xs.push(((p[b].x - p[a].x) * (z - p[a].z)) / (p[b].z - p[a].z) + p[a].x);
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        // cells whose middle lies between the crossings (x < crossing: as townAt counts)
        const c0 = Math.max(0, Math.ceil((xs[k] - nav.minX) / 0.5 - 0.5));
        const c1 = Math.min(w - 1, Math.ceil((xs[k + 1] - nav.minX) / 0.5 - 0.5) - 1);
        for (let cx = c0; cx <= c1; cx++) out[cz * w + cx] = 2;
      }
    }
    for (let a = 0, b = p.length - 1; a < p.length; b = a++) {
      const ax = p[a].x, az = p[a].z, bx = p[b].x, bz = p[b].z;
      const c0 = Math.max(0, Math.floor((Math.min(ax, bx) - WALL_PAD - nav.minX) / 0.5));
      const c1 = Math.min(w - 1, Math.ceil((Math.max(ax, bx) + WALL_PAD - nav.minX) / 0.5));
      const r0 = Math.max(0, Math.floor((Math.min(az, bz) - WALL_PAD - nav.minZ) / 0.5));
      const r1 = Math.min(h - 1, Math.ceil((Math.max(az, bz) + WALL_PAD - nav.minZ) / 0.5));
      for (let cz = r0; cz <= r1; cz++) {
        const z = nav.minZ + (cz + 0.5) * 0.5;
        for (let cx = c0; cx <= c1; cx++) {
          const i = cz * w + cx;
          if (out[i]) continue;
          if (distToSeg(nav.minX + (cx + 0.5) * 0.5, z, ax, az, bx, bz) < WALL_PAD) out[i] = 1;
        }
      }
    }
    return out;
  }

  /** Rideable fine cells at threshold t into `out`. */
  private fill(out: Uint8Array, t: number, plan: CityPlan): void {
    const { nav, w, h, clear, town } = this;
    const crossings = plan.river?.crossings ?? [];
    const patches = (nav.ground?.patches ?? []) as unknown as { x0: number; z0: number; x1: number; z1: number }[];
    const tq = t / CLEAR_Q - 1e-6;
    for (let i = 0, n = w * h; i < n; i++) out[i] = clear[i] >= tq && !town[i] ? 1 : 0;
    // the footbridge's deck and the quarry's benches: on foot only; a gate's mouth
    const box = (x0: number, z0: number, x1: number, z1: number, test: (x: number, z: number) => boolean) => {
      const c0 = Math.max(0, Math.floor((x0 - nav.minX) / 0.5)), c1 = Math.min(w - 1, Math.ceil((x1 - nav.minX) / 0.5));
      const r0 = Math.max(0, Math.floor((z0 - nav.minZ) / 0.5)), r1 = Math.min(h - 1, Math.ceil((z1 - nav.minZ) / 0.5));
      for (let cz = r0; cz <= r1; cz++) for (let cx = c0; cx <= c1; cx++) {
        const i = cz * w + cx;
        if (out[i] && test(nav.minX + (cx + 0.5) * 0.5, nav.minZ + (cz + 0.5) * 0.5)) out[i] = 0;
      }
    };
    for (const c of crossings) {
      const r = c.length * 0.5 + 2;
      box(c.x - r, c.z - r, c.x + r, c.z + r, (x, z) => deckHeight([c], x, z) !== null);
    }
    for (const p of patches) box(p.x0 - 0.5, p.z0 - 0.5, p.x1 + 0.5, p.z1 + 0.5, (x, z) => nav.ground!.heightAt(x, z) !== null);
    for (const g of this.gates) box(g.x - GATE_R, g.z - GATE_R, g.x + GATE_R, g.z + GATE_R, (x, z) => Math.hypot(x - g.x, z - g.z) < GATE_R);
  }

  private keepConnected(ok: Uint8Array, seeds: XZ[]): void {
    const { w, h } = this, n = w * h;
    const mark = new Uint8Array(n);
    const stack: number[] = [];
    for (const s of seeds) {
      const c = this.nearestOk(s.x, s.z, 6, ok);
      if (c >= 0 && !mark[c]) { mark[c] = 1; stack.push(c); }
    }
    while (stack.length) {
      const i = stack.pop()!;
      const x = i % w, z = (i / w) | 0;
      if (x > 0 && ok[i - 1] && !mark[i - 1]) { mark[i - 1] = 1; stack.push(i - 1); }
      if (x < w - 1 && ok[i + 1] && !mark[i + 1]) { mark[i + 1] = 1; stack.push(i + 1); }
      if (z > 0 && ok[i - w] && !mark[i - w]) { mark[i - w] = 1; stack.push(i - w); }
      if (z < h - 1 && ok[i + w] && !mark[i + w]) { mark[i + w] = 1; stack.push(i + w); }
    }
    for (let i = 0; i < n; i++) ok[i] = mark[i];
  }

  // ---------------------------------------------------------------- queries

  /** Inside the walls (the wall ring as a polygon, grown by `pad` m). */
  townAt(x: number, z: number, pad = WALL_PAD): boolean {
    const p = this.wall;
    let inside = false;
    for (let a = 0, b = p.length - 1; a < p.length; b = a++) {
      if ((p[a].z > z) !== (p[b].z > z) && x < ((p[b].x - p[a].x) * (z - p[a].z)) / (p[b].z - p[a].z) + p[a].x) inside = !inside;
    }
    if (inside || pad <= 0) return inside;
    for (let a = 0, b = p.length - 1; a < p.length; b = a++) if (distToSeg(x, z, p[a].x, p[a].z, p[b].x, p[b].z) < pad) return true;
    return false;
  }

  /** Index of the gate whose passage (x, z) is within GATE_R of (its middle on the wall line), else -1. */
  gateAt(x: number, z: number, r = GATE_R): number {
    for (let k = 0; k < this.gates.length; k++) {
      const g = this.gates[k];
      if (Math.hypot(x - g.x, z - g.z) < r) return k;
    }
    return -1;
  }

  cellOf(x: number, z: number): number { return this.nav.cellOf(x, z); }

  /** Rideable at a point. */
  at(x: number, z: number): boolean {
    const i = this.nav.cellOf(x, z);
    return i >= 0 && this.ok[i] === 1;
  }

  /** Clearance (m) at a point. */
  clearance(x: number, z: number): number {
    const i = this.nav.cellOf(x, z);
    return i < 0 ? 0 : this.clear[i] * CLEAR_Q;
  }

  /** Clearance (m) of fine cell i. */
  clearOf(i: number): number { return this.clear[i] * CLEAR_Q; }

  /** Nearest rideable fine cell within r m (most clearance among the nearest), -1 if none. */
  nearestOk(x: number, z: number, r: number, ok: Uint8Array = this.ok): number {
    const nav = this.nav, w = this.w, h = this.h;
    const c0 = nav.cellOf(x, z);
    if (c0 >= 0 && ok[c0] && this.clearOf(c0) >= this.threshold + 0.4) return c0;
    const R = Math.ceil(r / 0.5);
    const ox = Math.floor((x - nav.minX) / 0.5), oz = Math.floor((z - nav.minZ) / 0.5);
    let best = -1, bs = Infinity;
    for (let dz = -R; dz <= R; dz++) {
      const cz = oz + dz;
      if (cz < 0 || cz >= h) continue;
      for (let dx = -R; dx <= R; dx++) {
        const cx = ox + dx;
        if (cx < 0 || cx >= w) continue;
        const i = cz * w + cx;
        if (!ok[i]) continue;
        const d2 = dx * dx + dz * dz;
        if (d2 > R * R) continue;
        const s = d2 - Math.min(4, this.clearOf(i) * 2);
        if (s < bs) { bs = s; best = i; }
      }
    }
    return best;
  }

  cx(i: number): number { return this.nav.cx(i); }
  cz(i: number): number { return this.nav.cz(i); }

  /** A straight ride from a to b stays on rideable cells. */
  lineOk(ax: number, az: number, bx: number, bz: number): boolean {
    const len = Math.hypot(bx - ax, bz - az);
    const steps = Math.max(1, Math.ceil(len / 0.25));
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      if (!this.at(ax + (bx - ax) * t, az + (bz - az) * t)) return false;
    }
    return true;
  }

  /** A horse route from (ax, az) to (bx, bz) (both should be rideable) as waypoints, or null. */
  route(ax: number, az: number, bx: number, bz: number): Float32Array | null {
    const t0 = performance.now();
    this.last = { expanded: 0, ms: 0, ok: false };
    if (!this.at(ax, az) || !this.at(bx, bz)) return null;
    if (this.lineOk(ax, az, bx, bz)) {
      this.last = { expanded: 0, ms: performance.now() - t0, ok: true };
      return new Float32Array([ax, az, bx, bz]);
    }
    const nav = this.nav, w = this.w, h = this.h, ok = this.ok, clear = this.clear;
    const a = nav.cellOf(ax, az), b = nav.cellOf(bx, bz);
    const gen = ++this.gen, open = gen * 2, shut = open + 1;
    const { g, parent, seen } = this;
    const gx = b % w, gz = (b / w) | 0;
    const hOf = (i: number) => {
      const dx = Math.abs((i % w) - gx), dz = Math.abs(((i / w) | 0) - gz);
      return (Math.max(dx, dz) + 0.41421356 * Math.min(dx, dz)) * HEURISTIC_W;
    };
    this.heap.length = 0; this.heapF.length = 0;
    g[a] = 0; parent[a] = -1; seen[a] = open;
    this.push(a, hOf(a));
    let expanded = 0, found = false;
    while (this.heap.length) {
      const cur = this.pop();
      if (seen[cur] === shut) continue;
      seen[cur] = shut;
      if (cur === b) { found = true; break; }
      if (++expanded > MAX_EXPANSIONS) break;
      const cx = cur % w, cz = (cur / w) | 0;
      for (let k = 0; k < 8; k++) {
        const nx = cx + DX[k], nz = cz + DZ[k];
        if (nx < 0 || nz < 0 || nx >= w || nz >= h) continue;
        const ni = nz * w + nx;
        if (!ok[ni] || seen[ni] === shut) continue;
        if (DX[k] && DZ[k] && (!ok[cz * w + nx] || !ok[nz * w + cx])) continue;
        // a little dearer near walls: keep to the middle of a lane
        const c = clear[ni] * CLEAR_Q;
        const step = (DX[k] && DZ[k] ? 1.41421356 : 1) * (1 + (c < 2.5 ? (2.5 - c) * 0.35 : 0));
        const ng = g[cur] + step;
        if (seen[ni] === open && ng >= g[ni]) continue;
        seen[ni] = open; g[ni] = ng; parent[ni] = cur;
        this.push(ni, ng + hOf(ni));
      }
    }
    this.last.expanded = expanded;
    if (!found) { this.last.ms = performance.now() - t0; return null; }
    const cells: number[] = [];
    for (let i = b; i !== -1; i = parent[i]) cells.push(i);
    cells.reverse();
    const pts: number[] = [ax, az];
    const cxm = (i: number) => nav.cx(i), czm = (i: number) => nav.cz(i);
    // string-pull: from the last point, the furthest cell in straight sight
    let px = ax, pz = az, k = 0;
    while (k < cells.length) {
      let best = -1;
      for (let j = Math.min(cells.length - 1, k + 160); j >= k; j--) {
        if (this.lineOk(px, pz, cxm(cells[j]), czm(cells[j]))) { best = j; break; }
      }
      if (best < 0) best = k;
      px = cxm(cells[best]); pz = czm(cells[best]);
      pts.push(px, pz);
      k = best + 1;
      if (this.lineOk(px, pz, bx, bz)) break;
    }
    pts.push(bx, bz);
    this.last = { expanded, ms: performance.now() - t0, ok: true };
    return new Float32Array(pts);
  }

  /**
   * The threshold measured (debug, ride_check): for each clearance threshold, the rideable
   * area joined to the yard (m²) and which of the given places a horse reaches (within 6 m).
   */
  measure(plan: CityPlan, seeds: XZ[], ts: number[], places: Record<string, XZ>): Record<string, unknown>[] {
    const out: Record<string, unknown>[] = [];
    const tmp = new Uint8Array(this.w * this.h);
    for (const t of ts) {
      this.fill(tmp, t, plan);
      this.keepConnected(tmp, seeds);
      let n = 0;
      for (let i = 0; i < tmp.length; i++) n += tmp[i];
      const reach: Record<string, boolean> = {};
      for (const [k, p] of Object.entries(places)) reach[k] = this.nearestOk(p.x, p.z, 6, tmp) >= 0;
      out.push({ t, areaM2: n * 0.25, ...reach });
    }
    return out;
  }

  private push(i: number, f: number): void {
    const hp = this.heap, hf = this.heapF;
    let k = hp.length;
    hp.push(i); hf.push(f);
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (hf[p] <= f) break;
      hp[k] = hp[p]; hf[k] = hf[p]; k = p;
    }
    hp[k] = i; hf[k] = f;
  }

  private pop(): number {
    const hp = this.heap, hf = this.heapF;
    const top = hp[0];
    const li = hp.pop()!, lf = hf.pop()!;
    const n = hp.length;
    if (n > 0) {
      let k = 0;
      for (;;) {
        let c = 2 * k + 1;
        if (c >= n) break;
        if (c + 1 < n && hf[c + 1] < hf[c]) c++;
        if (hf[c] >= lf) break;
        hp[k] = hp[c]; hf[k] = hf[c]; k = c;
      }
      hp[k] = li; hf[k] = lf;
    }
    return top;
  }
}
