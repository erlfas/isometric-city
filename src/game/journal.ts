import { L } from './lines';
import type { GameStory, StorySource } from './story';

/**
 * Jan's journal (docs/rpg_plan.md section 1 "Journal", M4; case section 5): the clues he has
 * found with their source, the people of the story he has met with what they claimed, and the
 * council's proof-set check. The case's data is story/case.json (clues C1-C13 with the question
 * they answer, the proof sets, the named places), copied to /story/ by scripts/build_story.mjs;
 * every text is a line id. src/game/ui/journal-panel.ts shows it.
 *
 * - A clue (Ink `add_clue`) is written in with where it came from: the story's `source` at that
 *   moment (the person talked to, the hotspot or the item looked at, story.ts), the day, the
 *   canonical hour and the named place Jan stood at (case.json `places`, first within reach).
 * - A person is written in the first time a conversation with a story speaker opens (not the
 *   ambient townsfolk), with where and when; Ink `journal(line)` adds what they claimed.
 * - The proof sets: each is shown when one of its `any` lists is wholly found; the full proof is
 *   the motive and the link or the opportunity; the best adds the case's `best` clue (C13).
 * State is plain data (`state` / `restore`) for the save.
 */
export interface CaseClue { id: string; text: string; question: string; key?: boolean }
export interface CaseQuestion { id: string; title: string }
export interface ProofSet { id: string; title: string; need: string; any: string[][] }
export interface CasePlace { id: string; name: string; x: number; z: number; r: number }
export interface CaseData { questions: CaseQuestion[]; clues: CaseClue[]; proof: ProofSet[]; best: string; places: CasePlace[] }

/** When and where something was written in: day (1 = the arrival), hour, place id (case.json). */
export interface Stamp { day: number; hour: number; place: string | null }
export interface ClueEntry extends Stamp { id: string; source: StorySource | null }
export interface PersonEntry extends Stamp {
  /** Story speaker id (speakers.json); `citizen` the citizen cast as them. */
  speaker: string; citizen: string;
  /** Line ids of what they claimed, in order (Ink journal()). */
  claims: string[];
}
export interface JournalState { clues: ClueEntry[]; people: PersonEntry[]; unread: boolean }

export type Verdict = 'none' | 'motive' | 'partial' | 'full' | 'best';
export interface ProofRow { set: ProofSet; met: boolean; by: string[] }

export async function loadCase(base = '/story/'): Promise<CaseData> {
  return fetch(`${base}case.json`).then((r) => r.json() as Promise<CaseData>);
}

/** The canonical hour a time of day falls in (the bells of plan.bellHours). */
export function bellOf(hour: number): string {
  const h = ((hour % 24) + 24) % 24;
  return h < 5 ? 'night' : h < 7 ? 'matins' : h < 9 ? 'prime' : h < 12 ? 'terce' : h < 15 ? 'sext'
    : h < 18 ? 'nones' : h < 21 ? 'vespers' : 'compline';
}

const TIME_LINES: Record<string, string> = {
  night: 'time.night', matins: 'time.matins', prime: 'time.prime', terce: 'time.terce', sext: 'time.sext',
  nones: 'time.nones', vespers: 'time.vespers', compline: 'time.compline',
};

/** "at terce" (the time.<bell> line). */
export function timeText(hour: number): string { return L(TIME_LINES[bellOf(hour)]); }

export class Journal {
  readonly data: CaseData;
  clues: ClueEntry[] = [];
  people: PersonEntry[] = [];
  /** Something was written in since the journal was last opened (the button's mark). */
  unread = false;
  /** Something was written in (the panel redraws; the save asks for a moment). */
  onChange: ((what: 'clue' | 'person' | 'claim') => void) | null = null;
  private clueDefs = new Map<string, CaseClue>();
  /** Now: day, hour, where Jan stands (set by main.ts). */
  now: () => { day: number; hour: number; x: number; z: number } = () => ({ day: 1, hour: 10, x: 0, z: 0 });
  /** The person Jan is talking to now (their story speaker id and citizen id), or null. */
  talkingTo: () => { speaker: string; citizen: string } | null = () => null;

  constructor(data: CaseData, story: GameStory) {
    this.data = data;
    for (const c of data.clues) this.clueDefs.set(c.id, c);
    const clue = story.onClue;
    story.onClue = (id) => { clue?.(id); this.addClue(id, story.source); };
    story.onNote = (line) => this.addClaim(line);
  }

  clueDef(id: string): CaseClue | null { return this.clueDefs.get(id) ?? null; }

  /** The named place (case.json) a point is at: the first within its reach. */
  placeAt(x: number, z: number): string | null {
    for (const p of this.data.places) if (Math.hypot(x - p.x, z - p.z) <= p.r) return p.id;
    return null;
  }

  placeName(id: string | null): string {
    const p = id ? this.data.places.find((q) => q.id === id) : null;
    return p ? L(p.name) : '';
  }

  private stamp(): Stamp {
    const n = this.now();
    return { day: n.day, hour: Math.round(n.hour * 100) / 100, place: this.placeAt(n.x, n.z) };
  }

  /** A clue found (once; the story keeps the set too). */
  addClue(id: string, source: StorySource | null): boolean {
    if (this.clues.some((c) => c.id === id)) return false;
    this.clues.push({ id, source: source ? { ...source } : null, ...this.stamp() });
    this.unread = true;
    this.onChange?.('clue');
    return true;
  }

  /** A story speaker met (the first conversation). */
  meet(speaker: string, citizen: string): boolean {
    if (this.people.some((p) => p.speaker === speaker)) return false;
    this.people.push({ speaker, citizen, claims: [], ...this.stamp() });
    this.unread = true;
    this.onChange?.('person');
    return true;
  }

  /** What the person talked to now claimed (Ink journal(line)). */
  addClaim(line: string): void {
    const t = this.talkingTo();
    if (!t) return;
    this.meet(t.speaker, t.citizen);
    const p = this.people.find((q) => q.speaker === t.speaker)!;
    if (p.claims.includes(line)) return;
    p.claims.push(line);
    this.unread = true;
    this.onChange?.('claim');
  }

  has(id: string): boolean { return this.clues.some((c) => c.id === id); }

  /** The proof sets against what has been found. */
  proof(): ProofRow[] {
    return this.data.proof.map((set) => {
      const hit = set.any.find((all) => all.every((c) => this.has(c)));
      // the clues found that go towards it, met or not
      const by = [...new Set(set.any.flat())].filter((c) => this.has(c));
      return { set, met: !!hit, by: hit ? [...hit] : by };
    });
  }

  /** The council's test (case section 5): motive and (link or opportunity); best with C13. */
  verdict(): Verdict {
    const rows = this.proof();
    const met = (id: string) => rows.find((r) => r.set.id === id)?.met ?? false;
    const motive = met('motive'), other = met('link') || met('opportunity');
    if (motive && other) return this.has(this.data.best) ? 'best' : 'full';
    if (motive) return 'motive';
    if (other) return 'partial';
    return 'none';
  }

  state(): JournalState {
    return {
      clues: this.clues.map((c) => ({ ...c, source: c.source ? { ...c.source } : null })),
      people: this.people.map((p) => ({ ...p, claims: [...p.claims] })),
      unread: this.unread,
    };
  }

  /** From a save: entries of unknown clues are dropped. */
  restore(s: JournalState | undefined): void {
    this.clues = (s?.clues ?? []).filter((c) => this.clueDefs.has(c.id)).map((c) => ({ ...c, source: c.source ? { ...c.source } : null }));
    this.people = (s?.people ?? []).map((p) => ({ ...p, claims: [...(p.claims ?? [])] }));
    this.unread = !!s?.unread;
  }
}
