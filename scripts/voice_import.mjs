// Write voice files back into story/lines.en.json: for every public/voice/<id>.mp3 whose id
// is a line, set voice.file ("/voice/<id>.mp3") and voice.durationMs (read from the MP3's
// frames; the game paces the line by it), and voice.voiceId from the speaker's `voiceId` in
// speakers.json when there is one. Lines whose file has gone get their voice cleared with
// --prune. Only works on the data: no API call.
//
// usage: node scripts/voice_import.mjs [--dir public/voice] [--dry-run] [--prune]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf(name); return i < 0 ? dflt : args[i + 1]; };
const dir = path.resolve(ROOT, opt('--dir', 'public/voice'));
const dry = args.includes('--dry-run');
const prune = args.includes('--prune');
const LINES = path.join(ROOT, 'story', 'lines.en.json');

const BITRATE = { // kbps by [version 1 | 2/2.5][layer 1..3], index 1..14
  '1-1': [32, 64, 96, 128, 160, 192, 224, 256, 288, 320, 352, 384, 416, 448],
  '1-2': [32, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 384],
  '1-3': [32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
  '2-1': [32, 48, 56, 64, 80, 96, 112, 128, 144, 160, 176, 192, 224, 256],
  '2-2': [8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
};
BITRATE['2-3'] = BITRATE['2-2'];
const RATE = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };

/** Duration of an MPEG audio file in ms, by walking its frames (CBR and VBR alike). */
export function mp3DurationMs(buf) {
  let p = 0;
  if (buf.length > 10 && buf.toString('latin1', 0, 3) === 'ID3') {
    const size = ((buf[6] & 0x7f) << 21) | ((buf[7] & 0x7f) << 14) | ((buf[8] & 0x7f) << 7) | (buf[9] & 0x7f);
    p = 10 + size + (buf[5] & 0x10 ? 10 : 0);
  }
  let seconds = 0, frames = 0;
  while (p + 4 <= buf.length) {
    if (buf[p] !== 0xff || (buf[p + 1] & 0xe0) !== 0xe0) { p++; continue; }
    const ver = (buf[p + 1] >> 3) & 3, layer = 4 - ((buf[p + 1] >> 1) & 3);
    const bi = buf[p + 2] >> 4, si = (buf[p + 2] >> 2) & 3, pad = (buf[p + 2] >> 1) & 1;
    if (ver === 1 || layer === 4 || bi === 0 || bi === 15 || si === 3) { p++; continue; }
    const kbps = BITRATE[`${ver === 3 ? 1 : 2}-${layer}`][bi - 1];
    const rate = RATE[ver][si];
    const samples = layer === 1 ? 384 : layer === 3 && ver !== 3 ? 576 : 1152;
    const len = layer === 1 ? (Math.floor((12 * kbps * 1000) / rate) + pad) * 4
      : Math.floor((samples / 8) * kbps * 1000 / rate) + pad;
    if (len < 4) { p++; continue; }
    seconds += samples / rate;
    frames++;
    p += len;
  }
  return frames ? Math.round(seconds * 1000) : 0;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const lines = JSON.parse(fs.readFileSync(LINES, 'utf8'));
  const speakers = JSON.parse(fs.readFileSync(path.join(ROOT, 'story', 'speakers.json'), 'utf8'));
  const voiceOf = new Map(speakers.map((s) => [s.id, s.voiceId ?? '']));
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.mp3')) : [];
  const byId = new Map(lines.map((l) => [l.id, l]));
  let set = 0, cleared = 0;
  const unknown = [];
  for (const f of files) {
    const id = f.slice(0, -4);
    const l = byId.get(id);
    if (!l) { unknown.push(f); continue; }
    const durationMs = mp3DurationMs(fs.readFileSync(path.join(dir, f)));
    l.voice = { voiceId: voiceOf.get(l.speaker) || l.voice?.voiceId || '', file: `/voice/${f}`, durationMs };
    set++;
    console.log(`${id.padEnd(34)} ${String(durationMs).padStart(6)} ms`);
  }
  if (prune) {
    const have = new Set(files.map((f) => f.slice(0, -4)));
    for (const l of lines) {
      if (l.voice?.file && !have.has(l.id)) { l.voice = { voiceId: '', file: '', durationMs: 0 }; cleared++; }
    }
  }
  for (const f of unknown) console.warn(`voice_import: ${f} matches no line id (ignored)`);
  if (!dry && (set || cleared)) {
    // One entry per line, a blank line between groups (first two id segments), as written by hand.
    let out = '[\n', prev = '';
    lines.forEach((l, k) => {
      const group = l.id.split('.').slice(0, 2).join('.');
      if (k && group !== prev && group.split('.')[0] !== prev.split('.')[0]) out += '\n';
      prev = group;
      const v = l.voice ?? { voiceId: '', file: '', durationMs: 0 };
      out += `  { "id": ${JSON.stringify(l.id)}, "speaker": ${JSON.stringify(l.speaker)}, "text": ${JSON.stringify(l.text)}, `
        + `"voice": { "voiceId": ${JSON.stringify(v.voiceId)}, "file": ${JSON.stringify(v.file)}, "durationMs": ${v.durationMs} } }`
        + (k < lines.length - 1 ? ',' : '') + '\n';
    });
    fs.writeFileSync(LINES, out + ']\n');
  }
  console.log(`voice_import: ${set} set, ${cleared} cleared${dry ? ' (dry run, nothing written)' : ''} from ${path.relative(ROOT, dir)}`);
}
