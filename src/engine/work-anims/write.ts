import type { WorkPose } from '../work-anims';

/** Scribe (Jan, char_scribe): the wax tablet held up in the left hand, both hands drawn in
 *  across the body (armYaw), the stylus scratching short lines along it; at the end of a line
 *  the hand goes back, and now and then he lifts his head to think. */
export default function write(t: number, p: WorkPose): void {
  const u = (t / 9) % 1;
  const think = u > 0.78 ? Math.sin(((u - 0.78) / 0.22) * Math.PI) : 0;
  const line = (t / 2.2) % 1; // one line of writing, then the hand goes back
  const along = line < 0.85 ? line / 0.85 : 1 - (line - 0.85) / 0.15;
  const scratch = line < 0.85 ? Math.sin(t * 19) * 0.025 : 0;
  p.armL = -0.84 + 0.03 * Math.sin(t * 0.7);
  p.armYawL = 0.5;
  p.armR = -0.78 + scratch * (1 - think) + 0.2 * think;
  p.armYawR = 0.4 + 0.16 * along * (1 - think);
  p.headPitch = 0.6 - 0.4 * think;
  p.headYaw = (0.08 - 0.1 * along) * (1 - think) + 0.12 * think;
  p.lean = 0.06;
}
