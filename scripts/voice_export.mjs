// Lines grouped per speaker (and per voice variant, m / f, for speakers cast either way), for batch text-to-speech (docs/rpg_plan.md section 1: voices
// later, e.g. ElevenLabs). Writes one JSON file per speaker: the speaker (name, trade, voice
// description, voiceId if speakers.json has one) and its lines, each with the file name the
// game expects (public/voice/<id>.mp3). After generating the audio, run voice_import.mjs.
// Only works on the data: no API call.
//
// usage: node scripts/voice_export.mjs [--out voice_export] [--missing] [--speaker id]
//   --missing   only lines that have no voice file yet
//   --speaker   only this speaker
// Lines with no speaker (controls hints, narration toasts) and choice labels are not
// exported: nobody speaks them. Jan is listed but marked unvoiced (plan: no voice acting).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf(name); return i < 0 ? dflt : args[i + 1]; };
const outDir = path.resolve(opt('--out', 'voice_export'));
const missingOnly = args.includes('--missing');
const only = opt('--speaker', null);

const lines = JSON.parse(fs.readFileSync(path.join(ROOT, 'story', 'lines.en.json'), 'utf8'));
const speakers = JSON.parse(fs.readFileSync(path.join(ROOT, 'story', 'speakers.json'), 'utf8'));
/** Not spoken aloud: choice labels (Jan's options) and lines without a speaker. */
const spoken = (l) => l.speaker && !l.id.startsWith('choice.');

fs.mkdirSync(outDir, { recursive: true });
let files = 0, total = 0;
for (const s of speakers) {
  if (only && s.id !== only) continue;
  // A speaker cast for either sex (speakers.json `variants`) is recorded twice: a man's and a
  // woman's voice, one file each (`<speaker>.m.json` -> public/voice/<id>.m.mp3, and .f); the
  // game picks by the citizen who says it (lines.ts voiceFor).
  const takes = s.variants ? Object.keys(s.variants).filter((k) => k === 'm' || k === 'f') : [null];
  for (const k of takes) {
    const has = (l) => (k ? !!l.voice.variants?.[k]?.file : !!l.voice.file);
    const mine = lines.filter((l) => l.speaker === s.id && spoken(l) && (!missingOnly || !has(l)));
    if (!mine.length) continue;
    const out = {
      speaker: { id: s.id, name: s.name, trade: s.trade, voiceDescription: s.voiceDescription,
        variant: k ?? undefined, sex: k === 'm' ? 'male' : k === 'f' ? 'female' : undefined,
        voiceId: (k ? s.variants[k]?.voiceId : s.voiceId) ?? '', voiced: s.id !== 'jan' },
      lines: mine.map((l) => ({ id: l.id, text: l.text, file: `public/voice/${l.id}${k ? `.${k}` : ''}.mp3` })),
    };
    const name = k ? `${s.id}.${k}` : s.id;
    fs.writeFileSync(path.join(outDir, `${name}.json`), JSON.stringify(out, null, 2) + '\n');
    files++; total += mine.length;
    console.log(`${name.padEnd(20)} ${String(mine.length).padStart(4)} lines${out.speaker.voiced ? '' : '  (unvoiced)'}`);
  }
}
console.log(`voice_export: ${total} lines in ${files} files -> ${path.relative(process.cwd(), outDir) || '.'}`);
