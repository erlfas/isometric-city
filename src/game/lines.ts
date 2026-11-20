import type { Soundscape } from '../engine/audio';

/**
 * Every spoken or displayed line of the story game, by id (docs/rpg_plan.md section 1: all
 * text in JSON, Ink holds only ids). story/lines.en.json and story/speakers.json are copied
 * to /story/ by scripts/build_story.mjs. A line plays its recorded voice when it has one
 * (voice.file, paced by voice.durationMs); otherwise it stays for a reading time.
 */
export interface LineVoice { voiceId: string; file: string; durationMs: number }
export interface Line { id: string; speaker: string; text: string; voice: LineVoice }
export interface Speaker {
  id: string; name: string; trade: string; voiceDescription: string;
  /** Story speakers: the knot their conversations start at (story.ts). */
  knot?: string;
  /** Ambient speakers: the name and trade shown are the citizen's own. */
  ambient?: boolean;
  voiceId?: string;
}

/** Reading time (ms) for an unvoiced line: a pause, then a little per character. */
export function readingMs(text: string): number {
  return Math.min(14000, 1600 + text.length * 55);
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

  speaker(id: string): Speaker | null { return this.speakers.get(id) ?? null; }

  get allSpeakers(): Speaker[] { return [...this.speakers.values()]; }

  /** Play the line's voice if it has one; returns how long (ms) the line should stay. */
  play(line: Line, audio: Soundscape | null): number {
    const v = line.voice;
    if (v.file && v.durationMs > 0 && audio?.playVoice(v.file)) return v.durationMs + 500;
    return readingMs(line.text);
  }
}
