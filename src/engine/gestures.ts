import type { WorkPose } from './work-anims';

/**
 * One-off gestures played over a standing citizen's pose (Citizen.gesture; the story's
 * `# gesture:<name>` tags, src/game/conversation.ts). The kits pivot each arm at the shoulder
 * and the head at the neck about one axis (pitch), plus head yaw and a lean at the hips
 * (work-anims.ts WorkPose), so the gestures are built from those: a shrug is both forearms
 * out with the head tilted back, crossing oneself is the right hand to the brow and down to
 * the chest, a point is the left arm raised forward and held. Turning away also turns the
 * body (`turn`, radians added to the facing), which the caller applies.
 *
 * `pose(t, p, w)`: t = seconds into the gesture, w = its envelope (0..1, eased in and out),
 * blend the gesture into p by w.
 */
export interface Gesture {
  /** Length (s). */
  dur: number;
  pose(t: number, p: WorkPose, w: number): void;
  /** Extra heading (radians) at time t, for gestures that turn the body. */
  turn?(t: number): number;
}

const mix = (a: number, b: number, w: number) => a + (b - a) * w;
/** Smooth 0 -> 1 -> 0 over [0, dur] with `edge` s ramps. */
export function envelope(t: number, dur: number, edge = 0.3): number {
  if (t <= 0 || t >= dur) return 0;
  const k = Math.min(1, t / edge, (dur - t) / edge);
  return k * k * (3 - 2 * k);
}

export const GESTURES: Record<string, Gesture> = {
  nod: {
    dur: 1.1,
    pose(t, p, w) {
      // two dips of the head
      p.headPitch = mix(p.headPitch, 0.32 * Math.max(0, Math.sin(t * Math.PI * 2 / 0.55)), w);
      p.headYaw = mix(p.headYaw, 0, w);
    },
  },
  shrug: {
    dur: 1.4,
    pose(_t, p, w) {
      p.armL = mix(p.armL, -0.55, w);
      p.armR = mix(p.armR, -0.55, w);
      p.headPitch = mix(p.headPitch, -0.18, w);
      p.headYaw = mix(p.headYaw, 0.12, w);
      p.lean = mix(p.lean, -0.05, w);
    },
  },
  cross: {
    dur: 2.2,
    pose(t, p, w) {
      // brow, breast, then down (the shoulder pitch carries the hand up and down the body)
      const u = t / 2.2;
      const arm = u < 0.35 ? -2.3 : u < 0.6 ? -1.25 : -0.9;
      p.armR = mix(p.armR, arm, w);
      p.headPitch = mix(p.headPitch, 0.18, w);
      p.headYaw = mix(p.headYaw, 0, w);
      p.lean = mix(p.lean, 0.04, w);
    },
  },
  point: {
    dur: 2.4,
    // the left arm: the right hand holds the tool or weapon (a guard's halberd)
    pose(_t, p, w) {
      p.armL = mix(p.armL, -1.5, w);
      p.headYaw = mix(p.headYaw, 0, w);
      p.headPitch = mix(p.headPitch, -0.05, w);
    },
  },
  turn_away: {
    dur: 2.6,
    pose(_t, p, w) {
      p.headPitch = mix(p.headPitch, 0.2, w);
      p.headYaw = mix(p.headYaw, 0, w);
      p.armL = mix(p.armL, -0.1, w);
      p.armR = mix(p.armR, -0.1, w);
    },
    turn: (t) => 2.0 * envelope(t, 2.6, 0.5),
  },
  // Picking something up (the story's items, src/game/items-play.ts): bending from the hips
  // to the ground, the right hand down to it and back; reaching across a table or a chest.
  reach_ground: {
    dur: 1.4,
    pose(t, p, w) {
      // A crouch: the figure sinks (bob) with one thigh forward and the other back, as on
      // one knee (the legs are one piece each: no knee joint), the body bent well forward at
      // the hips, the right hand down to the ground in front of him and the left arm (his
      // book) tucked back against his side. lean > 0 bends forward; an arm's pitch is relative
      // to the body (< 0 forward).
      const k = envelope(t, 1.4, 0.5);
      p.lean = mix(p.lean, 0.95 * k, w);
      p.bob = mix(p.bob, -0.2 * k, w);
      p.legL = mix(p.legL, -0.5 * k, w);
      p.legR = mix(p.legR, 0.2 * k, w);
      p.armR = mix(p.armR, -0.6 * k, w);
      p.armL = mix(p.armL, 0.3 * k, w);
      p.headPitch = mix(p.headPitch, 0.4, w);
      p.headYaw = mix(p.headYaw, 0, w);
    },
  },
  reach_table: {
    dur: 1.0,
    pose(t, p, w) {
      // leaning over the table, the right arm out across it, the book kept back at his side
      // (items-play.ts also draws him up to 0.45 m nearer while it plays)
      const k = envelope(t, 1.0, 0.35);
      p.lean = mix(p.lean, 0.42 * k, w);
      p.armR = mix(p.armR, -1.2 * k, w);
      p.armL = mix(p.armL, 0.25 * k, w);
      p.headPitch = mix(p.headPitch, 0.35, w);
      p.headYaw = mix(p.headYaw, 0, w);
    },
  },
  // Getting up on a horse (src/game/riding.ts; played forwards to mount, backwards to get
  // down): both hands up to the pommel and the mane, the left foot raised into the stirrup,
  // leaning in to the horse's side; the swing over is the rider's own move to the saddle.
  mount: {
    dur: 1.2,
    pose(t, p, w) {
      const k = envelope(t, 1.2, 0.25);
      p.armL = mix(p.armL, -1.6 * k, w);
      p.armR = mix(p.armR, -1.4 * k, w);
      p.legL = mix(p.legL, -0.9 * k, w);
      p.legR = mix(p.legR, 0.1 * k, w);
      p.lean = mix(p.lean, 0.15 * k, w);
      p.headPitch = mix(p.headPitch, -0.15 * k, w);
      p.headYaw = mix(p.headYaw, 0, w);
    },
  },
};

/** The gesture's pose over p for a citizen standing still (citizen-crowd.ts). */
export function applyGesture(g: { name: string; t: number }, p: WorkPose): void {
  const def = GESTURES[g.name];
  if (!def) return;
  const w = envelope(g.t, def.dur);
  if (w > 0) def.pose(g.t, p, w);
}
