import type { WorkPose } from '../work-anims';

/** Speaking in a conversation (the story game's shared talking loop, src/game/conversation.ts):
 *  the right hand comes up with the phrases, the head bobs lightly with the words and looks
 *  at the listener (no slow look-around). Calmer than the market `gossip`. */
export default function talk(t: number, p: WorkPose): void {
  const u = (t / 2.6) % 1;
  const phrase = u < 0.7 ? Math.sin((u / 0.7) * Math.PI) : 0;
  p.armR = -0.12 - 0.42 * phrase - 0.06 * Math.sin(t * 5.3) * phrase;
  p.armL = -0.06 - 0.12 * phrase;
  p.headPitch = 0.03 * Math.sin(t * 7.1) + 0.02;
  p.headYaw = 0.06 * Math.sin(t * 0.9);
  p.lean = 0.02 * phrase;
}
