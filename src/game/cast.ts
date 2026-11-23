import type { Citizen } from '../types';
import type { SimulationEngine } from '../engine/simulation';
import type { Lines, Speaker } from './lines';
import type { GameStory } from './story';

/**
 * The story cast (RPG M5; docs/story/case_drowned_scribe.md section 4): plan citizens given the
 * story's roles. Each story speaker with a `cast` entry in story/speakers.json names the plan
 * citizen who plays them (by id, with a trade / workplace fallback should the plan change); that
 * citizen is renamed (speakers.json name, the card's trade), given a fixed look (kit, variant
 * choices, slot colours: citizen-crowd.ts applies it over the drawn one) and, where the story
 * needs it, another workplace (the wójt at the town hall, the housekeeper at Mikołaj's
 * lodgings) or a fixed watch (Sędziwój at the Kraków Gate by night).
 *
 * The choice depends only on the plan and speakers.json, so every new game and every load gets
 * the same people looking the same. It runs once, after the simulation is built and before the
 * first frame (the crowd builds its looks then) and before the town is seated (main.ts). The map
 * (citizen id -> speaker id) goes into the story's `cast` and into the save, which checks it on
 * load (a save of another cast is still loaded: the cast of this build wins).
 */
export class Cast {
  /** Speaker id -> citizen. */
  readonly bySpeaker = new Map<string, Citizen>();

  private sim: SimulationEngine;
  private lines: Lines;
  private story: GameStory;

  constructor(sim: SimulationEngine, lines: Lines, story: GameStory) {
    this.sim = sim; this.lines = lines; this.story = story;
  }

  /** Pick, rename and dress the cast. Returns the speakers that found nobody (logged). */
  apply(): string[] {
    const missing: string[] = [];
    const taken = new Set<string>();
    for (const sp of this.lines.allSpeakers) {
      const spec = sp.cast;
      if (!spec) continue;
      const c = this.pick(sp, taken);
      if (!c) { missing.push(sp.id); continue; }
      taken.add(c.id);
      this.dress(c, sp);
      this.bySpeaker.set(sp.id, c);
      this.story.cast.set(c.id, sp.id);
    }
    if (missing.length) console.warn(`[cast] nobody to play: ${missing.join(', ')}`);
    return missing;
  }

  /** The citizen named by id if it still fits the spec (a regenerated plan may give the id to
   *  someone else), else the first free one that does (warned). */
  private pick(sp: Speaker, taken: Set<string>): Citizen | null {
    const spec = sp.cast!;
    const free = (c: Citizen) => !c.controlled && !taken.has(c.id) && !this.story.cast.has(c.id);
    const fits = (c: Citizen) => (!spec.trade || c.trade === spec.trade) && (!spec.work || c.workParcelId === spec.work)
      && (!spec.home || c.homeParcelId === spec.home) && (!spec.sex || c.gender === (spec.sex === 'f' ? 'female' : 'male'))
      && (!spec.watch || c.guildRank === 'guardsman');
    const byId = spec.citizen ? this.sim.citizens.find((c) => c.id === spec.citizen) : undefined;
    if (byId && free(byId) && fits(byId)) return byId;
    if (!spec.trade && !spec.work && !spec.home) return null;
    const c = this.sim.citizens.find((q) => free(q) && fits(q)) ?? null;
    if (c) console.warn(`[cast] ${sp.id}: ${spec.citizen ?? '(no id)'} does not fit any more; ${c.id} plays them`);
    return c;
  }

  private dress(c: Citizen, sp: Speaker): void {
    const spec = sp.cast!;
    c.name = sp.name;
    // shown on the card only: `trade` is the plan's, the key the engine reads
    c.tradeShown = spec.shown ?? sp.trade;
    c.look = { kit: spec.look.kit, choices: { ...spec.look.choices }, colors: { ...spec.look.colors } };
    if (spec.workAt) {
      c.workParcelId = spec.workAt;
      if (spec.task) for (const s of c.schedule) if (s.state === 'WORKING') { s.task = spec.task; s.location = spec.workAt; }
    }
    const i = this.sim.indexOf(c.id);
    if (i >= 0) this.sim.reserved.add(i);
    if (spec.watch && i >= 0 && !this.sim.life.setWatch(i, spec.watch.role, spec.watch.gate)) {
      const msg = `[cast] ${sp.id}: ${c.id} is no guard, so has no watch to keep`;
      if (import.meta.env.DEV) throw new Error(msg);
      console.error(msg);
    }
  }

  /** The cast as a save keeps it (citizen id -> speaker id). */
  state(): Record<string, string> {
    const out: Record<string, string> = {};
    for (const [sp, c] of this.bySpeaker) out[c.id] = sp;
    return out;
  }

  /** Does a saved cast match this one? (A mismatch is logged; this build's cast stays.) */
  matches(saved: Record<string, string> | undefined): boolean {
    if (!saved) return true;
    const now = this.state();
    const ok = Object.entries(saved).every(([cid, sp]) => !this.bySpeaker.has(sp) || now[cid] === sp);
    if (!ok) console.warn('[cast] the save was made with another cast; this build\'s cast is kept');
    return ok;
  }

  citizen(speaker: string): Citizen | null { return this.bySpeaker.get(speaker) ?? null; }

  index(speaker: string): number {
    const c = this.bySpeaker.get(speaker);
    return c ? this.sim.indexOf(c.id) : -1;
  }
}
