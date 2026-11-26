import * as THREE from 'three';

/**
 * A soft ring lying on the ground: under Jan, so the player finds him at any zoom by day or
 * night, and where he is walking to. Pale gold with a thin dark rim (reads on dirt, grass and
 * pale paving alike), unlit, drawn over the ground (see `depth` for what stands in front). Its
 * size grows with the zoom so it stays about the same on screen when far out. One draw call
 * each, no overlay canvas.
 */
export class GroundRing {
  readonly mesh: THREE.Mesh;
  private mat: THREE.MeshBasicMaterial;

  /** `fill`: alpha of the soft inside (0 = a bare ring); `band`: inner/outer edge of the ring
   *  (fractions of the radius). */
  /** `depth`: depth-tested, nudged toward the camera (polygonOffset) so it wins over the ground
   *  it lies on but not over the figure standing in it (Jan's long robe hem was washed out by a
   *  ring drawn over everything, M7 review); it still shows through ghosted walls, whose dither
   *  discards. Without it (the walk target) it is drawn over whatever stands in front. */
  constructor(scene: THREE.Scene, opts: { fill: number; band: [number, number]; name: string; depth?: boolean }) {
    const size = 128;
    const cv = document.createElement('canvas');
    cv.width = cv.height = size;
    const g = cv.getContext('2d')!;
    const r = size / 2;
    const [a, b] = opts.band;
    const grad = g.createRadialGradient(r, r, 0, r, r, r);
    grad.addColorStop(0.0, `rgba(255, 236, 186, ${opts.fill * 0.6})`);
    grad.addColorStop(Math.max(0, a - 0.12), `rgba(255, 236, 186, ${opts.fill})`);
    grad.addColorStop(a, 'rgba(255, 232, 170, 0.9)');
    grad.addColorStop(b, 'rgba(255, 226, 160, 0.9)');
    grad.addColorStop(Math.min(1, b + 0.06), 'rgba(36, 24, 12, 0.6)');
    grad.addColorStop(1.0, 'rgba(36, 24, 12, 0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.mat = new THREE.MeshBasicMaterial({
      map: tex, transparent: true, depthWrite: false, depthTest: !!opts.depth, toneMapped: false, fog: false,
      polygonOffset: !!opts.depth, polygonOffsetFactor: -1, polygonOffsetUnits: -4,
    });
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.rotateX(-Math.PI / 2);
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.name = opts.name;
    this.mesh.renderOrder = 5;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  /** Show at (x, y, z), `metres` across at zoom 40 (scaled with the zoom beyond), or hide (null). */
  set(p: { x: number; y: number; z: number } | null, zoom: number, metres: number, opacity = 0.9): void {
    this.mesh.visible = !!p;
    if (!p) return;
    const d = metres * Math.max(0.75, zoom / 40);
    this.mesh.scale.set(d, 1, d);
    this.mesh.position.set(p.x, p.y + 0.04, p.z);
    this.mat.opacity = opacity;
  }
}
