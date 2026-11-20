import type { WorkPose } from '../work-anims';

/** Listening in a conversation (src/game/conversation.ts): still, the head on the speaker
 *  with a slight tilt and a small nod now and then, the arms easy. */
export default function listen(t: number, p: WorkPose): void {
  const u = (t / 4.3) % 1;
  p.headPitch = 0.05 + (u > 0.8 ? 0.12 * Math.sin(((u - 0.8) / 0.2) * Math.PI) : 0);
  p.headYaw = 0.04 * Math.sin(t * 0.6);
  p.armL = 0.02 + Math.sin(t * 2.2) * 0.02;
  p.armR = -0.02 - Math.sin(t * 2.2) * 0.02;
  p.lean = 0;
}
