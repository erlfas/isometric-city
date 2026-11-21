import type { Citizen } from '../types';
import type { ThreeIsometricRenderer } from '../engine/three-renderer';
import type { Soundscape } from '../engine/audio';
import { readingMs, type Lines } from './lines';

/** A remark stays for its reading time, a little shorter than a dialogue line's. */
const READ_SCALE = 0.85;
/** Remarks kept in `history` (checks). */
const HISTORY = 200;

/**
 * Jan's remarks: what he says on picking something up, looking at something, using a thing on
 * something, putting two together (story/items.ink pick_up / examine / use_on / combine). One
 * at a time in a speech bubble over his head, each for its voice (lines.en.json voice slot) or
 * a reading time (the bubble takes no clicks: the things around Jan are clicked through it).
 * While the satchel is open they are shown in it instead (`sink`), beside the item. Plain DOM,
 * kept in place each frame.
 */
export class Remarks {
  readonly el: HTMLDivElement;
  /** The remarks shown, in order (checks; the last HISTORY). */
  readonly history: string[] = [];
  /** The satchel open: it shows the remark (true) instead of the bubble. Null text: none. */
  sink: ((text: string | null) => boolean) | null = null;
  private queue: string[] = [];
  private current: string | null = null;
  private left = 0;
  private token = 0;
  /** audio.voiceSerial of the remark's voice playing (-1: none). */
  private voice = -1;
  private w = 0;
  private h = 0;
  private p = { x: 0, y: 0 };
  private jan: Citizen;
  private lines: Lines;
  private audio: Soundscape;

  constructor(jan: Citizen, lines: Lines, audio: Soundscape, parent: HTMLElement = document.body) {
    this.jan = jan; this.lines = lines; this.audio = audio;
    const el = document.createElement('div');
    el.className = 'jan-remark'; // pointer-events: none: taps reach what stands around Jan
    el.style.display = 'none';
    parent.appendChild(el);
    this.el = el;
  }

  /** Say these lines after whatever is being said. */
  say(ids: string[]): void {
    if (!ids.length) return;
    this.queue.push(...ids);
    if (!this.current) this.next();
  }

  /** The remark showing now (its id), or null. */
  get now(): string | null { return this.current; }
  get busy(): boolean { return !!this.current || this.queue.length > 0; }
  /** The bubble's height over Jan now (px; 0 when none shows): a toast over him goes above it. */
  get height(): number { return this.current && this.el.style.display !== 'none' ? this.h : 0; }

  /** Stop talking (Jan walks off, a conversation opens). Only his own remark's voice is
   *  stopped: a conversation's first line may be playing already. */
  clear(): void {
    this.queue.length = 0;
    if (this.current && this.voice >= 0) this.audio.stopVoice(this.voice);
    this.voice = -1;
    this.current = null;
    this.token++;
    this.show(null);
  }

  private next(): void {
    const id = this.queue.shift() ?? null;
    if (this.voice >= 0) this.audio.stopVoice(this.voice);
    this.voice = -1;
    this.current = id;
    this.token++;
    if (!id) { this.show(null); return; }
    const line = this.lines.get(id);
    this.history.push(id);
    if (this.history.length > HISTORY) this.history.splice(0, this.history.length - HISTORY);
    this.show(line.text);
    this.left = (readingMs(line.text) * READ_SCALE) / 1000;
    const voice = this.lines.voiceFor(line, this.jan.gender);
    if (voice) {
      const token = this.token;
      const ok = this.audio.playVoice(voice.file, {
        playing: () => { if (token === this.token) this.left = voice.durationMs / 1000 + 0.6; },
        ended: () => { if (token === this.token) this.left = Math.min(this.left, 0.3); },
      });
      if (ok) {
        this.voice = this.audio.voiceSerial;
        this.left = Math.max(this.left, voice.durationMs / 1000 + 0.6);
      }
    }
  }

  private show(text: string | null): void {
    if (this.sink?.(text)) { this.el.style.display = 'none'; return; }
    if (text === null) { this.el.style.display = 'none'; return; }
    this.el.textContent = text;
    this.el.style.display = '';
    this.el.classList.remove('pop');
    // its size once per remark (read again every frame it was a layout read a frame)
    this.w = this.el.offsetWidth;
    this.h = this.el.offsetHeight;
    this.el.classList.add('pop');
  }

  update(renderer: ThreeIsometricRenderer, dt: number): void {
    if (!this.current) return;
    this.left -= dt;
    if (this.left <= 0) { this.next(); return; }
    if (this.el.style.display === 'none') return;
    const c = this.jan;
    const p = renderer.worldToScreenTo(c.currentX ?? 0, (c.y ?? 0) + 2.3, c.currentZ ?? 0, this.p);
    const half = this.w / 2 + 6;
    const x = Math.min(window.innerWidth - half, Math.max(half, p.x));
    const y = Math.max(this.h + 70, p.y);
    this.el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -100%)`;
  }
}
