/**
 * Every spoken or displayed line of the story game, by id (docs/rpg_plan.md section 1: all
 * text in JSON, Ink holds only ids). story/lines.en.json and story/speakers.json are copied
 * to /story/ by scripts/build_story.mjs. A line plays its recorded voice when it has one
 * (voice.file, or the variant for the citizen's sex: voice.variants.m / .f, for ambient
 * speakers cast either way); otherwise it stays for a reading time.
 *
 * All game text goes through `L(id)` (UI labels, toasts, hints, fallbacks): the story lint
 * checks that every literal id passed to it exists. `hintText(id)` picks the device's wording
 * (`<id>.touch` on a touch screen, `<id>.keys` otherwise) when the line has both.
 */
export interface LineVoice { voiceId: string; file: string; durationMs: number }
export interface Line {
  id: string; speaker: string; text: string;
  voice: LineVoice & { variants?: Partial<Record<'m' | 'f', LineVoice>> };
}
export interface Speaker {
  id: string; name: string; trade: string; voiceDescription: string;
  /** Story speakers: the knot their conversations start at (story.ts). */
  knot?: string;
  /** Ambient speakers: the name and trade shown are the citizen's own. */
  ambient?: boolean;
  voiceId?: string;
  /** Ambient speakers cast for either sex: a voice per variant (voice_export writes both). */
  variants?: { m?: { voiceId: string }; f?: { voiceId: string } };
  /** The story cast (M5, src/game/cast.ts): which plan citizen plays them, and how they look. */
  cast?: CastSpec;
}

/** speakers.json `cast`: the plan citizen (by id, if it still fits `trade` / `work` / `home` /
 *  `sex` and, with `watch`, is a guardsman; else the first free citizen that does), what the
 *  story changes about them, and their fixed look (citizen-crowd.ts look). */
export interface CastSpec {
  citizen?: string;
  /** What the citizen must be (checked on the id, and the fallback search): this trade,
   *  workplace, home, sex. At least one of trade / work / home, so there is a fallback. */
  trade?: string; work?: string; home?: string; sex?: 'm' | 'f';
  /** The trade shown on the card (else speakers.json `trade`). */
  shown?: string;
  /** Where they work now (a parcel or landmark id), if not the plan's. */
  workAt?: string;
  /** What their work is called (the schedule's WORKING task), with workAt. */
  task?: string;
  /** A guard's watch: day or night, and the gate. */
  watch?: { role: 'guard_day' | 'guard_night'; gate: string | null };
  look: { kit: string; choices?: Record<string, string>; colors?: Record<string, string> };
}

/** Reading time (ms) for an unvoiced line paced on its own: a pause, then a little per character. */
export function readingMs(text: string): number {
  return Math.min(16000, 1600 + text.length * 70);
}

/** A touch screen (no hover, a coarse pointer): hints speak of tapping, not keys. */
export function touchDevice(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(hover: none) and (pointer: coarse)').matches;
}

let current: Lines | null = null;

/** The text of a line id (UI labels, toasts, hints). */
export function L(id: string): string {
  return current ? current.text(id) : `[${id}]`;
}

export class Lines {
  private lines = new Map<string, Line>();
  private speakers = new Map<string, Speaker>();

  static async load(base = '/story/'): Promise<Lines> {
    const [lines, speakers] = await Promise.all([
      fetch(`${base}lines.en.json`).then((r) => r.json() as Promise<Line[]>),
      fetch(`${base}speakers.json`).then((r) => r.json() as Promise<Speaker[]>),
    ]);
    const out = new Lines();
    for (const l of lines) out.lines.set(l.id, l);
    for (const s of speakers) out.speakers.set(s.id, s);
    current = out;
    return out;
  }

  has(id: string): boolean { return this.lines.has(id); }

  /** The line (a visible placeholder for an unknown id: the story lint should have caught it). */
  get(id: string): Line {
    const l = this.lines.get(id);
    if (l) return l;
    console.warn(`[lines] unknown line id ${id}`);
    return { id, speaker: '', text: `[${id}]`, voice: { voiceId: '', file: '', durationMs: 0 } };
  }

  text(id: string): string { return this.get(id).text; }

  /** A controls hint in the device's wording: `<id>.touch` / `<id>.keys` when there are both. */
  hintText(id: string): string {
    const v = `${id}.${touchDevice() ? 'touch' : 'keys'}`;
    return this.lines.has(v) ? this.text(v) : this.text(id);
  }

  speaker(id: string): Speaker | null { return this.speakers.get(id) ?? null; }

  get allSpeakers(): Speaker[] { return [...this.speakers.values()]; }

  /** The recorded voice for a line said by someone of this sex (the variant if there is one), or null. */
  voiceFor(line: Line, gender: 'male' | 'female' | string | undefined): LineVoice | null {
    const v = line.voice;
    const alt = v.variants?.[gender === 'female' ? 'f' : 'm'];
    if (alt?.file && alt.durationMs > 0) return alt;
    return v.file && v.durationMs > 0 ? v : null;
  }
}
