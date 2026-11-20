import * as THREE from 'three';

/**
 * Pictures of the items from their own models (items.glb, build_assets.py build_items): the
 * satchel's turning view of the selected item, and the icons (satchel tiles, the cursor, the
 * flight to the satchel), rendered on demand and cached as data URLs.
 *
 * Its own small WebGL renderer and scene, made the first time a picture is wanted (the
 * satchel opened, something picked up): the town's renderer is left alone (no render target
 * swaps in its frame, no layers, nothing added to its scene), and nothing exists until then.
 * The materials are plain copies of the town's (colour, texture, roughness, metalness):
 * those carry the town's shader patches (lit windows, batches). Icons are drawn at twice their
 * size into a render target and scaled down (cheap antialiasing), like the portraits; done at
 * runtime rather than baked by Blender so they are the same models, materials and textures as
 * in the town, and nothing has to be rebuilt when an item changes.
 */
const ICON = 128;
const VIEW_TURN = 0.55; // radians per second
const TILT = -0.35;     // flat things (letters, coins) are tipped toward the camera

export class ItemViews {
  readonly canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer | null = null;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(26, 1, 0.01, 50);
  private holder = new THREE.Group();
  private objects = new Map<string, THREE.Object3D>();
  private icons = new Map<string, string>();
  private rt: THREE.WebGLRenderTarget | null = null;
  private buf = new Uint8Array(ICON * 2 * ICON * 2 * 4);
  private viewing: string | null = null;
  private angle = 0.6;
  private size = 0;
  private models: Map<string, THREE.Object3D>;

  constructor(models: Map<string, THREE.Object3D>) {
    this.models = models;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'satchel-view';
    this.scene.add(this.holder);
    const hemi = new THREE.HemisphereLight(0xfff2dc, 0x3a2e22, 1.4);
    const key = new THREE.DirectionalLight(0xffffff, 2.4);
    key.position.set(1.5, 3, 2);
    const rim = new THREE.DirectionalLight(0xbcd0ff, 0.8);
    rim.position.set(-2, 1.5, -2);
    this.scene.add(hemi, key, rim);
  }

  /** Icons drawn so far (checks). */
  get iconCount(): number { return this.icons.size; }
  get created(): boolean { return !!this.renderer; }

  private gl(): THREE.WebGLRenderer {
    if (!this.renderer) {
      const r = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true, preserveDrawingBuffer: false });
      r.setClearColor(0x000000, 0);
      r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer = r;
    }
    return this.renderer;
  }

  /** The item's model, centred on the origin with plain materials (cached). */
  private object(id: string): THREE.Object3D | null {
    const hit = this.objects.get(id);
    if (hit) return hit;
    const tmpl = this.models.get(`item_${id}`);
    if (!tmpl) return null;
    const o = tmpl.clone(true);
    o.traverse((n) => {
      const m = n as THREE.Mesh;
      if (!m.isMesh) return;
      const s = m.material as THREE.MeshStandardMaterial;
      m.material = new THREE.MeshStandardMaterial({
        color: s.color, map: s.map ?? null, roughness: s.roughness ?? 0.8, metalness: s.metalness ?? 0,
        name: s.name,
      });
    });
    const box = new THREE.Box3().setFromObject(o);
    const size = box.getSize(new THREE.Vector3());
    const pivot = new THREE.Group();
    const flat = size.y < 0.3 * Math.max(size.x, size.z);
    o.position.sub(box.getCenter(new THREE.Vector3()));
    const tilt = new THREE.Group();
    tilt.add(o);
    if (flat) tilt.rotation.x = TILT;
    pivot.add(tilt);
    pivot.userData.radius = Math.max(0.02, size.length() * 0.5);
    this.objects.set(id, pivot);
    return pivot;
  }

  /** Frame `obj` (radius r) for a square picture, from above at three-quarters; `fill` < 1
   *  comes closer (icons: the bounding sphere leaves flat things small). */
  private frame(r: number, fill = 1): void {
    const d = r / Math.sin(THREE.MathUtils.degToRad(this.camera.fov * 0.5)) * 1.08 * fill;
    this.camera.position.set(0, d * 0.55, d * 0.84);
    this.camera.near = d * 0.05;
    this.camera.far = d * 4;
    this.camera.aspect = 1;
    this.camera.lookAt(0, 0, 0);
    this.camera.updateProjectionMatrix();
  }

  private show(id: string, angle: number, fill = 1): boolean {
    const o = this.object(id);
    if (!o) return false;
    this.holder.clear();
    this.holder.add(o);
    o.rotation.y = angle;
    this.frame(o.userData.radius as number, fill);
    return true;
  }

  /** The item's icon (a PNG data URL, ICON px square), drawn the first time it is asked for. */
  icon(id: string): string | null {
    const hit = this.icons.get(id);
    if (hit) return hit;
    const r = this.gl();
    if (!this.show(id, 0.7, 0.78)) return null;
    const n = ICON * 2;
    if (!this.rt) {
      this.rt = new THREE.WebGLRenderTarget(n, n, { type: THREE.UnsignedByteType, depthBuffer: true });
      this.rt.texture.colorSpace = THREE.SRGBColorSpace;
    }
    r.setRenderTarget(this.rt);
    r.setClearColor(0x000000, 0);
    r.clear();
    r.render(this.scene, this.camera);
    r.setRenderTarget(null);
    r.readRenderTargetPixels(this.rt, 0, 0, n, n, this.buf);
    const big = document.createElement('canvas');
    big.width = big.height = n;
    const g = big.getContext('2d')!;
    const img = g.createImageData(n, n);
    for (let y = 0; y < n; y++) {
      const src = (n - 1 - y) * n * 4;
      img.data.set(this.buf.subarray(src, src + n * 4), y * n * 4);
    }
    g.putImageData(img, 0, 0);
    const out = document.createElement('canvas');
    out.width = out.height = ICON;
    const o = out.getContext('2d')!;
    o.imageSmoothingQuality = 'high';
    o.drawImage(big, 0, 0, ICON, ICON);
    const url = out.toDataURL('image/png');
    this.icons.set(id, url);
    if (this.viewing) this.show(this.viewing, this.angle);
    return url;
  }

  /** Turn this item in the view canvas (null: stop drawing). */
  view(id: string | null): void {
    if (id !== this.viewing) this.angle = 0.6;
    this.viewing = id;
    if (id) { this.gl(); this.show(id, this.angle); }
  }

  get viewingId(): string | null { return this.viewing; }

  /** Per frame while the satchel is open: turn and draw the viewed item. */
  update(dt: number): void {
    const id = this.viewing;
    if (!id || !this.renderer) return;
    const w = Math.round(this.canvas.clientWidth);
    if (w <= 0) return;
    if (w !== this.size) {
      this.size = w;
      this.renderer.setSize(w, w, false);
    }
    this.angle += dt * VIEW_TURN;
    const o = this.holder.children[0];
    if (!o) return;
    o.rotation.y = this.angle;
    this.renderer.render(this.scene, this.camera);
  }
}
