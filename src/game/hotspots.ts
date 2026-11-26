import * as THREE from 'three';
import type { ThreeIsometricRenderer } from '../engine/three-renderer';
import type { SimulationEngine } from '../engine/simulation';
import type { GameStory } from './story';
import { hotspotModels, ITEM_SCALE, type HotspotDef, type ItemsData } from './inventory';

/**
 * Hotspots: things in the town Jan can pick up (kind item) or look at and use things on (kind
 * fixed), from story/items.json (docs/rpg_plan.md M3).
 *
 * Drawing: each hotspot's models (items.glb nodes) are placed in the town's static batches like
 * any building (`placeHotspots`, before the batches are built) and shown or hidden per
 * placement (taken: the story flag taken.<id>; or another flag: the register chest open or
 * shut), never cut away or ghosted while hidden (static-batches.ts). They use the town's
 * own materials, so no batch is added; they cast no shadow. Items are left out of the
 * navigation grid (main.ts): a key on a desk is no wall, and it goes away.
 *
 * Picking is in screen space (`pick`): the hotspot's middle within a radius of the pointer, a
 * finger's width on touch, nearest first. The hovered (or touch-selected) one is outlined: a
 * gold hull drawn round its parts (the parts pushed out along smoothed normals by a few pixels,
 * back faces only), two or three draw calls that exist only while something is outlined.
 */
export interface Hotspot {
  def: HotspotDef;
  id: string;
  kind: 'item' | 'fixed';
  item: string | null;
  /** Placement index per model (-1: not loaded), with the flag rules of that model. */
  placements: { i: number; if?: string; unless?: string }[];
  centre: THREE.Vector3;
  /** Rough size (m) for picking. */
  radius: number;
  /** The story flag set when it is picked up (taken.<id>): saved with the story's flags. */
  takenFlag: string;
}

/** Place every hotspot's models (renderer.populateCityScene's `extras`). */
export function placeHotspots(data: ItemsData,
  place: (name: string, x: number, y: number, z: number, rotY?: number, scale?: number) => number): Map<string, number[]> {
  const out = new Map<string, number[]>();
  for (const h of data.hotspots) {
    const s = h.kind === 'item' ? h.scale ?? ITEM_SCALE : h.scale ?? 1;
    out.set(h.id, hotspotModels(h).map((m) => place(m.model, h.at[0], h.at[1], h.at[2], h.yaw ?? 0, s)));
  }
  return out;
}

/** Hotspot picking radius on screen (px): mouse, touch. */
const PICK_PX = 26;
const PICK_TOUCH_PX = 38;
/** A marker's pick radius on screen at most this many times the base. */
const MARKER_CAP = 1.6;
/** Outline width (px on screen). */
const OUTLINE_PX = 2.2;

export class Hotspots {
  readonly list: Hotspot[] = [];
  readonly byId = new Map<string, Hotspot>();
  private renderer: ThreeIsometricRenderer;
  private story: GameStory;
  private outlined: Hotspot | null = null;
  private outlineGroup = new THREE.Group();
  private outlineMat: THREE.ShaderMaterial;
  private smooth = new Map<THREE.BufferGeometry, THREE.BufferGeometry>();
  private v = new THREE.Vector3();

  constructor(data: ItemsData, placed: Map<string, number[]>, renderer: ThreeIsometricRenderer, story: GameStory) {
    this.renderer = renderer;
    this.story = story;
    for (const def of data.hotspots) {
      const idx = placed.get(def.id) ?? [];
      const models = hotspotModels(def);
      const box = new THREE.Box3();
      const placements = models.map((m, k) => ({ i: idx[k] ?? -1, if: m.if, unless: m.unless }));
      for (const p of placements) {
        const b = p.i >= 0 ? renderer.placementBounds(p.i) : null;
        if (b) box.union(b);
      }
      if (box.isEmpty()) box.setFromCenterAndSize(new THREE.Vector3(...def.at), new THREE.Vector3(0.2, 0.2, 0.2));
      const h: Hotspot = {
        def, id: def.id, kind: def.kind, item: def.item ?? null, placements,
        centre: box.getCenter(new THREE.Vector3()),
        radius: def.marker ? def.radius ?? 0.6 : Math.max(0.12, box.getSize(new THREE.Vector3()).length() * 0.5),
        takenFlag: `taken.${def.id}`,
      };
      this.list.push(h);
      this.byId.set(h.id, h);
    }
    this.outlineMat = new THREE.ShaderMaterial({
      name: 'HotspotOutline',
      uniforms: { uWidth: { value: 0.02 }, uColor: { value: new THREE.Color(0xffd36a) } },
      vertexShader: /* glsl */`
        attribute vec3 smoothNormal;
        uniform float uWidth;
        void main() {
          vec4 w = modelMatrix * vec4(position, 1.0);
          vec3 n = normalize(mat3(modelMatrix) * smoothNormal);
          w.xyz += n * uWidth;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */`
        uniform vec3 uColor;
        void main() { gl_FragColor = vec4(uColor, 1.0); }`,
      side: THREE.BackSide,
    });
    this.outlineGroup.name = 'hotspot-outline';
    this.outlineGroup.renderOrder = 5;
    renderer.scene.add(this.outlineGroup);
    this.refresh();
  }

  /** Picked up (the story flag taken.<id>). */
  taken(h: Hotspot): boolean { return this.story.flags.has(h.takenFlag); }

  /** There to be seen and used now: not taken, its flags right. */
  active(h: Hotspot): boolean {
    if (!this.on(h)) return false;
    if (h.def.marker) return true; // a place on the town's own geometry
    for (const p of h.placements) if (p.i >= 0 && this.modelOn(p)) return true;
    return false;
  }

  /** Not taken, and the hotspot's own flags right. */
  private on(h: Hotspot): boolean {
    const f = this.story.flags;
    return !f.has(h.takenFlag) && (!h.def.if || f.has(h.def.if)) && (!h.def.unless || !f.has(h.def.unless));
  }

  private modelOn(p: { if?: string; unless?: string }): boolean {
    const f = this.story.flags;
    return (!p.if || f.has(p.if)) && (!p.unless || !f.has(p.unless));
  }

  /** Show / hide every placement by the rules (after a flag, a pick-up, a load). */
  refresh(): void {
    for (const h of this.list) {
      const on = this.on(h);
      for (const p of h.placements) if (p.i >= 0) this.renderer.setPlacementVisible(p.i, on && this.modelOn(p));
    }
    if (this.outlined && !this.active(this.outlined)) this.outline(null);
  }

  /** Picked up: gone from the town (a story flag, so a save keeps it). */
  take(h: Hotspot): void {
    this.story.setFlag(h.takenFlag); // onFlag refreshes (items-play.ts)
    this.refresh();
  }

  private sp = { x: 0, y: 0 };

  /** The active hotspot nearest a screen point within the pick radius, or null. */
  pick(sx: number, sy: number, touch: boolean): Hotspot | null {
    let best: Hotspot | null = null, bestD = Infinity;
    const base = touch ? PICK_TOUCH_PX : PICK_PX;
    const pxPerM = window.innerHeight / Math.max(1, this.renderer.zoom);
    for (const h of this.list) {
      if (!this.active(h)) continue;
      const p = this.renderer.worldToScreenTo(h.centre.x, h.centre.y, h.centre.z, this.sp);
      const d = Math.hypot(p.x - sx, p.y - sy);
      // (a marker's pick is capped on screen: close up, the mill's grate must not take a tap
      // meant for the miller standing by it)
      const r = Math.max(base, h.def.marker ? Math.min(h.radius * pxPerM, base * MARKER_CAP) : h.radius * pxPerM);
      if (d < r && d < bestD) { bestD = d; best = h; }
    }
    return best;
  }

  /** Screen point of its middle (labels, the flight to the satchel, tests); into `out` if given. */
  screenOf(h: Hotspot, out: { x: number; y: number } = { x: 0, y: 0 }): { x: number; y: number } {
    return this.renderer.worldToScreenTo(h.centre.x, h.centre.y, h.centre.z, out);
  }

  /** Outline this hotspot (null: none). */
  outline(h: Hotspot | null): void {
    if (h === this.outlined) return;
    this.outlined = h;
    this.outlineGroup.clear(); // the hull geometries stay cached (smoothed)
    if (!h) return;
    for (const p of h.placements) {
      if (p.i < 0 || !this.modelOn(p)) continue;
      for (const part of this.renderer.placementParts(p.i)) {
        const m = new THREE.Mesh(this.smoothed(part.geometry), this.outlineMat);
        m.matrixAutoUpdate = false;
        m.matrix.copy(part.matrix);
        m.matrixWorld.copy(part.matrix);
        m.frustumCulled = false;
        m.renderOrder = 5;
        this.outlineGroup.add(m);
      }
    }
  }

  get outlinedId(): string | null { return this.outlined?.id ?? null; }
  /** Outline meshes drawn now (checks: none while nothing is hovered). */
  get outlineMeshes(): number { return this.outlineGroup.children.length; }

  /** Per frame: keep the outline a few pixels wide at any zoom. */
  update(): void {
    if (!this.outlined) return;
    this.outlineMat.uniforms.uWidth.value = (OUTLINE_PX * this.renderer.zoom) / Math.max(1, window.innerHeight);
  }

  /** The geometry with a `smoothNormal` attribute: normals averaged over coincident vertices,
   *  so the pushed-out hull has no cracks at hard edges. Shares the position buffer. */
  private smoothed(g: THREE.BufferGeometry): THREE.BufferGeometry {
    const hit = this.smooth.get(g);
    if (hit) return hit;
    const pos = g.attributes.position as THREE.BufferAttribute;
    const nrm = g.attributes.normal as THREE.BufferAttribute | undefined;
    const sum = new Map<string, THREE.Vector3>();
    const key = (k: number) => `${pos.getX(k).toFixed(4)},${pos.getY(k).toFixed(4)},${pos.getZ(k).toFixed(4)}`;
    for (let k = 0; k < pos.count; k++) {
      const n = nrm ? this.v.fromBufferAttribute(nrm, k) : this.v.set(0, 1, 0);
      const kk = key(k);
      const s = sum.get(kk);
      if (s) s.add(n); else sum.set(kk, n.clone());
    }
    const out = new Float32Array(pos.count * 3);
    for (let k = 0; k < pos.count; k++) {
      const s = sum.get(key(k))!;
      const l = s.length() || 1;
      out[k * 3] = s.x / l; out[k * 3 + 1] = s.y / l; out[k * 3 + 2] = s.z / l;
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', pos);
    sg.setAttribute('smoothNormal', new THREE.BufferAttribute(out, 3));
    if (g.index) sg.setIndex(g.index);
    sg.boundingSphere = g.boundingSphere;
    this.smooth.set(g, sg);
    return sg;
  }
}

/** For screenshots and checks: where to stand to reach a hotspot (default: the nearest walkable
 *  cell 0.8 m from it toward `from`). */
export function standPoint(h: Hotspot, sim: SimulationEngine, from: { x: number; z: number }): { x: number; z: number } {
  if (h.def.stand) return { x: h.def.stand[0], z: h.def.stand[1] };
  const cx = h.centre.x, cz = h.centre.z;
  const dx = from.x - cx, dz = from.z - cz, l = Math.hypot(dx, dz) || 1;
  const x = cx + (dx / l) * 0.8, z = cz + (dz / l) * 0.8;
  const cell = sim.nav.nearestFree(x, z, 4);
  return cell >= 0 ? { x: sim.nav.cx(cell), z: sim.nav.cz(cell) } : { x, z };
}
