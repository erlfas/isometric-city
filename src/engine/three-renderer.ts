import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { CityPlan, Citizen, River } from '../types';
import { riverBand, riverFrames, type RiverFrame, type XZ } from './river-course';
import { RiverWater } from './river';
import { TextureLibrary } from './texture-library';
import { CitizenCrowd, PORTRAIT_LAYER } from './citizen-crowd';
import { DoorLeaves, nightFactor } from './door-leaves';
import { ChimneySmoke } from './chimney-smoke';
import { Wind } from './wind';
import type { Building, Door } from './building-anchors';
import { Cutaway, type CutTarget } from './cutaway';
import { InteriorProps, roomAt, roomCentre } from './interiors';
import { parcelHash, parcelKind } from './parcel-kind';
import { SHADOW_LAYER, StaticBatches, type PlacedModel, type PlacedPart, type Placement, type Tint } from './static-batches';
import { MillWheels, SHADOWLESS, paintPaths, vegetationTint } from './riverside';
import { IndustryMachines } from './industry';
import { EDGE_MASK_PX, GROUND_HALF, SKIRT, WorldEdge, extendRiver } from './world-edge';

const _gvDir = new THREE.Vector3();
const _gvP = new THREE.Vector3();
const _sx = new THREE.Vector3();
const _sy = new THREE.Vector3();
const _sz = new THREE.Vector3();
const _basis = new THREE.Matrix4();
const _viewProj = new THREE.Matrix4();
const _viewFrustum = new THREE.Frustum();
const SCREEN_CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;
/** Shadow fit: the lowest ground a shadow falls on (m), and the acne bias in metres. */
const SHADOW_LOW = -1;
/** ...and the least height the box reaches up to: people, smoke, door leaves on open ground. */
const SHADOW_MIN_TOP = 4;
const SHADOW_BIAS_M = 0.117;
/** Beyond this zoom a mill wheel's shadow is a few pixels: it stays as drawn last. */
const MILL_SHADOW_ZOOM = 60;
/** Round a shadow-box side up to the next of four steps per doubling, so the texel size
 *  changes in steps while zooming instead of every frame. */
const quantSize = (m: number) => 2 ** (Math.ceil(Math.log2(Math.max(m, 1)) * 4) / 4);

const UP = new THREE.Vector3(0, 1, 0);
const hsl = { h: 0, s: 0, l: 0 };

/** Per-building colour multiplier for an untextured material (limewash, timber, roof, brick
 *  shades vary by building); null for materials that don't vary. r1..r3 in [-1, 1]. */
function jitterTint(mat: THREE.MeshStandardMaterial, r1: number, r2: number, r3: number): THREE.Color | null {
  const name = mat.name || '';
  const c = mat.color.clone();
  c.getHSL(hsl);
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
  if (name.includes('RoofTileRed')) {
    // Pantiles: shift between warm terracotta orange and deep burnt tile red
    c.setHSL(hsl.h + r1 * 0.025, clamp(hsl.s + r2 * 0.08, 0.2, 1), clamp(hsl.l + r3 * 0.06, 0.12, 0.65));
  } else if (name.includes('RoofThatch')) {
    // Thatch: golden dry straw vs weathered grey-brown thatch
    c.setHSL(hsl.h + r1 * 0.02, clamp(hsl.s + r2 * 0.07, 0.15, 1), clamp(hsl.l + r3 * 0.06, 0.2, 0.68));
  } else if (name.includes('RoofShingle')) {
    // Wood shingle: grey weathered vs tar-treated
    c.setHSL(hsl.h, hsl.s, clamp(hsl.l + r1 * 0.06, 0.15, 0.55));
  } else if (name.includes('Plaster')) {
    // Limewash: warm chalk vs fresh white
    c.setHSL(hsl.h + r1 * 0.012, hsl.s, clamp(hsl.l + r2 * 0.04, 0.72, 0.96));
  } else if (name.includes('Timber')) {
    // Oak timber: linseed/pitch treated vs weathered
    c.setHSL(hsl.h, hsl.s, clamp(hsl.l + r1 * 0.04, 0.08, 0.42));
  } else if (name.includes('Brick')) {
    // Brick masonry kiln batches
    c.setHSL(hsl.h + r1 * 0.02, clamp(hsl.s + r2 * 0.05, 0.2, 0.9), clamp(hsl.l + r3 * 0.04, 0.15, 0.55));
  } else {
    return null;
  }
  // instanceColor multiplies the material colour: tint = jittered / base, per channel.
  const base = mat.color;
  return new THREE.Color(base.r > 1e-4 ? c.r / base.r : 1, base.g > 1e-4 ? c.g / base.g : 1, base.b > 1e-4 ? c.b / base.b : 1);
}

interface LightPreset {
  sun: number; sunI: number;          // directional key light
  sky: number; ground: number; hemiI: number; // hemisphere fill (sky above, ground bounce below)
  amb: number; ambI: number;          // small flat ambient
  bg: number;                         // clear colour
}

/**
 * Lighting presets (concept_art/medieval_isometric_art_style_guide.md, section 3).
 *
 * three.js lights are physical here: diffuse = albedo / PI * irradiance. For noon:
 *   fill on a vertical wall F = hemiI * (sky + ground) / 2 + ambI       ~= 1.55
 *   sun on the lit wall face   = sunI * cos(theta); the view-locked sun
 *   (updateCameraTransform: 45 deg up, 15 deg past screen-left) gives cos ~= 0.35 ~= 1.25
 * so a sunlit wall shows its texture near its painted value ((F + sun) / PI ~= 0.9) and
 * the shaded side sits at F / (F + sun) ~= 0.55 - the guide's 45-55%. Most fill comes
 * from the hemisphere (directional: tops lighter than undersides); flat ambient is
 * kept low because it washes out texture contrast.
 */
const LIGHT_PRESETS: Record<'dawn' | 'noon' | 'dusk' | 'night', LightPreset> = {
  dawn: { sun: 0xffb07a, sunI: 2.5, sky: 0xffd9b8, ground: 0x5a4a40, hemiI: 1.9, amb: 0x5c4238, ambI: 0.3, bg: 0x735348 },
  noon: { sun: 0xfff8e7, sunI: 3.6, sky: 0xfff4e2, ground: 0x6b6250, hemiI: 2.35, amb: 0xdde3ea, ambI: 0.3, bg: 0x3a4f63 },
  dusk: { sun: 0xff8a55, sunI: 2.3, sky: 0xe9b39a, ground: 0x4a3a40, hemiI: 1.6, amb: 0x382c44, ambI: 0.3, bg: 0x483244 },
  night: { sun: 0x6f8fc4, sunI: 0.9, sky: 0x40507a, ground: 0x15161e, hemiI: 0.9, amb: 0x181e28, ambI: 0.3, bg: 0x0a1018 },
};

/** Debug lineup: metres between neighbours, citizens per row, metres between rows (back rows
 *  stand clear of the front row's heads on screen). debug-hooks frames the block from these. */
/** The player's zoom range (the wheel, pinch; a save's zoom must lie in it). */
export const ZOOM_MIN = 8, ZOOM_MAX = 90;
export const LINEUP_STEP = 1.1;
export const LINEUP_ROW = 6; // wider rows run behind the walls around debug-hooks' LINEUP_SPOT
export const LINEUP_ROW_GAP = 3.5;

/** Cutaway: walls kept up to this height above the floor of the entered storey (m). */
const CUT_STOREY = 2.2;
/** Seconds a pan away from the focus citizen holds before the camera goes back. */
const PAN_HOLD = 3;
/** How far a building between the camera and the followed citizen fades (1 = gone). */
const OCCLUDER_FADE = 0.85;
/** A town gate within this many metres of the focus citizen is never ghosted. */
const GATE_SOLID = 30;
/** Standing under a building (an arcade): what is more than this above his feet is cut away (m). */
const UNDER_CUT = 2.4;
/** ...and so is it when he stands this close to its edge (m): in front of an arcade. */
const UNDER_NEAR = 1.2;
/** Lit window glass at night (linear emissive, times nightFactor). */
const WINDOW_GLOW = new THREE.Color(1.0, 0.55, 0.22).multiplyScalar(1.3);
const FIRE_GLOW = new THREE.Color(1.0, 0.42, 0.1).multiplyScalar(1.6);
/** Glowing parts (window glass, fire) per placement index. */
type GlowParts = Map<number, { mesh: THREE.BatchedMesh; id: number; tint: THREE.Color }[]>;

export class ThreeIsometricRenderer {
  public scene: THREE.Scene;
  public camera: THREE.OrthographicCamera;
  public renderer: THREE.WebGLRenderer;
  private canvas: HTMLCanvasElement;

  // Camera navigation & isometric projection
  public targetPos = new THREE.Vector3(0, 0, 0);
  public currentPos = new THREE.Vector3(0, 0, 0);
  public zoom: number = 65.0; // World units visible (spacious city view)
  public targetZoom: number = 65.0;
  public rotationQuadrant: number = 0; // 0=SW, 1=NW, 2=NE, 3=SE
  public currentRotationAngle: number = 0;
  public targetRotationAngle: number = 0;

  // Lighting
  private dirLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private ambientLight: THREE.AmbientLight;

  // Loaded GLTF model templates
  public models: Map<string, THREE.Group> = new Map();
  public isLoaded: boolean = false;
  public textures = new TextureLibrary();

  private groundPlane: THREE.Mesh;
  private crowd: CitizenCrowd;
  private doorLeaves: DoorLeaves;
  private smoke: ChimneySmoke;
  /** The Bystrzyca's flowing water, flotsam, fish and ripples (river.ts); null without a river. */
  public river: RiverWater | null = null;
  private riverView = [0, 0, 0, 0];
  /** Meadow, forest canopy and the river past the ground plane (world-edge.ts). */
  private edge: WorldEdge | null = null;
  /** Watermill wheels, races and white water (riverside.ts); null without a mill. */
  public mills: MillWheels | null = null;
  public industry: IndustryMachines | null = null;
  /** Buildings, walls, stalls, trees: instanced per chunk (static-batches.ts). */
  private statics = new StaticBatches();
  private cutaway: Cutaway;
  /** Sway of tree crowns, bushes and reeds (wind.ts); __lublin.wind. */
  public readonly wind = new Wind();
  private cutTargets = new Map<number, CutTarget>();
  private cutRay = new THREE.Ray();
  private cutHit = new THREE.Vector3();
  /** under(): the last answer per placement, for the point it was asked at (rounded). */
  private underCache = new Map<number, { key: number; under: boolean }>();
  private underCaster = new THREE.Raycaster();
  private underMesh = new THREE.Mesh(undefined, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  private underHits: THREE.Intersection[] = [];
  /** Building looked into by hand (tap, debug hash `cutaway=`); cut away like a followed citizen's. */
  public peek: Building | null = null;
  /** Storey of the peeked building to look at (0 = ground floor). */
  public peekStorey = 0;
  /** Walls of the room being looked into stop here (world y); Infinity when none. */
  public cutY = Infinity;
  private interiorProps: InteriorProps | null = null;
  private byIndex = new Map<number, Building>();
  private cutV = new THREE.Vector3();
  // Lit windows: glass parts per placement, which are lit now, the glass materials' night level.
  private glass = new Map<number, { mesh: THREE.BatchedMesh; id: number; tint: THREE.Color }[]>();
  private litNow = new Set<number>();
  private fire = new Map<number, { mesh: THREE.BatchedMesh; id: number; tint: THREE.Color }[]>();
  private fireNow = new Set<number>();
  private uFire = { value: 0.35 };
  private uNight = { value: 0 };
  private glow4 = new THREE.Vector4();

  // Speech bubbles data
  public activeBubbles: { id: string; text: string; x: number; y: number; z: number; timer: number }[] = [];
  public hoveredCitizen: Citizen | null = null;
  /** Debug only (hash `follow=`): the camera follows this citizen instead of the focus. */
  public followingCitizen: Citizen | null = null;
  /** The camera stays centred on this citizen (the player's), cutaway keyed on them. A
   *  pan (panBy) shifts the view for PAN_HOLD s or until they move; jumpTo / snapTo free the
   *  camera (debug views) until recentre(). */
  public focusCitizen: Citizen | null = null;
  /** Where the view is held this frame instead of easing to the target (the story game's
   *  conversation framing, src/game/conversation.ts, sets it every frame): look-at point on
   *  the ground and zoom. Null = normal. */
  public cameraOverride: { x: number; z: number; zoom: number } | null = null;
  /** Riding (src/game/riding.ts, eased there): the view zoomed out by this factor and pulled
   *  this far ahead of the focus (world x, z). 1 and 0 on foot. */
  public rideZoom = 1;
  public rideLead = { x: 0, z: 0 };
  /** Riding: a town gate between the camera and Jan ghosts like any building (on foot one he
   *  is at stays solid, updateCutaway). */
  public ghostGates = false;
  private free = false;
  private panOffset = new THREE.Vector3();
  private panHold = 0;

  // Raycasting for touch & click picking
  private raycaster = new THREE.Raycaster();
  private groundPlaneMath = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private ndcVec = new THREE.Vector2();

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x4a6572); // Medieval daylight sky
    this.crowd = new CitizenCrowd(this.scene);
    this.doorLeaves = new DoorLeaves(this.scene, this.textures);
    this.smoke = new ChimneySmoke(this.scene);
    this.cutaway = new Cutaway(this.scene, this.statics);

    // Orthographic Isometric Camera
    const aspect = canvas.clientWidth / canvas.clientHeight || 16 / 9;
    this.camera = new THREE.OrthographicCamera(
      -this.zoom * aspect * 0.5,
      this.zoom * aspect * 0.5,
      this.zoom * 0.5,
      -this.zoom * 0.5,
      -500,
      1000
    );

    // Renderer setup with shadows
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance'
    });
    this.renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
    
    // Dynamic mobile DPR clamping to prevent mobile GPU thermal throttling
    const isMobile = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0) || window.innerWidth < 768;
    const maxDpr = isMobile ? 1.5 : 2.0;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    this.renderer.shadowMap.enabled = true;
    // Crisp shadows per the style guide (PCFSoft is removed in this three.js and fell back anyway).
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    // Linear: the light rig (LIGHT_PRESETS) is balanced so lit walls show textures near
    // their painted value, so no curve is needed. ACES desaturated brick toward grey-pink;
    // Neutral's black-level offset crushed the blue channel of dark brick (measured).
    this.renderer.toneMapping = THREE.LinearToneMapping;
    this.renderer.toneMappingExposure = 1.0;

    // Mobile WebGL context preservation
    this.canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      console.warn('[WebGL] Context lost on mobile device.');
    });
    this.canvas.addEventListener('webglcontextrestored', () => {
      console.info('[WebGL] Context restored.');
      this.shadowDirty = true;
      this.render();
    });

    // Atmospheric lighting (values come from LIGHT_PRESETS via updateDayNightLighting)
    this.hemiLight = new THREE.HemisphereLight();
    this.scene.add(this.hemiLight);

    this.ambientLight = new THREE.AmbientLight();
    this.scene.add(this.ambientLight);

    // Directional sunlight casting crisp isometric diagonal shadows
    this.shadowResMax = isMobile ? 1024 : 4096;
    this.dirLight = new THREE.DirectionalLight();
    this.dirLight.position.set(-80, 130, -70);
    this.dirLight.castShadow = true;
    this.dirLight.shadow.mapSize.set(this.shadowResMax, this.shadowResMax);
    // The shadow camera's box is fitted to the view every frame (fitShadow), and the map is
    // redrawn only when that box or a shadow caster changed (render).
    this.renderer.shadowMap.autoUpdate = false;
    this.dirLight.shadow.camera.layers.enable(SHADOW_LAYER); // the scenery's shadow casters
    this.scene.add(this.dirLight);
    this.scene.add(this.dirLight.target);
    this.applyLightPreset(LIGHT_PRESETS.noon);

    // Create ground terrain with cobblestone / dirt textures
    this.groundPlane = this.createGroundTerrain();
    this.scene.add(this.groundPlane);

    this.updateCameraTransform();
  }

  private groundCanvas!: HTMLCanvasElement;
  private groundTex!: THREE.CanvasTexture;

  private createGroundTerrain(): THREE.Mesh {
    this.groundCanvas = document.createElement('canvas');
    this.groundCanvas.width = 2048;
    this.groundCanvas.height = 2048;
    const ctx = this.groundCanvas.getContext('2d')!;

    // The canvas is a SPLAT MASK once textures load (applyGroundTextures):
    //   R = cobblestone weight, B = dirt weight, G = large-scale tone (0.5 = neutral).
    // Until then it is shown directly as the ground colour, so it must also look sane.
    ctx.fillStyle = 'rgb(0,128,0)';
    ctx.fillRect(0, 0, 2048, 2048);

    // Large-scale tone variation: breaks up texture repetition across the meadow. The blobs
    // are drawn sharp on a scratch canvas and blurred onto the mask in ONE pass. Filling each
    // of them with ctx.filter set runs a full blur per fill: fine on a GPU-backed 2D canvas,
    // but where the browser draws 2D canvases in software (seen in Edge) it froze the page
    // for three minutes at start-up.
    const blobs = document.createElement('canvas');
    blobs.width = 2048;
    blobs.height = 2048;
    const bctx = blobs.getContext('2d')!;
    for (let i = 0; i < 4000; i++) {
      const rx = Math.random() * 2048;
      const ry = Math.random() * 2048;
      const r = Math.random() * 14 + 6;
      bctx.fillStyle = Math.random() < 0.5 ? 'rgb(0,104,0)' : 'rgb(0,152,0)';
      bctx.beginPath();
      bctx.arc(rx, ry, r, 0, Math.PI * 2);
      bctx.fill();
    }
    ctx.filter = 'blur(6px)';
    ctx.drawImage(blobs, 0, 0);
    ctx.filter = 'none';

    this.groundTex = new THREE.CanvasTexture(this.groundCanvas);
    this.groundTex.wrapS = THREE.ClampToEdgeWrapping;
    this.groundTex.wrapT = THREE.ClampToEdgeWrapping;

    const geo = new THREE.PlaneGeometry(700, 550, 32, 32);
    const mat = new THREE.MeshStandardMaterial({
      map: this.groundTex,
      roughness: 0.92,
      metalness: 0.04
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = 0;
    mesh.receiveShadow = true;

    return mesh;
  }

  /**
   * Turn the ground into a texture splat: tiled grass / dirt / cobblestone in world
   * metres, blended by the canvas mask (R cobble, B dirt, G large-scale tone).
   */
  private applyGroundTextures(mat = this.groundPlane.material as THREE.MeshStandardMaterial): void {
    const grass = this.textures.getAlbedo('grass');
    const dirt = this.textures.getAlbedo('dirt_road');
    const cobble = this.textures.getAlbedo('cobblestone');
    if (!grass || !dirt || !cobble) {
      // Flat colours: the canvas is a splat mask (pure R/G/B), so show a plain meadow instead.
      mat.map = null;
      mat.color.set(0x475d2e);
      mat.needsUpdate = true;
      return;
    }
    const tile = (id: string) => (this.textures.getTile(id) ?? [4, 4])[0];

    mat.customProgramCacheKey = () => 'ground-splat-v1';
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.groundGrass = { value: grass };
      shader.uniforms.groundDirt = { value: dirt };
      shader.uniforms.groundCobble = { value: cobble };
      shader.uniforms.groundTiles = { value: new THREE.Vector3(tile('grass'), tile('dirt_road'), tile('cobblestone')) };

      shader.vertexShader = 'varying vec2 vGroundXZ;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n  vGroundXZ = (modelMatrix * vec4(transformed, 1.0)).xz;'
      );
      shader.fragmentShader =
        'varying vec2 vGroundXZ;\nuniform sampler2D groundGrass;\nuniform sampler2D groundDirt;\n' +
        'uniform sampler2D groundCobble;\nuniform vec3 groundTiles;\n' +
        shader.fragmentShader.replace(
          '#include <map_fragment>',
          `
  vec4 gMask = texture2D( map, vMapUv );
  vec3 gGrass = texture2D( groundGrass, vGroundXZ / groundTiles.x ).rgb;
  // second, rotated and larger grass sample hides the 6 m repeat at city zoom
  vec2 gRot = mat2( 0.8, -0.6, 0.6, 0.8 ) * vGroundXZ / ( groundTiles.x * 3.7 );
  gGrass = mix( gGrass, texture2D( groundGrass, gRot ).rgb, 0.35 );
  vec3 gDirt = texture2D( groundDirt, vGroundXZ / groundTiles.y ).rgb;
  vec3 gCobble = texture2D( groundCobble, vGroundXZ / groundTiles.z ).rgb;
  float wCobble = gMask.r;
  float wDirt = gMask.b * ( 1.0 - wCobble );
  vec3 gCol = mix( mix( gGrass, gDirt, wDirt ), gCobble, wCobble );
  gCol *= 0.78 + 0.44 * gMask.g;
  diffuseColor.rgb *= gCol;
`
        );
    };
    mat.needsUpdate = true;
  }

  private updateGroundWithPlan(plan: CityPlan): void {
    if (!this.groundCanvas || !this.groundTex) return;
    const ctx = this.groundCanvas.getContext('2d')!;

    // Coordinate mapping: World (-350..350, -275..275) to Canvas (0..2048, 0..2048)
    const toCanvasX = (wx: number) => ((wx + 350) / 700) * 2048;
    const toCanvasY = (wz: number) => ((wz + 275) / 550) * 2048;

    // Splat-mask painting: each layer ADDS to its own channel ('lighter'), so cobble (R),
    // dirt (B) and tone (G) stay independent. Blur gives soft, painterly transitions.
    ctx.globalCompositeOperation = 'lighter';

    // 1. Lublin Promontory Old Town loess plateau: trodden earth showing through grass
    if (plan.defense && plan.defense.perimeterPoints.length > 0) {
      ctx.save();
      ctx.filter = 'blur(10px)';
      ctx.fillStyle = 'rgb(0,0,110)';
      ctx.beginPath();
      const first = plan.defense.perimeterPoints[0];
      ctx.moveTo(toCanvasX(first.x), toCanvasY(first.z));
      for (let i = 1; i < plan.defense.perimeterPoints.length; i++) {
        const pt = plan.defense.perimeterPoints[i];
        ctx.lineTo(toCanvasX(pt.x), toCanvasY(pt.z));
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // 2. Castle Hill bailey plateau
    ctx.save();
    ctx.filter = 'blur(10px)';
    ctx.fillStyle = 'rgb(0,0,110)';
    ctx.beginPath();
    ctx.ellipse(toCanvasX(275), toCanvasY(90), 160, 130, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 3. Czechówka valley north of the walls: lusher, darker meadow (tone down)
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.filter = 'blur(12px)';
    ctx.strokeStyle = 'rgb(0,90,0)';
    ctx.lineWidth = 45;
    ctx.beginPath();
    ctx.moveTo(toCanvasX(-340), toCanvasY(45));
    ctx.quadraticCurveTo(toCanvasX(-100), toCanvasY(55), toCanvasX(210), toCanvasY(35));
    ctx.stroke();
    ctx.restore();

    // 3b. The Bystrzyca's banks
    const course = plan.river && plan.river.points.length > 1 ? extendRiver(plan.river) : null;
    if (plan.river && course) {
      this.paintRiverBanks(ctx, plan.river);
      if (!this.river) {
        this.river = new RiverWater(this.scene, course);
        if (this.activePreset) this.river.setLight(this.activePreset);
      }
    }
    // The world past the ground plane: meadow, the forest's canopy, the river running on.
    if (!this.edge) {
      this.edge = new WorldEdge(this.scene, course, this.textures.getAlbedo('leaf_canopy'));
      const ectx = this.edge.mask.getContext('2d')!;
      if (course) this.paintRiverBanks(ectx, course, [GROUND_HALF[0] + SKIRT, GROUND_HALF[1] + SKIRT], EDGE_MASK_PX);
      this.edge.maskTex.needsUpdate = true;
      this.applyGroundTextures(this.edge.ground.material as THREE.MeshStandardMaterial);
    }

    // 3c. Footpaths to the footbridge and the mill, forest rides, the mill race's banks
    paintPaths(ctx, plan);

    // 4. Street network: dirt verges with a cobbled carriageway
    if (plan.streetNetwork && plan.streetNetwork.nodes && plan.streetNetwork.edges) {
      const nodeMap = new Map<string, { x: number; z: number }>();
      plan.streetNetwork.nodes.forEach(n => nodeMap.set(n.id, { x: n.x, z: n.z }));

      // Outer wide road border (dirt)
      ctx.save();
      ctx.filter = 'blur(3px)';
      ctx.strokeStyle = 'rgb(0,0,255)';
      ctx.lineWidth = 26;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      plan.streetNetwork.edges.forEach(([idA, idB]) => {
        const a = nodeMap.get(idA);
        const b = nodeMap.get(idB);
        if (a && b) {
          ctx.moveTo(toCanvasX(a.x), toCanvasY(a.z));
          ctx.lineTo(toCanvasX(b.x), toCanvasY(b.z));
        }
      });
      ctx.stroke();

      // Inner cobblestone street track
      ctx.filter = 'blur(2px)';
      ctx.strokeStyle = 'rgb(255,0,0)';
      ctx.lineWidth = 18;
      ctx.stroke();
      ctx.restore();
    }

    // 5. Rynek (Market Square): fully cobbled plaza
    const rx1 = toCanvasX(-42);
    const rz1 = toCanvasY(-32);
    const rx2 = toCanvasX(42);
    const rz2 = toCanvasY(32);

    ctx.save();
    ctx.filter = 'blur(2px)';
    ctx.fillStyle = 'rgb(255,0,0)';
    ctx.fillRect(rx1, rz1, rx2 - rx1, rz2 - rz1);
    ctx.restore();

    ctx.globalCompositeOperation = 'source-over';
    this.groundTex.needsUpdate = true;
  }

  /**
   * River banks in the splat mask, drawn over the meadow (source-over, so the tone can go
   * down): lush dark meadow ~20 m either side, wet dark earth at the water's edge, plain
   * dirt under the water (no green through the shallows) and pale gravel bars on the inside
   * of the bends. Polygons are in world metres (the transform maps them onto the canvas).
   */
  private paintRiverBanks(ctx: CanvasRenderingContext2D, river: River, ext: readonly [number, number] = GROUND_HALF, size = 2048): void {
    const frames = riverFrames(river);
    const half = (f: RiverFrame) => f.w * 0.5;
    // Blur radii below are in px of the ground plane's mask; scale them to this canvas.
    const blurK = (size / (2 * ext[0])) / (2048 / (2 * GROUND_HALF[0]));
    const fill = (ring: XZ[], style: string, blurPx: number) => {
      blurPx = Math.max(1, Math.round(blurPx * blurK));
      ctx.filter = blurPx > 0 ? `blur(${blurPx}px)` : 'none';
      ctx.fillStyle = style;
      ctx.beginPath();
      ring.forEach((p, k) => (k ? ctx.lineTo(p.x, p.z) : ctx.moveTo(p.x, p.z)));
      ctx.closePath();
      ctx.fill('nonzero');
    };
    const both = (extra: (f: RiverFrame) => number) => riverBand(frames, (f) => -half(f) - extra(f), (f) => half(f) + extra(f));
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    // world (x -ext..ext, z -ext..ext) -> canvas size x size
    ctx.setTransform(size / (2 * ext[0]), 0, 0, size / (2 * ext[1]), size / 2, size / 2);
    // Lush meadow: wider and darker toward the water.
    fill(both(() => 22), 'rgba(0,78,0,0.6)', 22);
    fill(both(() => 10), 'rgba(0,56,0,0.6)', 12);
    // Wet trodden earth along the edge (more of it on the outside of bends, where the bank is cut).
    fill(riverBand(frames, (f) => -half(f) - 2.2 - Math.max(0, f.curv) * 60, (f) => half(f) + 2.2 + Math.max(0, -f.curv) * 60),
      'rgba(0,40,190,0.95)', 5);
    // Under the water: dirt only, dark.
    fill(both(() => -0.3), 'rgb(0,70,255)', 2);
    // Gravel / sand bars on the inside of bends: runs of points where the course turns.
    const strength = (f: RiverFrame) => Math.min(1, Math.max(0, (Math.abs(f.curv) - 0.012) / 0.02));
    for (let i = 0; i < frames.length; i++) {
      if (strength(frames[i]) <= 0) continue;
      const s = Math.sign(frames[i].curv);
      let j = i;
      while (j + 1 < frames.length && strength(frames[j + 1]) > 0 && Math.sign(frames[j + 1].curv) === s) j++;
      if (j - i >= 3) {
        // The course turns toward s * n, so the inside bank is the one at +s * half.
        const inner = (f: RiverFrame) => s * (half(f) - 2.5 * strength(f));
        const outer = (f: RiverFrame) => s * (half(f) + 8 * strength(f));
        fill(s > 0 ? riverBand(frames, inner, outer, i, j) : riverBand(frames, outer, inner, i, j), 'rgba(0,230,235,0.9)', 4);
      }
      i = j;
    }
    ctx.restore();
  }

  public async loadAllModels(): Promise<void> {
    const loader = new GLTFLoader();
    const modelNames = [
      'town_hall',
      'szmatruz',
      'market_stall_red_white',
      'market_stall_blue_white',
      'market_stall_yellow_white',
      'market_cart',
      'town_well',
      'house_timber_log',
      'house_half_timber',
      'house_patrician_brick',
      'shed_timber',
      'church_gothic',
      'castle_donjon',
      'curtain_wall',
      'curtain_tower',
      'tree_oak',
      'tree_oak_b', 'tree_oak_c', 'tree_alder', 'tree_alder_b', 'tree_hornbeam', 'tree_lime',
      'tree_willow', 'tree_willow_weeping', 'tree_birch', 'tree_birch_b', 'tree_pine', 'tree_pine_b',
      'bush_hazel', 'bush_hawthorn', 'fern_clump', 'reed_clump', 'rock_boulder', 'rock_boulder_b',
      'log_fallen',
      'house_baker',
      'house_brewer',
      'house_tanner',
      'house_potter',
      'house_weaver',
      'blacksmith_workshop',
      'watermill',
      'watermill_wheel',
      'footbridge',
      'windmill',
      'stone_quarry',
      'quarry_face', 'quarry_yard', 'masons_lodge', 'crane_wheel', 'crane_rope', 'crane_block',
      'bog_works', 'charcoal_clamp', 'bloomery', 'bloomery_bellows', 'forge_shed', 'smithy_hut',
      'stable_long', 'carriage_house', 'farrier_forge', 'paddock',
      'hitching_post', 'water_trough', 'hay_rack', 'dung_heap',
      'logging_camp',
      'river_harbor',
      'gate_krakow',
      'gate_grodzka',
      'monastery_cloister',
      'archery_yard',
      'interior_props',
      'items',
      'char_baker',
      'char_tanner',
      'char_carpenter',
      'char_blacksmith',
      'char_brewer',
      'char_potter',
      'char_weaver',
      'char_stonemason',
      'char_woodcutter',
      'char_quarryman',
      'char_collier',
      'char_groom',
      'char_friar',
      'char_guard',
      'char_merchant',
      'char_scribe',
      'char_farmer',
      'char_townswoman'
    ];

    try {
      await this.textures.load(this.renderer);
      this.applyGroundTextures();
    } catch (err) {
      // Flat colours still render; textures are an enhancement. The ground canvas is a
      // splat mask (pure R/G/B), so fall back to a plain meadow colour instead.
      console.warn('[ThreeRenderer] Texture library failed to load, using flat materials:', err);
      const gm = this.groundPlane.material as THREE.MeshStandardMaterial;
      gm.map = null;
      gm.color.set(0x475d2e);
      gm.needsUpdate = true;
    }

    console.log('[ThreeRenderer] Loading 45 Blender-authored GLB assets (buildings and characters)...');

    // Fetch and parse all of them at once (one after another took the sum of their round
    // trips); they are then set up in list order, so nothing depends on arrival order.
    const loaded = await Promise.allSettled(modelNames.map((name) => loader.loadAsync(`/models/${name}.glb`)));
    // Flat (untextured) materials: every GLB brings its own copy of GlassDark, IronWrought...
    // and the static batches are per material, so identical ones are shared across models.
    const shared = new Map<string, THREE.Material>();
    const share = (m: THREE.Material): THREE.Material => {
      const s = m as THREE.MeshStandardMaterial;
      if (!s.isMeshStandardMaterial || s.map || s.normalMap || s.emissiveMap || s.roughnessMap || s.metalnessMap
        || s.alphaMap || s.aoMap) return m;
      const key = [s.name, s.color.getHex(), s.emissive.getHex(), s.emissiveIntensity, s.roughness, s.metalness,
        s.side, s.transparent, s.opacity, s.alphaTest, s.vertexColors, s.flatShading].join('|');
      const got = shared.get(key);
      if (got) return got;
      shared.set(key, m);
      return m;
    };
    modelNames.forEach((name, k) => {
      const res = loaded[k];
      if (res.status === 'rejected') {
        console.warn(`[ThreeRenderer] Failed loading /models/${name}.glb:`, res.reason);
        return;
      }
      const gltf = res.value;
      gltf.scene.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          child.castShadow = !SHADOWLESS.has(name);
          child.receiveShadow = true;
        }
      });
      if (name.startsWith('char_')) this.crowd.addArchetype(name, gltf.scene);
      else {
        this.textures.applyToTemplate(gltf.scene);
        gltf.scene.traverse((child) => {
          const mesh = child as THREE.Mesh;
          if (mesh.isMesh && !Array.isArray(mesh.material)) mesh.material = share(mesh.material);
        });
        this.wind.prepare(name, gltf.scene);
      }
      gltf.scene.name = name; // clones keep it: findInstances() looks placed models up by name
      this.models.set(name, gltf.scene);
      // The story's items and hotspot props (build_assets.py build_items): one node per piece,
      // each its own template ("item_I5", "spot_desk"). Small: they cast no shadow (no shadow
      // caster mesh of their own), and share the town's materials, so their batches exist.
      if (name === 'items') {
        for (const node of [...gltf.scene.children]) {
          node.traverse((o) => { o.castShadow = false; });
          this.models.set(node.name, node as THREE.Group); // a Mesh when it has one material
        }
      }
    });

    this.isLoaded = true;
    console.log(`[ThreeRenderer] Successfully loaded ${this.models.size} 3D assets!`);
  }

  /**
   * `extras`: called once everything else is placed and before the batches are built, with a
   * function placing one more loaded model (name, position, heading, uniform scale) that
   * returns its placement index (-1 if the model is not loaded). The story game's items and
   * hotspot props are placed so (src/game/hotspots.ts): drawn in the batches, hidden and shown
   * with setPlacementVisible.
   */
  public populateCityScene(plan: CityPlan,
    extras?: (place: (name: string, x: number, y: number, z: number, rotY?: number, scale?: number) => number) => void): void {
    if (!this.isLoaded) return;

    // 0. Paint street networks and terrain matching historical topography
    this.updateGroundWithPlan(plan);

    // 1. Place Old Town Hall at Market Square center
    const m = (name: string) => this.models.get(name);
    this.put(m('town_hall'), 0, 0, 0);

    // 2. Place Szmatruz (Cloth Hall)
    this.put(m('szmatruz'), 22, 0, -18, Math.PI / 2);

    // 3. Place Municipal Well and Pillory in the square
    this.put(m('town_well'), -14, 0, 10);

    // 4. Place Collegiate Parish Church (Fara - Kościół św. Michała)
    this.put(m('church_gothic'), 130, 1.2, 20, Math.PI / 2);

    // 5. Place Castle Donjon Keep & Archery Training Yard on Castle Hill
    this.put(m('castle_donjon'), 275, 2.5, 75);
    this.put(m('archery_yard'), 245, 2.0, 95, Math.PI / 4);

    // 5b. Place Dominican Monastery & Cloister Garden in Friary Quarter
    this.put(m('monastery_cloister'), 70, 0.5, -60);

    // 6. Place Vibrant Royal Fair Market Stalls and Carts across Rynek
    const stallTypes = ['market_stall_red_white', 'market_stall_blue_white', 'market_stall_yellow_white'];
    const stallCoords = [
      { x: -16, z: -14, rot: 0 },
      { x: -10, z: -14, rot: 0 },
      { x: -4, z: -14, rot: 0 },
      { x: 10, z: -14, rot: 0 },
      { x: 16, z: -14, rot: 0 },
      { x: -16, z: 14, rot: Math.PI },
      { x: -10, z: 14, rot: Math.PI },
      { x: -4, z: 14, rot: Math.PI },
      { x: 10, z: 14, rot: Math.PI },
      { x: 16, z: 14, rot: Math.PI },
      { x: -22, z: -6, rot: Math.PI / 2 },
      { x: -22, z: 2, rot: Math.PI / 2 },
      { x: -22, z: 8, rot: Math.PI / 2 },
      { x: 26, z: -6, rot: -Math.PI / 2 },
      { x: 26, z: 2, rot: -Math.PI / 2 }
    ];

    stallCoords.forEach((coord, idx) => {
      this.put(m(stallTypes[idx % stallTypes.length]), coord.x, 0, coord.z, coord.rot);
    });

    // Market carts with spoked wheels
    const cartTemplate = this.models.get('market_cart');
    if (cartTemplate) {
      const cartPositions = [
        { x: -24, z: -18, rot: 0.4 },
        { x: 22, z: -26, rot: -0.6 },
        { x: -24, z: 16, rot: 1.2 },
        { x: 6, z: 18, rot: -0.8 },
        { x: -2, z: -20, rot: 1.8 }
      ];
      cartPositions.forEach(pos => this.put(cartTemplate, pos.x, 0, pos.z, pos.rot));
    }

    // 7. Build Defensive Curtain Wall and Towers around Perimeter
    const wallTemplate = this.models.get('curtain_wall');
    const towerTemplate = this.models.get('curtain_tower');
    const krakowGateTmpl = this.models.get('gate_krakow');
    const grodzkaGateTmpl = this.models.get('gate_grodzka');
    const perimeter = plan.defense.perimeterPoints;

    // Gate body half-extents in world X (road axis) and Z (wall axis): L/2 and W/2 of
    // build_krakow_gate / build_grodzka_gate in build_assets.py. Keep in sync.
    const GATE_HALF: Record<string, [number, number]> = {
      gate_krakow: [5.25, 5.0],
      gate_grodzka: [4.75, 4.5],
    };
    const WALL_HALF_THICK = 1.3; // curtain_wall plinth is 2.6 m deep
    // Distance from a gate centre along unit direction (ux, uz) at which a wall segment should start.
    const gateTrim = (id: string, ux: number, uz: number): number => {
      const half = GATE_HALF[id];
      if (!half) return 0;
      const ax = Math.abs(ux), az = Math.abs(uz);
      const tx = ax > 1e-6 ? half[0] / ax : Infinity;
      const tz = az > 1e-6 ? half[1] / az : Infinity;
      // Inset so the wall's end face corners stay inside the gate body.
      const inset = tz <= tx ? WALL_HALF_THICK * ax / az : WALL_HALF_THICK * az / ax;
      return Math.max(0, Math.min(tx, tz) - inset - 0.2);
    };

    for (let i = 0; i < perimeter.length; i++) {
      const p1 = perimeter[i];
      const p2 = perimeter[(i + 1) % perimeter.length];

      // Add Dedicated Fortified Gate or Defense Tower
      if (p1.id === 'gate_krakow' && krakowGateTmpl) this.put(krakowGateTmpl, p1.x, 0, p1.z, Math.PI);
      else if (p1.id === 'gate_grodzka' && grodzkaGateTmpl) this.put(grodzkaGateTmpl, p1.x, 0, p1.z);
      else this.put(towerTemplate, p1.x, 0, p1.z);

      // Add Wall Segment. At a gate the segment stops at the gate body's outer face (tucked in
      // just far enough to hide the wall's end corners) instead of running into the passage.
      if (wallTemplate) {
        const len0 = Math.hypot(p2.x - p1.x, p2.z - p1.z);
        const ux = (p2.x - p1.x) / len0;
        const uz = (p2.z - p1.z) / len0;
        const t0 = gateTrim(p1.id, ux, uz);
        const t1 = len0 - gateTrim(p2.id, ux, uz);
        const ax = p1.x + ux * t0, az = p1.z + uz * t0;
        const bx = p1.x + ux * t1, bz = p1.z + uz * t1;
        const midX = (ax + bx) * 0.5;
        const midZ = (az + bz) * 0.5;
        const dx = bx - ax;
        const dz = bz - az;
        const segLen = Math.hypot(dx, dz);
        const angle = Math.atan2(dx, dz);

        // Tile 16 m wall modules along the segment instead of stretching one module:
        // stretching smeared the brick texture (UVs are in metres) and the crenellations.
        const MODULE = 16.0;
        const count = Math.max(1, Math.round(segLen / MODULE));
        const fit = segLen / (count * MODULE); // close to 1
        for (let k = 0; k < count; k++) {
          const t = (k + 0.5) / count - 0.5;
          this.put(wallTemplate, midX + dx * t, 0, midZ + dz * t, angle + Math.PI / 2, fit);
        }
      }
    }

    // 8. Populate 580 Parcels with Distinct Authentic 3D Models
    const shedTmpl = this.models.get('shed_timber');
    const brickTmpl = this.models.get('house_patrician_brick');
    const halfTimberTmpl = this.models.get('house_half_timber');
    const logTmpl = this.models.get('house_timber_log');
    const bakerTmpl = this.models.get('house_baker');
    const brewerTmpl = this.models.get('house_brewer');
    const tannerTmpl = this.models.get('house_tanner');
    const potterTmpl = this.models.get('house_potter');
    const weaverTmpl = this.models.get('house_weaver');
    const smithTmpl = this.models.get('blacksmith_workshop');
    const watermillTmpl = this.models.get('watermill');
    const windmillTmpl = this.models.get('windmill');
    const quarryTmpl = this.models.get('stone_quarry');
    const loggingTmpl = this.models.get('logging_camp');
    const harborTmpl = this.models.get('river_harbor');
    const millsPlaced: ConstructorParameters<typeof MillWheels>[2] = [];

    for (let i = 0; i < plan.parcels.length; i++) {
      const p = plan.parcels[i];
      let tmpl: THREE.Group | undefined;
      let scaleX = 1.0;
      let scaleZ = 1.0;

      const hash = parcelHash(p, i);
      const kind = parcelKind(p, hash);
      if (kind === 'industry') {
        // Quarry and ironworks pieces: modelled to size, so unscaled and untinted (their
        // anchors, ground patches and moving parts line up with the model as built).
        const t = this.models.get(p.model!);
        if (t) this.put(t, p.x, 0, p.z, (p.orientation * Math.PI) / 180, 1, 1, 1, undefined, p.id);
        continue;
      }
      switch (kind) {
        case 'shed':
          tmpl = shedTmpl;
          scaleX = Math.min(1.15, Math.max(0.85, p.width / 5.2));
          scaleZ = Math.min(1.15, Math.max(0.85, p.depth / 6.2));
          break;
        case 'baker': tmpl = bakerTmpl || halfTimberTmpl; break;
        case 'tanner': tmpl = tannerTmpl || logTmpl; break;
        case 'brewer': tmpl = brewerTmpl || brickTmpl; break;
        case 'smith': tmpl = smithTmpl || halfTimberTmpl; break;
        case 'potter': tmpl = potterTmpl || logTmpl; break;
        case 'weaver': tmpl = weaverTmpl || halfTimberTmpl; break;
        case 'watermill': tmpl = watermillTmpl || logTmpl; break;
        case 'windmill': tmpl = windmillTmpl || logTmpl; break;
        case 'quarry': tmpl = quarryTmpl || brickTmpl; break;
        case 'logging': tmpl = loggingTmpl || logTmpl; break;
        case 'harbor': tmpl = harborTmpl || halfTimberTmpl; break;
        case 'brick': tmpl = brickTmpl; break;
        case 'half_timber': tmpl = halfTimberTmpl; break;
        case 'log': tmpl = logTmpl; break;
        case 'district':
          if (p.district === 'market_square') tmpl = (hash % 4 === 0 ? halfTimberTmpl : brickTmpl) || brickTmpl;
          else if (p.district === 'krakow_suburb') tmpl = (hash % 3 === 0 ? halfTimberTmpl : logTmpl) || logTmpl;
          else tmpl = (hash % 2 === 0 ? halfTimberTmpl : logTmpl) || halfTimberTmpl;
      }

      if (!tmpl) tmpl = halfTimberTmpl || brickTmpl || logTmpl;

      if (kind !== 'shed') {
        scaleX = Math.min(1.15, Math.max(0.85, p.width / 8.5));
        scaleZ = Math.min(1.15, Math.max(0.85, p.depth / 12.0));
      }

      if (tmpl) {
        const scaleY = 0.95 + ((hash % 11) / 10) * 0.10; // 0.95 to 1.05 height variation
        // Subtle deterministic colour variation per building (texture variant or HSL jitter).
        const r1 = ((hash % 31) / 30) * 2 - 1;
        const r2 = (((hash >> 3) % 31) / 30) * 2 - 1;
        const r3 = (((hash >> 6) % 31) / 30) * 2 - 1;
        const tint: Tint = (mat) => {
          const textured = this.textures.variant(mat, hash);
          if (textured) return textured;
          const std = mat as THREE.MeshStandardMaterial;
          if (!std.isMeshStandardMaterial) return null;
          const t = jitterTint(std, r1, r2, r3);
          return t ? { material: mat, tint: t } : null;
        };
        this.put(tmpl, p.x, p.elevation * 0.3, p.z, (p.orientation * Math.PI) / 180, scaleX, scaleY, scaleZ, tint, p.id);
        const mill = kind === 'watermill' ? plan.river?.mills?.find((m) => m.parcelId === p.id) : undefined;
        if (mill) millsPlaced.push({ matrix: this.statics.placed[this.statics.placed.length - 1].matrix, mill });
      }
    }

    // 8b. The footbridge(s) over the Bystrzyca (deck axis = the crossing's angle), and the
    // watermills' turning wheels, race water and white water (riverside.ts).
    for (const c of plan.river?.crossings ?? []) {
      this.put(m(c.model), c.x, 0, c.z, (-c.angle * Math.PI) / 180);
    }
    // 8c. Small props outside the parcels (generate_city_plan.py add_props): hitching posts in
    // town and at the stable (their anchor_tie is where a horse is tied), troughs, dung heap.
    for (const pr of plan.props ?? []) this.put(m(pr.model), pr.x, 0, pr.z, (pr.rot * Math.PI) / 180);
    // Quarry cranes' wheels, ropes and blocks (industry.ts), from the site models' anchors.
    this.industry = new IndustryMachines(this.scene, (n) => this.models.get(n), this.statics.placed);
    // The ironworks bog's standing pools: the river's water, still (walkers are kept out in main.ts).
    const pools = this.river?.poolWater((plan.grounds ?? []).filter((g) => g.kind === 'pool').map((g) => g.points));
    if (pools) this.scene.add(pools);
    if (millsPlaced.length) {
      this.mills = new MillWheels(this.scene, m('watermill_wheel'), millsPlaced, (race) => this.river?.raceWater(race) ?? null);
      this.mills.ripple = (x, z, s) => this.river?.addRipple(x, z, s);
    }

    // 9. Trees, shrubs, reeds, stones and dead wood: the plan's vegetation, each its own
    // model (riverside woods, verges, orchards) with a per-plant colour variation.
    const treeTemplate = this.models.get('tree_oak');
    if (treeTemplate) {
      if (plan.vegetation && plan.vegetation.length > 0) {
        for (let i = 0; i < plan.vegetation.length; i++) {
          const v = plan.vegetation[i];
          const s = v.scale ?? 1.0;
          this.put(this.models.get(v.type) ?? treeTemplate, v.x, 0, v.z, ((v.rotation ?? 0) * Math.PI) / 180, s, s, s,
            vegetationTint(v));
        }
        console.log(`[ThreeRenderer] Placed ${plan.vegetation.length} plants (trees, shrubs, reeds, stones).`);
        // The front row of the forest past the map's edge, before its canopy (world-edge.ts).
        for (const v of this.edge?.trees ?? []) {
          this.put(this.models.get(v.type) ?? treeTemplate, v.x, 0, v.z, (v.rotation * Math.PI) / 180, v.scale, v.scale, v.scale,
            vegetationTint(v));
        }
      } else {
        // Fallback: strict spatial clearance check
        const placedTrees: { x: number; z: number }[] = [];
        for (let t = 0; t < 120; t++) {
          const ang = Math.random() * Math.PI * 2;
          const dist = 165 + Math.random() * 95;
          const tx = Math.cos(ang) * dist;
          const tz = Math.sin(ang) * dist;

          // Check against parcels
          let collides = false;
          for (let p = 0; p < plan.parcels.length; p++) {
            const parcel = plan.parcels[p];
            const bRad = Math.hypot(parcel.width, parcel.depth) * 0.5;
            if (Math.hypot(tx - parcel.x, tz - parcel.z) < bRad + 5.5) {
              collides = true;
              break;
            }
          }
          if (collides) continue;

          // Check against other trees
          for (let k = 0; k < placedTrees.length; k++) {
            if (Math.hypot(tx - placedTrees[k].x, tz - placedTrees[k].z) < 5.5) {
              collides = true;
              break;
            }
          }
          if (collides) continue;

          placedTrees.push({ x: tx, z: tz });
          const s = 0.8 + Math.random() * 0.5;
          this.put(treeTemplate, tx, 0, tz, Math.random() * Math.PI * 2, s, s, s);

        }
      }
    }

    extras?.((name, x, y, z, rotY = 0, s = 1) => {
      const t = this.models.get(name);
      if (!t) return -1;
      this.put(t, x, y, z, rotY, s, s, s);
      return this.statics.placements.length - 1;
    });
    const batches = this.statics.build(this.scene);
    this.sceneTop = this.statics.bounds.reduce((top, b) => Math.max(top, b.max.y), 0) + 1;
    this.shadowDirty = true;
    this.interiorProps = new InteriorProps(this.models.get('interior_props'));
    this.cutaway.furniture = (i) => {
      const b = this.byIndex.get(i);
      return b && this.interiorProps ? this.interiorProps.parts(b) : [];
    };
    this.cutaway.prewarm(this.renderer, this.camera, this.interiorProps.samples())
      .catch((e) => console.warn('[cutaway] prewarm failed', e));
    this.collectGlass();
    console.log(`[ThreeRenderer] City populated: ${this.statics.placements.length} models in ${batches} instanced batches.`);
  }

  public getCitizenArchetype(c: Citizen): string {
    const trade = (c.trade || '').toLowerCase();
    const rank = (c.guildRank || '').toLowerCase();
    const wealth = c.wealthClass || '';
    // A fixed look (the hero, the story cast) names its kit.
    if (c.look?.kit) return c.look.kit;

    // Quarry and ironworks (kit.trades in the kits sets the smelter's and digger's looks).
    if (trade.includes('quarryman')) return 'char_quarryman';
    if (trade.includes('collier')) return 'char_collier';
    if (trade.includes('smelter')) return 'char_blacksmith';
    if (trade.includes('ore digger')) return 'char_farmer';
    // The stable's crew (stable plan M5; kit.trades dresses the stablemaster, postilion, hay boy).
    if (trade === 'groom' || trade === 'stablemaster' || trade === 'postilion' || trade === 'hay boy') return 'char_groom';
    if (trade === 'farrier') return 'char_blacksmith';
    if (trade === 'saddler') return 'char_tanner';
    if (trade.includes('baker')) return 'char_baker';
    if (trade.includes('tanner') || trade.includes('shoemaker') || trade.includes('furrier') || trade.includes('butcher')) return 'char_tanner';
    if (trade.includes('carpenter') || trade.includes('joiner') || trade.includes('wheelwright')) return 'char_carpenter';
    if (trade.includes('blacksmith') || trade.includes('armorer') || trade.includes('goldsmith')) return 'char_blacksmith';
    if (trade.includes('brewer') || trade.includes('cooper')) return 'char_brewer';
    if (trade.includes('potter')) return 'char_potter';
    if (trade.includes('weaver') || trade.includes('tailor') || trade.includes('roper')) return 'char_weaver';
    if (trade.includes('stone') || trade.includes('mason') || trade.includes('quarry')) return 'char_stonemason';
    if (trade.includes('wood') || trade.includes('sawyer') || trade.includes('forester') || trade.includes('lumber')) return 'char_woodcutter';
    if (trade.includes('friar') || trade.includes('vicar') || trade.includes('priest') || trade.includes('monk') || trade.includes('cleric')) return 'char_friar';
    if (trade.includes('halberd') || trade.includes('guard') || trade.includes('watch') || trade.includes('soldier') || trade.includes('crossbow')) return 'char_guard';
    if (wealth === 'patrician' || trade.includes('merchant') || trade.includes('factor') || trade.includes('burgomaster') || rank.includes('merchant')) return 'char_merchant';
    if (c.gender === 'female') return 'char_townswoman';
    if (wealth === 'plebeian' || trade.includes('farmer') || trade.includes('peasant') || trade.includes('scythe')) return 'char_farmer';

    return 'char_carpenter';
  }

  /** Debug: stand the first n citizens of an archetype in a row at the view centre,
   *  three-quarter facing the camera, idle or working. Pause the sim first. */
  public lineup(citizens: Citizen[], archetype: string, n: number, mode: 'idle' | 'work' | 'walk'): number {
    const camYaw = this.currentRotationAngle + Math.PI / 4;
    const rx = Math.cos(camYaw), rz = -Math.sin(camYaw); // screen right on the ground
    const picked = citizens.filter((c) => archetype === '*' || this.getCitizenArchetype(c) === archetype).slice(0, n);
    // Stand 1.4 m toward the camera so chest height, not the feet, is at the view centre;
    // rows of LINEUP_ROW, each LINEUP_ROW_GAP further back, centred as a block.
    const rows = Math.ceil(picked.length / LINEUP_ROW);
    const fwd = 1.4 + ((rows - 1) / 2) * LINEUP_ROW_GAP;
    const bx = this.targetPos.x + Math.sin(camYaw) * fwd, bz = this.targetPos.z + Math.cos(camYaw) * fwd;
    picked.forEach((c, k) => {
      const row = Math.floor(k / LINEUP_ROW);
      const inRow = Math.min(LINEUP_ROW, picked.length - row * LINEUP_ROW);
      const off = (k % LINEUP_ROW - (inRow - 1) / 2) * LINEUP_STEP;
      const back = row * LINEUP_ROW_GAP;
      c.currentX = bx + rx * off - Math.sin(camYaw) * back;
      c.currentZ = bz + rz * off - Math.cos(camYaw) * back;
      c.isMoving = false;
      c.hidden = false;                  // (those indoors or riding too)
      c.pose = undefined;
      c.activityAnim = undefined;        // the kit's own loop (or its trade's), not the spot's
      c.y = 0;
      c.state = mode === 'work' ? 'WORKING' : 'IDLE';
    });
    this.crowd.pose(new Set(picked.map((c) => c.id)), camYaw - 0.45, mode === 'walk');
    return picked.length;
  }

  public citizenTriangles(): number {
    return this.crowd.drawnTriangles();
  }

  public updateCitizens(citizens: Citizen[], dt: number): void {
    this.camera.updateMatrixWorld();
    this.crowd.update(citizens, (c) => this.getCitizenArchetype(c), dt, performance.now() * 0.001, this.camera,
      this.canvas.clientHeight);
    this.industry?.update(citizens);   // cranes and bellows move with their walkers' loops
  }

  /** Chimney smoke: flues = tops of the chimneys burning now (null: unchanged). */
  public updateSmoke(flues: Iterable<THREE.Vector3> | null, dt: number, hour: number): void {
    if (flues) this.smoke.setFlues(flues);
    this.smoke.update(dt, this.camera, hour);
  }

  /** Flues smoking now (debug). */
  public smokeStats() { return { flues: this.smoke.burning }; }

  /** Leaves and openings of the doors the simulation has open (sim.activeDoors). */
  public updateDoors(doors: readonly Door[], hour: number): void {
    this.doorLeaves.update(doors, hour);
    // Doors open all over town all day; only a leaf inside the shadow box changes the map.
    const b = this.shadowBox;
    let n = 0;
    for (const d of doors) {
      if (d.open <= 0) continue;
      const x = d.x * b.ax.x + d.y * b.ax.y + d.z * b.ax.z, y = d.x * b.ay.x + d.y * b.ay.y + d.z * b.ay.z;
      if (x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1) n++;
    }
    this.doorsCasting = n;
  }

  /** The citizen whose chest is nearest a screen point, within `radius` px; null if none.
   *  (One matrix for all of them: this runs for every citizen on every pointer move.) */
  public citizenAt(citizens: readonly Citizen[], clientX: number, clientY: number, radius: number): Citizen | null {
    const rect = this.canvas.getBoundingClientRect();
    const mx = clientX - rect.left, my = clientY - rect.top;
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    const e = _viewProj.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse).elements;
    let best: Citizen | null = null, bestD = radius;
    for (let i = 0; i < citizens.length; i++) {
      const c = citizens[i];
      const x = c.currentX ?? 0, y = 1.2, z = c.currentZ ?? 0;
      const cw = e[3] * x + e[7] * y + e[11] * z + e[15];
      const sx = ((e[0] * x + e[4] * y + e[8] * z + e[12]) / cw * 0.5 + 0.5) * w;
      const sy = (0.5 - (e[1] * x + e[5] * y + e[9] * z + e[13]) / cw * 0.5) * h;
      const dist = Math.hypot(sx - mx, sy - my);
      if (dist < bestD) { bestD = dist; best = c; }
    }
    return best;
  }

  /**
   * Cutaway (cutaway.ts): `inside` = the building the followed citizen is in, entered through
   * `door`; else the peeked building. Its roof and everything above the ground storey fade
   * out. While following someone, buildings between them and the camera dither to ghosts.
   */
  public updateCutaway(dt: number, inside: { b: Building; door: Door } | null): void {
    const t = this.cutTargets;
    t.clear();
    const room = inside ?? (this.peek && this.peek.doors.length ? { b: this.peek, door: this.peek.doors[0] } : null);
    const o = this.cutRay.origin;
    let focus = false;
    const c = this.cameraCitizen;
    this.cutY = Infinity;
    if (room) {
      // The storey the followed citizen is on (or the one picked by tapping): its walls stop
      // CUT_STOREY above its floor, the warm light hangs in the middle of the room.
      const it = room.b.interior;
      let floor: number;
      const fill = new THREE.Vector3();
      if (it) {
        const k = inside && c ? roomAt(it, c.y ?? 0) : Math.min(this.peekStorey, it.rooms.length - 1);
        roomCentre(it, k, this.cutV);
        floor = this.cutV.y;
        fill.set(this.cutV.x, floor + 1.8, this.cutV.z);
      } else {
        const d = room.door;
        floor = d.y;
        fill.set(d.x - d.nx * 3, d.y + 1.8, d.z - d.nz * 3);
      }
      this.cutY = floor + CUT_STOREY;
      t.set(room.b.index, { cutY: this.cutY, fade: 1, fill, furnish: true });
      o.set(fill.x, floor + 1.1, fill.z);
      focus = true;
    }
    const pair = this.talkPair;
    if (pair && pair.length && !room) {
      this.ghostForPair(pair, t);
    } else if (c) {
      o.set(c.currentX ?? 0, (c.y ?? 0) + 1.1, c.currentZ ?? 0);
      focus = true;
    }
    if (focus) {
      // Line of sight from the person (or the room) toward the camera; anything it passes
      // through is in the way.
      const yaw = this.currentRotationAngle + Math.PI / 4, pitch = 0.615479;
      this.cutRay.direction.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
      const bounds = this.statics.bounds, pl = this.statics.placements;
      const fx = o.x, fz = o.z;
      const footY = o.y - 1.1;
      for (let i = 0; i < bounds.length; i++) {
        if (t.has(i) || this.statics.isHidden(i)) continue;
        // A town gate the focus is at stays solid: a shut gate must read as shut.
        // (Not while he rides: a horse never goes through, and horse and rider must be seen.)
        if (c && c === this.focusCitizen && !this.ghostGates && pl[i].name.startsWith('gate_')
          && Math.hypot(pl[i].x - fx, pl[i].z - fz) < GATE_SOLID) continue;
        const hit = this.cutRay.intersectBox(bounds[i], this.cutHit);
        if (!hit || hit.distanceTo(this.cutRay.origin) >= 60) continue;
        // Under it or at its edge (an arcade, a jetty): what is above his head goes and only
        // its ground storey is ghosted, not the whole building up to the roof (the town
        // hall's tower filled the screen with dither round the scribe's desk).
        if (!room && this.under(i, fx, footY, fz)) t.set(i, { cutY: footY + UNDER_CUT, fade: 1, below: OCCLUDER_FADE });
        else t.set(i, { cutY: -1e4, fade: OCCLUDER_FADE });
      }
    }
    this.cutaway.set(t);
    this.cutaway.update(dt);
  }

  /**
   * A conversation's occluders (talkPair): anything between the camera and either speaker,
   * from their feet to their hats and a little to each side, a town gate included (unlike
   * walking: the speakers must be seen). Ghosted only inside the pair's screen rectangle, so
   * a gate tower filling the frame is not dithered from edge to edge.
   */
  private ghostForPair(pair: readonly Citizen[], t: Map<number, CutTarget>): void {
    const yaw = this.currentRotationAngle + Math.PI / 4, pitch = 0.615479;
    const ray = this.cutRay;
    ray.direction.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    const sx = Math.cos(yaw) * 0.35, sz = -Math.sin(yaw) * 0.35; // screen right on the ground
    const bounds = this.statics.bounds;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of pair) {
      const px = p.currentX ?? 0, py = p.y ?? 0, pz = p.currentZ ?? 0;
      for (const h of [0.2, 1.0, 1.8]) {
        for (const s of [-1, 0, 1]) {
          ray.origin.set(px + sx * s, py + h, pz + sz * s);
          for (let i = 0; i < bounds.length; i++) {
            if (t.has(i) || this.statics.isHidden(i)) continue;
            const hit = ray.intersectBox(bounds[i], this.cutHit);
            if (hit && hit.distanceTo(ray.origin) < 80) t.set(i, { cutY: -1e4, fade: OCCLUDER_FADE, rect: true });
          }
        }
      }
      for (const h of [0, 2.1]) {
        const q = this.worldToScreen(px, py + h, pz);
        x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y);
      }
    }
    // CSS px (top-left origin) -> drawing-buffer px (bottom-left origin), padded
    const pr = this.renderer.getPixelRatio(), H = this.canvas.clientHeight;
    const pad = 70;
    this.cutaway.setRect((x0 - pad) * pr, (H - y1 - pad) * pr, (x1 + pad) * pr, (H - y0 + pad) * pr);
  }

  /** The two people talking (the story game's conversation): what stands between them and
   *  the camera is ghosted, gates included (ghostForPair). Null = none. */
  public talkPair: Citizen[] | null = null;

  /**
   * Is (x, y, z) under the i-th placement or at its edge: some of it straight above that point
   * or UNDER_NEAR m beside it (UNDER_CUT - 0.6 .. 40 m up; an arcade, a jetty, a gate
   * passage)? Rays up through its parts, asked again only when the point has moved 0.25 m
   * (cached per placement).
   */
  private under(i: number, x: number, y: number, z: number): boolean {
    const b = this.statics.bounds[i], r = UNDER_NEAR;
    if (x < b.min.x - r || x > b.max.x + r || z < b.min.z - r || z > b.max.z + r
      || b.max.y < y + UNDER_CUT || b.min.y > y + 1) return false;
    const key = (Math.round(x * 4) * 73856093) ^ (Math.round(z * 4) * 19349663) ^ Math.round(y * 4);
    const hit = this.underCache.get(i);
    if (hit && hit.key === key) return hit.under;
    const rc = this.underCaster, m = this.underMesh;
    rc.ray.direction.set(0, 1, 0);
    rc.far = 40;
    let under = false;
    m.matrixAutoUpdate = false;
    const parts = this.statics.partsOfPlacement(i);
    for (let k = 0; k < 5 && !under; k++) {
      const ox = k === 1 ? r : k === 2 ? -r : 0, oz = k === 3 ? r : k === 4 ? -r : 0;
      rc.ray.origin.set(x + ox, y + UNDER_CUT - 0.6, z + oz);
      for (const p of parts) {
        m.geometry = p.geometry;
        m.matrixWorld.copy(p.matrix);
        this.underHits.length = 0;
        m.raycast(rc, this.underHits);
        if (this.underHits.length) { under = true; break; }
      }
    }
    if (this.underCache.size > 64) this.underCache.clear();
    this.underCache.set(i, { key, under });
    return under;
  }

  /** Placement dithered to a ghost now (between the camera and the focus). */
  public isGhost(index: number): boolean {
    return this.cutTargets.get(index)?.fade === OCCLUDER_FADE;
  }

  /** Building with a door whose bounds a screen point's ray hits first; ghosted ones (seen
   *  through) are skipped. */
  public pickBuilding(screenX: number, screenY: number, buildings: readonly Building[]): Building | null {
    const rect = this.canvas.getBoundingClientRect();
    this.ndcVec.set(((screenX - rect.left) / rect.width) * 2 - 1, -((screenY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(this.ndcVec, this.camera);
    let best: Building | null = null, bestD = Infinity;
    for (const b of buildings) {
      if (!b.doors.length || this.isGhost(b.index)) continue;
      const hit = this.raycaster.ray.intersectBox(this.statics.bounds[b.index], this.cutHit);
      if (!hit) continue;
      const dist = hit.distanceTo(this.raycaster.ray.origin);
      if (dist < bestD) { bestD = dist; best = b; }
    }
    return best;
  }

  /** Placements cut away now (debug). */
  public cutawayActive(): number[] {
    return this.cutaway.active;
  }

  /** The buildings (simulation's index): the cutaway finds a placement's furniture through them. */
  public setBuildings(all: readonly Building[]): void {
    this.byIndex.clear();
    for (const b of all) this.byIndex.set(b.index, b);
  }

  /**
   * Window glass of every placement, and the glass materials taught to glow: the batch
   * instance colour's alpha (1 normally, 2 lit) switches a warm emissive, scaled by uNight.
   */
  private collectGlass(): void {
    // Glass glows at night only; fire (furnace mouths, forge hearths) dimly by day too.
    const kinds: { name: string; parts: GlowParts; glow: THREE.Color; k: { value: number }; key: string }[] = [
      { name: 'GlassDark', parts: this.glass, glow: WINDOW_GLOW, k: this.uNight, key: 'lit-glass' },
      { name: 'FireOrange', parts: this.fire, glow: FIRE_GLOW, k: this.uFire, key: 'lit-fire' },
    ];
    const patched = new Set<THREE.Material>();
    for (let i = 0; i < this.statics.placements.length; i++) {
      for (const p of this.statics.partsOfPlacement(i)) {
        const kind = kinds.find((k) => k.name === p.material.name);
        if (!kind || !p.mesh) continue;
        let list = kind.parts.get(i);
        if (!list) kind.parts.set(i, (list = []));
        list.push({ mesh: p.mesh, id: p.id!, tint: p.tint });
        if (patched.has(p.material)) continue;
        patched.add(p.material);
        const { glow: g, k } = kind;
        p.material.onBeforeCompile = (s) => {
          s.uniforms.uGlowK = k;
          s.fragmentShader = 'uniform float uGlowK;\n' + s.fragmentShader.replace('#include <emissivemap_fragment>',
            `#include <emissivemap_fragment>
#ifdef USE_COLOR_ALPHA
totalEmissiveRadiance += vec3(${g.r.toFixed(3)}, ${g.g.toFixed(3)}, ${g.b.toFixed(3)}) * clamp(vColor.a - 1.0, 0.0, 1.0) * uGlowK;
#endif`);
        };
        p.material.customProgramCacheKey = () => kind.key;
        p.material.needsUpdate = true;
      }
    }
  }

  /** Switch the glow of one kind of part (glass / fire) to the placements in lit. */
  private light(parts: GlowParts, now: Set<number>, lit: ReadonlySet<number>): void {
    const set = (i: number, on: boolean) => {
      for (const g of parts.get(i) ?? []) {
        g.mesh.setColorAt(g.id, this.glow4.set(g.tint.r, g.tint.g, g.tint.b, on ? 2 : 1) as unknown as THREE.Color);
      }
    };
    for (const i of now) if (!lit.has(i)) { set(i, false); now.delete(i); }
    for (const i of lit) if (!now.has(i) && parts.has(i)) { set(i, true); now.add(i); }
  }

  /** Light the windows of buildings with someone awake inside (lit: placement indices). */
  public updateWindows(lit: ReadonlySet<number>, hour: number): void {
    this.uNight.value = nightFactor(hour);
    this.uFire.value = 0.35 + 0.9 * this.uNight.value;
    this.light(this.glass, this.litNow, lit);
  }

  /** Fires (FireOrange parts) of the placements being worked glow: furnaces, forges. */
  public updateFires(worked: ReadonlySet<number>): void {
    this.light(this.fire, this.fireNow, worked);
  }

  /** Crowd detail level, citizens drawn, triangles per pass (debug stats). */
  public crowdStats(): { lod: number; drawn: number; triangles: number } {
    return this.crowd.stats();
  }

  public updateCamera(dt: number): void {
    // Follow citizen if tracking is active (debug), else stay on the focus.
    const f = this.cameraCitizen;
    if (f) {
      if (this.panHold > 0) {
        this.panHold -= dt;
        if (f.isMoving || f !== this.focusCitizen) this.panHold = 0;
      }
      if (this.panHold <= 0) this.panOffset.set(0, 0, 0);
      this.targetPos.x = (f.currentX ?? this.targetPos.x) + this.panOffset.x;
      this.targetPos.z = (f.currentZ ?? this.targetPos.z) + this.panOffset.z;
      if (f === this.focusCitizen) { this.targetPos.x += this.rideLead.x; this.targetPos.z += this.rideLead.z; }
    }

    // Smooth camera center lerping
    this.clampTarget();
    const o = this.cameraOverride;
    if (o) {
      // Held by the game (conversation framing): the target and zoom stay the player's, so
      // the view eases back to them by the lerp below once the override is dropped.
      this.currentPos.set(o.x, 0, o.z);
      this.zoom = o.zoom;
    } else {
      this.currentPos.lerp(this.targetPos, Math.min(1.0, dt * 8.0));
      this.zoom += (this.targetZoom * this.rideZoom - this.zoom) * Math.min(1.0, dt * 10.0);
    }

    // Smooth rotation angle lerping
    let diff = this.targetRotationAngle - this.currentRotationAngle;
    while (diff < -Math.PI) diff += Math.PI * 2;
    while (diff > Math.PI) diff -= Math.PI * 2;
    this.currentRotationAngle += diff * Math.min(1.0, dt * 8.0);

    this.updateCameraTransform();
  }

  /**
   * Axis-aligned world rectangle (x0, z0, x1, z1) around what the camera sees of the ground
   * plane y = 0: the four screen corners cast along the view direction.
   */
  public groundView(out: number[] = [0, 0, 0, 0]): number[] {
    const cam = this.camera;
    const dir = cam.getWorldDirection(_gvDir);
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const p = _gvP.set(sx, sy, -1).unproject(cam);
      const t = dir.y < -1e-4 ? -p.y / dir.y : 0;
      const x = p.x + dir.x * t, z = p.z + dir.z * t;
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
    out[0] = x0; out[1] = z0; out[2] = x1; out[3] = z1;
    return out;
  }

  private updateCameraTransform(): void {
    const aspect = this.canvas.clientWidth / this.canvas.clientHeight || 16 / 9;
    this.camera.left = -this.zoom * aspect * 0.5;
    this.camera.right = this.zoom * aspect * 0.5;
    this.camera.top = this.zoom * 0.5;
    this.camera.bottom = -this.zoom * 0.5;
    this.camera.updateProjectionMatrix();

    // Classic 35.264° true isometric / 30° dimetric projection
    const isoDist = 120.0;
    const yaw = this.currentRotationAngle + Math.PI / 4;
    const pitch = 0.615479; // ~35.264°

    const camX = this.currentPos.x + Math.sin(yaw) * Math.cos(pitch) * isoDist;
    const camY = this.currentPos.y + Math.sin(pitch) * isoDist;
    const camZ = this.currentPos.z + Math.cos(yaw) * Math.cos(pitch) * isoDist;

    this.camera.position.set(camX, camY, camZ);
    this.camera.lookAt(this.currentPos);

    // Sun is fixed RELATIVE TO THE VIEW (style guide: every view shares one light angle,
    // key light top-left at 45 deg). It used to sit at a fixed world offset only ~8 deg
    // from behind the camera, which lit every visible face alike and hid all shadows.
    // Here: from screen-left, swung SUN_SWING toward the far side, SUN_ELEVATION up, so
    // left-facing walls are lit, right-facing walls shaded, shadows fall to the right.
    const SUN_SWING = THREE.MathUtils.degToRad(15);
    const SUN_ELEVATION = THREE.MathUtils.degToRad(45);
    const SUN_DIST = 150;
    const leftX = -Math.cos(yaw), leftZ = Math.sin(yaw);     // screen-left on the ground
    const farX = -Math.sin(yaw), farZ = -Math.cos(yaw);      // away from the camera
    const hx = leftX * Math.cos(SUN_SWING) + farX * Math.sin(SUN_SWING);
    const hz = leftZ * Math.cos(SUN_SWING) + farZ * Math.sin(SUN_SWING);
    const horiz = Math.cos(SUN_ELEVATION) * SUN_DIST;
    this.dirLight.position.set(
      this.currentPos.x + hx * horiz,
      this.currentPos.y + Math.sin(SUN_ELEVATION) * SUN_DIST,
      this.currentPos.z + hz * horiz
    );
    this.dirLight.target.position.copy(this.currentPos);
    this.fitShadow();
  }

  /** Top of the tallest placed model (m); the shadow box reaches up to it. */
  private sceneTop = 45;
  /** The shadow map is stale: redraw it in the next render(). */
  private shadowDirty = true;
  private shadowMoving = false;
  private shadowKey = [NaN, NaN, NaN, NaN, NaN];
  /** Largest shadow map side (px): 4096 on desktop, 1024 on phones. */
  private shadowResMax = 4096;
  /** The shadow box across the light: its two axes and its extent along them (world-anchored). */
  private shadowBox = { ax: new THREE.Vector3(), ay: new THREE.Vector3(), x0: 0, x1: 0, y0: 0, y1: 0 };
  /** Open door leaves inside the shadow box (they cast while they swing). */
  private doorsCasting = 0;
  /** What the scenery's shadow casters are culled against: the shadow box, grown to a coarse grid. */
  private cullCam = new THREE.OrthographicCamera();
  private cullKey = [NaN, NaN, NaN, NaN, NaN, NaN, NaN];
  /** What the static batches are culled against: the view, grown to a coarse grid. */
  private viewCull = new THREE.OrthographicCamera();
  private viewKey = [NaN, NaN, NaN, NaN, NaN];

  /**
   * Fit the sun's shadow box to what the camera sees: the slab of the view between the
   * ground and the tallest roof in it, in the light's frame. A fixed 280 m box drew most of the
   * city into the shadow map at every zoom (~750k triangles a frame) and spent its texels
   * on ground outside the view. The box is snapped to its own texel grid in world space, so
   * shadow edges do not crawl while panning, and its size moves in steps (quantSize).
   *
   * The same box, grown to a coarse grid, selects the scenery's shadow casters
   * (StaticBatches.updateCasters): everything that can cast a shadow into the view.
   */
  private fitShadow(): void {
    const cam = this.camera, light = this.dirLight, sc = light.shadow.camera;
    cam.updateMatrixWorld();
    const dir = cam.getWorldDirection(_gvDir);
    // The shadow camera's axes (three: at the light, looking at its target, +Y up).
    _sz.subVectors(light.position, light.target.position).normalize();
    _sx.crossVectors(UP, _sz).normalize();
    _sy.crossVectors(_sz, _sx);
    // Along the light (z toward the sun), the plane at a height (the light's x axis is level).
    const zAt = (y: number, height: number) => (height - y * _sy.y) / _sz.y;
    // The box holds every surface in view: the view's slab from the ground up to the tallest
    // roof IN VIEW (the town's tallest, a 52 m spire, would more than double it everywhere).
    _viewFrustum.setFromProjectionMatrix(_viewProj.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const top = Math.max(SHADOW_MIN_TOP, this.statics.topIn(_viewFrustum) + 1);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const [sx, sy] of SCREEN_CORNERS) {
      for (let k = 0; k < 2; k++) {
        const p = _gvP.set(sx, sy, -1).unproject(cam);
        p.addScaledVector(dir, ((k ? top : SHADOW_LOW) - p.y) / dir.y);
        const x = p.dot(_sx), y = p.dot(_sy);
        if (x < x0) x0 = x; if (x > x1) x1 = x;
        if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
    }
    const w = quantSize(x1 - x0), h = quantSize(y1 - y0);
    // Map size: a box up to 128 m gets 6 cm texels or finer from 2048 px (the fixed 280 m
    // box had 7 cm at 4096); drawing 4096 px every frame cost ~2 ms up close. w and h move
    // in steps, so this does not flip back and forth while zooming.
    const res = Math.min(this.shadowResMax, Math.max(w, h) <= 128 ? 2048 : 4096);
    if (light.shadow.mapSize.x !== res) {
      light.shadow.mapSize.set(res, res);
      light.shadow.map?.dispose();
      light.shadow.map = null; // three allocates the new size at the next shadow pass
      this.shadowDirty = true;
    }
    // World-anchored light coordinates: centre on a texel, one texel of margin for the snap.
    const tx = w / res, ty = h / res;
    const cx = Math.round((x0 + x1) / 2 / tx) * tx, cy = Math.round((y0 + y1) / 2 / ty) * ty;
    const hw = w / 2 + tx, hh = h / 2 + ty;
    // Depth: whatever stands between the sun and the box casts into it, however tall, so
    // the near plane clears the town's tallest roof; the far plane is the ground.
    const zNear = Math.max(zAt(cy - hh, this.sceneTop), zAt(cy + hh, this.sceneTop)) + 1;
    const zFar = Math.min(zAt(cy - hh, SHADOW_LOW), zAt(cy + hh, SHADOW_LOW)) - 1;

    const box = this.shadowBox;
    box.ax.copy(_sx); box.ay.copy(_sy);
    box.x0 = cx - hw; box.x1 = cx + hw; box.y0 = cy - hh; box.y1 = cy + hh;
    const px = light.position.dot(_sx), py = light.position.dot(_sy), pz = light.position.dot(_sz);
    sc.left = cx - hw - px; sc.right = cx + hw - px;
    sc.bottom = cy - hh - py; sc.top = cy + hh - py;
    sc.near = pz - zNear; sc.far = pz - zFar;
    sc.updateProjectionMatrix();
    light.shadow.bias = -SHADOW_BIAS_M / (sc.far - sc.near);

    const yaw = this.currentRotationAngle;
    const key = this.shadowKey;
    if (key[0] !== yaw || key[1] !== cx || key[2] !== cy || key[3] !== w || key[4] !== h) {
      key[0] = yaw; key[1] = cx; key[2] = cy; key[3] = w; key[4] = h;
      this.shadowDirty = true;
    }

    const g = Math.max(w, h) / 8;
    const c = this.cullCam, ck = this.cullKey;
    const l = Math.floor((cx - hw) / g) * g, r = Math.ceil((cx + hw) / g) * g;
    const b = Math.floor((cy - hh) / g) * g, t = Math.ceil((cy + hh) / g) * g;
    const n = -Math.ceil(zNear / g) * g, f = -Math.floor(zFar / g) * g;
    if (ck[0] !== yaw || ck[1] !== l || ck[2] !== r || ck[3] !== b || ck[4] !== t || ck[5] !== n || ck[6] !== f) {
      ck[0] = yaw; ck[1] = l; ck[2] = r; ck[3] = b; ck[4] = t; ck[5] = n; ck[6] = f;
      c.left = l; c.right = r; c.bottom = b; c.top = t; c.near = n; c.far = f;
      c.updateProjectionMatrix();
      c.position.set(0, 0, 0);
      c.quaternion.setFromRotationMatrix(_basis.makeBasis(_sx, _sy, _sz));
      c.updateMatrixWorld(true);
      this.statics.setCasterCamera(c);
    }

    // The batches (colour pass) are culled against the view itself, grown to a grid of an
    // eighth of the zoom and anchored in the world, so the list is rebuilt when the camera
    // crosses a grid line and not on every frame of a pan.
    const e = cam.matrixWorld.elements;
    const vx = cam.position.x * e[0] + cam.position.y * e[1] + cam.position.z * e[2];
    const vy = cam.position.x * e[4] + cam.position.y * e[5] + cam.position.z * e[6];
    const vg = Math.max(1, this.zoom / 8);
    const vl = Math.floor((vx + cam.left) / vg) * vg, vr = Math.ceil((vx + cam.right) / vg) * vg;
    const vb = Math.floor((vy + cam.bottom) / vg) * vg, vt = Math.ceil((vy + cam.top) / vg) * vg;
    const v = this.viewCull, vk = this.viewKey;
    if (vk[0] !== yaw || vk[1] !== vl || vk[2] !== vr || vk[3] !== vb || vk[4] !== vt) {
      vk[0] = yaw; vk[1] = vl; vk[2] = vr; vk[3] = vb; vk[4] = vt;
      v.left = vl; v.right = vr; v.bottom = vb; v.top = vt; v.near = -2000; v.far = 2000;
      v.updateProjectionMatrix();
      v.position.set(0, 0, 0);
      v.quaternion.copy(cam.quaternion);
      v.updateMatrixWorld(true);
      this.statics.setCullCamera(v);
    }
  }

  public setRotationQuadrant(q: number): void {
    this.rotationQuadrant = ((q % 4) + 4) % 4;
    this.targetRotationAngle = (this.rotationQuadrant * Math.PI) / 2;
  }

  public rotateClockwise(): void {
    this.setRotationQuadrant(this.rotationQuadrant + 1);
  }

  public rotateCounterClockwise(): void {
    this.setRotationQuadrant(this.rotationQuadrant - 1);
  }

  public rotateByAngle(deltaRad: number): void {
    this.targetRotationAngle += deltaRad;
    let norm = ((this.targetRotationAngle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    this.rotationQuadrant = Math.round(norm / (Math.PI / 2)) % 4;
  }

  public snapRotationToNearestQuadrant(): void {
    let norm = ((this.targetRotationAngle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    this.rotationQuadrant = Math.round(norm / (Math.PI / 2)) % 4;
    this.targetRotationAngle = this.rotationQuadrant * (Math.PI / 2);
  }

  /** Who the camera is on: the debug-followed citizen, else the focus unless freed. */
  get cameraCitizen(): Citizen | null {
    return this.followingCitizen ?? (this.free ? null : this.focusCitizen);
  }

  /** Back on the focus citizen (after a debug jump or a pan). */
  public recentre(): void {
    this.free = false;
    this.panHold = 0;
    this.panOffset.set(0, 0, 0);
  }

  public panBy(dx: number, dy: number): void {
    this.followingCitizen = null; // Break follow tracking on manual pan
    const invZoom = this.zoom / this.canvas.clientHeight;
    // Screen right and screen down on the ground (the camera sits along (sin yaw, cos yaw));
    // a pixel down covers 1 / sin(pitch) = 1.73 times the ground of a pixel across.
    const yaw = this.currentRotationAngle + Math.PI / 4;
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);

    // Unproject delta screen coordinates
    const wx = (dx * cosY + dy * sinY * 1.732) * invZoom;
    const wz = (-dx * sinY + dy * cosY * 1.732) * invZoom;

    if (this.cameraCitizen) {
      // A look around: held a few seconds, then back on the focus.
      this.panOffset.x += wx; this.panOffset.z += wz;
      const l = Math.hypot(this.panOffset.x, this.panOffset.z), max = this.zoom * 1.5;
      if (l > max) this.panOffset.multiplyScalar(max / l);
      this.panHold = PAN_HOLD;
      return;
    }
    this.targetPos.x += wx;
    this.targetPos.z += wz;
  }

  /** Keep the view's centre on the ground plane: past it the forest skirt (SKIRT m) fills the
   *  view to its corners even at the widest zoom. */
  private clampTarget(): void {
    const t = this.targetPos;
    t.x = Math.max(-GROUND_HALF[0], Math.min(GROUND_HALF[0], t.x));
    t.z = Math.max(-GROUND_HALF[1], Math.min(GROUND_HALF[1], t.z));
  }

  public zoomBy(factor: number): void {
    this.targetZoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, this.targetZoom * factor));
  }

  public jumpTo(x: number, z: number, zoomLevel?: number): void {
    this.followingCitizen = null;
    this.free = true;
    this.targetPos.set(x, 0, z);
    if (zoomLevel) this.targetZoom = zoomLevel;
  }

  /** Jump without the lerp (debug hook / screenshots). quadrant: 0=SW 1=NW 2=NE 3=SE. */
  public snapTo(x: number, z: number, zoomLevel?: number, quadrant?: number): void {
    this.jumpTo(x, z, zoomLevel);
    if (quadrant !== undefined) this.setRotationQuadrant(quadrant);
    this.clampTarget();
    this.currentPos.copy(this.targetPos);
    this.zoom = this.targetZoom;
    this.currentRotationAngle = this.targetRotationAngle;
    this.updateCameraTransform();
  }

  /** Every placed model with its template and world matrix (navigation, building anchors). */
  public placedModels(): PlacedModel[] {
    return this.statics.placed;
  }

  /** Show or hide one placement (the batches and its shadow caster). */
  public setPlacementVisible(i: number, visible: boolean): void {
    if (this.statics.setPlacementVisible(i, visible)) this.shadowDirty = true;
  }

  /** Checks: one placement hidden by the story, handed to the cutaway, drawn in the batches. */
  public placementState(i: number): { hidden: boolean; cut: boolean; drawn: boolean } {
    return this.statics.placementState(i);
  }

  /** World bounds of one placement. */
  public placementBounds(i: number): THREE.Box3 | null {
    return this.statics.bounds[i] ?? null;
  }

  /** One placement's parts (geometry, material, world matrix): outlines, the satchel's view. */
  public placementParts(i: number): readonly PlacedPart[] {
    return this.statics.partsOfPlacement(i);
  }

  /** World positions of every placed instance of a model, in placement order. */
  public findInstances(model: string): Placement[] {
    return this.statics.placements.filter((p) => p.name === model);
  }

  /** Placed instances per loaded building/prop model; models with none are listed as 0.
   *  Characters are placed by CitizenCrowd, not here, so char_* are left out. */
  public placedCounts(): Record<string, number> {
    const counts: Record<string, number> = {};
    for (const name of this.models.keys()) if (!name.startsWith('char_')) counts[name] = 0;
    for (const p of this.statics.placements) if (p.name in counts) counts[p.name]++;
    return counts;
  }

  /** Place a loaded model; drawn once populateCityScene builds the static batches. */
  private put(tmpl: THREE.Object3D | undefined, x: number, y: number, z: number, rotY = 0,
    sx = 1, sy = 1, sz = 1, tint?: Tint, parcelId?: string): void {
    if (!tmpl) return;
    const world = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromAxisAngle(UP, rotY), new THREE.Vector3(sx, sy, sz));
    this.statics.place(tmpl, world, tint, parcelId);
  }

  public updateDayNightLighting(hour: number): void {
    const preset =
      hour >= 5 && hour < 8 ? LIGHT_PRESETS.dawn
      : hour >= 8 && hour < 17 ? LIGHT_PRESETS.noon
      : hour >= 17 && hour < 21 ? LIGHT_PRESETS.dusk
      : LIGHT_PRESETS.night;
    if (preset !== this.activePreset) this.applyLightPreset(preset);
  }

  private activePreset: LightPreset | null = null;

  private applyLightPreset(p: LightPreset): void {
    this.activePreset = p;
    this.dirLight.color.setHex(p.sun);
    this.dirLight.intensity = p.sunI;
    this.hemiLight.color.setHex(p.sky);
    this.hemiLight.groundColor.setHex(p.ground);
    this.hemiLight.intensity = p.hemiI;
    this.ambientLight.color.setHex(p.amb);
    this.ambientLight.intensity = p.ambI;
    this.scene.background = new THREE.Color(p.bg);
    this.river?.setLight(p);
  }

  public triggerSpeechBubble(citizenId: string, text: string, x: number, z: number): void {
    // one bubble per speaker: a new line replaces the one still showing (no stacked bubbles)
    for (let i = this.activeBubbles.length - 1; i >= 0; i--) if (this.activeBubbles[i].id === citizenId) this.activeBubbles.splice(i, 1);
    this.activeBubbles.push({
      id: citizenId,
      text,
      x,
      y: 2.2,
      z,
      timer: 4.5 // seconds
    });
  }

  public updateSpeechBubbles(dt: number): void {
    for (let i = this.activeBubbles.length - 1; i >= 0; i--) {
      this.activeBubbles[i].timer -= dt;
      if (this.activeBubbles[i].timer <= 0) {
        this.activeBubbles.splice(i, 1);
      }
    }
  }

  /**
   * Project 3D world position to 2D canvas screen coordinate
   */
  public worldToScreen(wx: number, wy: number, wz: number): { x: number; y: number } {
    return this.worldToScreenTo(wx, wy, wz, { x: 0, y: 0 });
  }

  /** worldToScreen into `out` (per-frame callers: no allocation). */
  public worldToScreenTo<T extends { x: number; y: number }>(wx: number, wy: number, wz: number, out: T): T {
    const v = this.projV.set(wx, wy, wz).project(this.camera);
    out.x = (v.x * 0.5 + 0.5) * this.canvas.clientWidth;
    out.y = (-(v.y * 0.5) + 0.5) * this.canvas.clientHeight;
    return out;
  }
  private projV = new THREE.Vector3();

  /**
   * Unproject 2D screen coordinate to 3D world position on the ground plane (y = 0)
   */
  public screenToGround(screenX: number, screenY: number): THREE.Vector3 | null {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    this.ndcVec.x = ((screenX - rect.left) / rect.width) * 2 - 1;
    this.ndcVec.y = -(((screenY - rect.top) / rect.height) * 2 - 1);
    this.raycaster.setFromCamera(this.ndcVec, this.camera);
    const intersection = new THREE.Vector3();
    const hit = this.raycaster.ray.intersectPlane(this.groundPlaneMath, intersection);
    return hit ? intersection : null;
  }

  public render(): void {
    // Shadows: the scenery is static and the sun turns with the camera, so the map only
    // changes with the shadow box (fitShadow) or while something that casts is moving: near
    // citizens, door leaves, a building fading in the cutaway. One more redraw after the
    // last of those clears their shadows.
    // A turning mill wheel casts a moving shadow too: redrawn in steps (millCasting).
    this.mills?.update();
    const moving = this.crowd.castsShadows || this.doorsCasting > 0 || this.cutaway.count > 0;
    if (moving || this.shadowMoving || this.shadowDirty || this.millCasting() || this.craneCasting()) {
      this.renderer.shadowMap.needsUpdate = true;
    }
    this.shadowMoving = moving;
    this.shadowDirty = false;
    this.statics.updateCasters();
    this.wind.update(performance.now() * 0.001);
    this.river?.update(this.camera, this.groundView(this.riverView), this.dirLight);
    this.renderer.render(this.scene, this.camera);
  }

  private portraitRig: { cam: THREE.OrthographicCamera; rt: THREE.WebGLRenderTarget; lights: THREE.Light[];
    buf: Uint8Array; big: HTMLCanvasElement; out: HTMLCanvasElement; bg: THREE.Color } | null = null;

  /**
   * A head-and-shoulders portrait of a standing citizen, drawn offscreen from their model as
   * posed this frame (the story game's dialogue panel, src/game/portraits.ts). Only the
   * citizens' meshes are seen (PORTRAIT_LAYER), lit by the portrait's own key and fill lights
   * (on that layer only: the town's render never sees them) against a dark warm ground, from
   * `side` radians off the citizen's front (their faceYaw), near enough that anyone standing a
   * metre or more in front of them is behind the camera. Returns a PNG data URL `px` square,
   * or null (indoors, or drawn on the far path, whose decimated meshes make a crude portrait).
   */
  public renderPortrait(c: Citizen, px = 160, side = 0.5): string | null {
    if (c.hidden || this.crowd.stats().lod !== 0) return null;
    const S = 2; // drawn at twice the size and scaled down (cheap antialiasing)
    let rig = this.portraitRig;
    if (!rig) {
      const cam = new THREE.OrthographicCamera(-0.42, 0.42, 0.42, -0.42, 0.05, 1.6);
      cam.layers.set(PORTRAIT_LAYER);
      const key = new THREE.DirectionalLight(0xfff0dc, 2.6);
      const rim = new THREE.DirectionalLight(0xbcd0ff, 0.9);
      const fill = new THREE.HemisphereLight(0xe8dcc8, 0x3a2e22, 1.1);
      for (const l of [key, rim, fill]) { l.layers.set(PORTRAIT_LAYER); this.scene.add(l); }
      this.scene.add(key.target, rim.target);
      // 8-bit sRGB (no float colour buffer extension needed): three encodes the output to the
      // target's colour space, and the town's LinearToneMapping at exposure 1 is the identity,
      // so the portrait comes out as the town's own frame would.
      const rt = new THREE.WebGLRenderTarget(px * S, px * S, { type: THREE.UnsignedByteType, depthBuffer: true });
      rt.texture.colorSpace = THREE.SRGBColorSpace;
      const big = document.createElement('canvas');
      big.width = big.height = px * S;
      const out = document.createElement('canvas');
      out.width = out.height = px;
      rig = this.portraitRig = { cam, rt, lights: [key, rim, fill], buf: new Uint8Array(px * S * px * S * 4), big, out,
        bg: new THREE.Color(0x2a2017) };
    }
    const { cam, rt, lights, buf, big, out, bg } = rig;
    const yaw = (c.faceYaw ?? 0) + side;
    // the head: 1.55 m over the feet; a rider's y is his hips (simulation setCarried)
    const hx = c.currentX ?? 0, hz = c.currentZ ?? 0, hy = (c.y ?? 0) + (c.pose === 'ride' ? 0.75 : 1.55);
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    cam.position.set(hx + fx * 0.75, hy + 0.05, hz + fz * 0.75);
    cam.lookAt(hx, hy, hz);
    cam.updateMatrixWorld();
    // key from the front-left and above, a cool rim from behind-right
    const [key, rim] = lights as THREE.DirectionalLight[];
    key.position.set(hx + Math.sin(yaw + 0.8) * 3, hy + 2.2, hz + Math.cos(yaw + 0.8) * 3);
    key.target.position.set(hx, hy, hz);
    rim.position.set(hx - Math.sin(yaw - 0.6) * 3, hy + 1.5, hz - Math.cos(yaw - 0.6) * 3);
    rim.target.position.set(hx, hy, hz);
    for (const l of [key, rim, key.target, rim.target]) l.updateMatrixWorld();

    const r = this.renderer;
    const bgWas = this.scene.background, fogWas = this.scene.fog;
    const clear = r.getClearColor(new THREE.Color()), clearA = r.getClearAlpha();
    this.scene.background = bg;
    this.scene.fog = null;
    r.setRenderTarget(rt);
    r.setClearColor(bg, 1);
    r.clear();
    r.render(this.scene, cam);
    r.setRenderTarget(null);
    r.setClearColor(clear, clearA);
    this.scene.background = bgWas;
    this.scene.fog = fogWas;
    const n = px * S;
    r.readRenderTargetPixels(rt, 0, 0, n, n, buf);
    // already sRGB bytes; flipped (GL rows go up)
    const g = big.getContext('2d')!;
    const img = g.createImageData(n, n);
    for (let y = 0; y < n; y++) {
      const src = (n - 1 - y) * n * 4;
      img.data.set(buf.subarray(src, src + n * 4), y * n * 4);
      for (let x = y * n * 4 + 3; x < (y + 1) * n * 4; x += 4) img.data[x] = 255;
    }
    g.putImageData(img, 0, 0);
    const o = out.getContext('2d')!;
    o.imageSmoothingQuality = 'high';
    o.drawImage(big, 0, 0, px, px);
    return out.toDataURL('image/png');
  }

  /**
   * A mill wheel's shadow needs redrawing: its axle is in the shadow box, the view is close
   * enough to see it (zoom < MILL_SHADOW_ZOOM), and it has turned MillWheels.SHADOW_STEP
   * since the last redraw. Redrawing every frame cost ~30% of the frame rate in a forest
   * view (the whole map is redrawn); in steps of ~7 per second the turning reads the same.
   */
  private millCasting(): boolean {
    if (!this.mills || this.zoom >= MILL_SHADOW_ZOOM) return false;
    return this.inShadowBox(this.mills.wheels.map((w) => w.at)) && this.mills.shadowDue();
  }

  /** The quarry cranes' wheels and blocks, likewise in steps (IndustryMachines.shadowDue). */
  private craneCasting(): boolean {
    if (!this.industry?.cranes.length || this.zoom >= MILL_SHADOW_ZOOM) return false;
    return this.inShadowBox(this.industry.casters) && this.industry.shadowDue();
  }

  private inShadowBox(points: readonly THREE.Vector3[]): boolean {
    const b = this.shadowBox;
    for (const p of points) {
      const x = p.x * b.ax.x + p.y * b.ax.y + p.z * b.ax.z, y = p.x * b.ay.x + p.y * b.ay.y + p.z * b.ay.z;
      if (x > b.x0 - 3 && x < b.x1 + 3 && y > b.y0 - 3 && y < b.y1 + 3) return true;
    }
    return false;
  }

  public resize(width: number, height: number): void {
    const isMobile = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0) || window.innerWidth < 768;
    const maxDpr = isMobile ? 1.5 : 2.0;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    this.renderer.setSize(width, height, false);
    this.updateCameraTransform();
  }
}
