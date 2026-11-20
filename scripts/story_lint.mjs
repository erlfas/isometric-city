// Story lint (docs/rpg_plan.md section 4), first version (RPG M2). Compiles story/main.ink in
// memory and checks it against story/lines.en.json and story/speakers.json:
//   - the Ink compiles without errors;
//   - no Ink output is raw text: every printed string and every choice label is a line id;
//   - every id used (Ink output, choice labels, `# hint:` tags, and id literals in src/**/*.ts)
//     exists in lines.en.json, and every entry there is used;
//   - ids are unique, entries are well formed ({ id, speaker, text, voice: { voiceId, file,
//     durationMs } }), every line's speaker and every `# speaker:` tag is in speakers.json,
//     `# gesture:` tags name a known gesture;
//   - every knot can be reached from an entry point (the speakers' knots, `ambient`,
//     `show_something`) by diverts, tunnels, choices or function calls.
// Clue, item and ending checks come with M4-M6.
//
// usage: node scripts/story_lint.mjs        (exit code 1 on any problem; runs in pre-commit)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileStory, STORY_DIR } from './build_story.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
/** Gestures the game plays (src/engine/gestures.ts GESTURES). */
const GESTURES = new Set(['nod', 'shrug', 'cross', 'point', 'turn_away']);
/** Knots the game enters by name (src/game/story.ts), besides the speakers' own. */
const GAME_ENTRIES = ['ambient', 'show_something'];
const ID = /^[a-z0-9_]+(\.[a-z0-9_]+)+$/;

const problems = [];
const bad = (msg) => problems.push(msg);
const readJson = (f) => JSON.parse(fs.readFileSync(path.join(STORY_DIR, f), 'utf8'));

// ---------------------------------------------------------------- data files
const lines = readJson('lines.en.json');
const speakers = readJson('speakers.json');
const speakerIds = new Set(speakers.map((s) => s.id));
const byId = new Map();
for (const l of lines) {
  if (!l || typeof l.id !== 'string' || !ID.test(l.id)) { bad(`lines: bad id ${JSON.stringify(l?.id)}`); continue; }
  if (byId.has(l.id)) bad(`lines: duplicate id ${l.id}`);
  byId.set(l.id, l);
  if (typeof l.text !== 'string' || !l.text.trim()) bad(`lines: ${l.id} has no text`);
  if (typeof l.speaker !== 'string') bad(`lines: ${l.id} has no speaker field ("" for none)`);
  else if (l.speaker && !speakerIds.has(l.speaker)) bad(`lines: ${l.id}: unknown speaker "${l.speaker}"`);
  const v = l.voice;
  if (!v || typeof v.voiceId !== 'string' || typeof v.file !== 'string' || typeof v.durationMs !== 'number') {
    bad(`lines: ${l.id}: voice must be { voiceId, file, durationMs }`);
  } else if (v.file && !fs.existsSync(path.join(ROOT, 'public', v.file.replace(/^\//, '')))) {
    bad(`lines: ${l.id}: voice file ${v.file} is missing`);
  }
}
for (const s of speakers) {
  if (!s.id || typeof s.name !== 'string' || typeof s.trade !== 'string' || typeof s.voiceDescription !== 'string') {
    bad(`speakers: ${JSON.stringify(s.id)} needs { id, name, trade, voiceDescription }`);
  }
}

// ---------------------------------------------------------------- the compiled Ink
const { json, errors, warnings } = compileStory();
for (const e of errors) bad(`ink: ${e}`);
for (const w of warnings) console.warn(`warning: ink: ${w}`);
const used = new Map(); // id -> where
const use = (id, where) => { if (!used.has(id)) used.set(id, where); };

if (json) {
  const story = JSON.parse(json);
  const root = story.root;
  const named = root[root.length - 1] ?? {};
  const knots = Object.keys(named).filter((k) => !k.startsWith('#') && k !== 'global decl');
  const refs = new Map(knots.map((k) => [k, new Set()]));

  /** Walk a container: text outside str/tag blocks, str blocks, tags, diverts. */
  const walk = (node, knot) => {
    if (Array.isArray(node)) {
      let inStr = false, inTag = false, strText = '';
      for (const el of node) {
        if (el === 'str') { inStr = true; strText = ''; continue; }
        if (el === '/str') { inStr = false; continue; }
        if (el === '#') { inTag = true; continue; }
        if (el === '/#') { inTag = false; continue; }
        if (typeof el === 'string' && el.startsWith('^')) {
          const s = el.slice(1).trim();
          if (!s) continue;
          if (inTag) tag(s, knot);
          else if (inStr) { strText += s; if (ID.test(s)) known(s, knot); }
          else if (ID.test(s)) known(s, knot);
          else bad(`ink: raw text in ${knot}: "${s}"`);
          continue;
        }
        if (el && typeof el === 'object' && !Array.isArray(el) && '*' in el) {
          // a choice: its label is the str block just before
          if (!ID.test(strText)) bad(`ink: choice in ${knot} whose label is not a line id: "${strText}"`);
          strText = '';
        }
        walk(el, knot);
      }
      return;
    }
    if (node && typeof node === 'object') {
      if (typeof node['#'] === 'string') tag(node['#'], knot); // older tag format
      for (const key of ['->', 'f()', '->t->', '*', 'x()']) {
        const t = node[key];
        if (typeof t === 'string' && !t.startsWith('.') && !node.var) refs.get(knot)?.add(t.split('.')[0]);
      }
      for (const [k, v] of Object.entries(node)) if (k !== '#' && typeof v === 'object') walk(v, knot);
    }
  };
  const known = (id, knot) => {
    if (!byId.has(id)) bad(`ink: ${knot} uses unknown line id ${id}`);
    use(id, knot);
  };
  const tag = (t, knot) => {
    const [key, ...rest] = t.split(':');
    const val = rest.join(':').trim();
    if (key === 'speaker' && !speakerIds.has(val)) bad(`ink: ${knot}: # speaker:${val} is not in speakers.json`);
    else if (key === 'gesture' && !GESTURES.has(val.split('@')[0])) bad(`ink: ${knot}: unknown gesture "${val}"`);
    else if (key === 'hint') known(val, knot);
  };
  walk(root.slice(0, -1), '(top)');
  for (const k of knots) walk(named[k], k);

  // reachability from the entry points
  const entries = [...GAME_ENTRIES, ...speakers.map((s) => s.knot).filter(Boolean)];
  for (const e of entries) if (!refs.has(e)) bad(`ink: entry knot "${e}" does not exist`);
  const seen = new Set(), todo = entries.filter((e) => refs.has(e));
  for (const r of refs.get('(top)') ?? []) todo.push(r);
  while (todo.length) {
    const k = todo.pop();
    if (seen.has(k) || !refs.has(k)) continue;
    seen.add(k);
    for (const r of refs.get(k)) todo.push(r);
  }
  // EXTERNAL fallbacks are bound by the game (story.ts): not knots to reach.
  const externals = new Set();
  for (const f of fs.readdirSync(STORY_DIR).filter((n) => n.endsWith('.ink'))) {
    for (const m of fs.readFileSync(path.join(STORY_DIR, f), 'utf8').matchAll(/^\s*EXTERNAL\s+(\w+)/gm)) externals.add(m[1]);
  }
  for (const k of knots) if (!seen.has(k) && !externals.has(k)) bad(`ink: knot "${k}" cannot be reached from an entry point`);
}

// ---------------------------------------------------------------- ids the game uses directly
const tsFiles = [];
const scan = (dir) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) scan(p); else if (/\.tsx?$/.test(e.name)) tsFiles.push(p);
  }
};
scan(path.join(ROOT, 'src'));
for (const f of tsFiles) {
  const src = fs.readFileSync(f, 'utf8');
  for (const m of src.matchAll(/['"`]([a-z0-9_]+(?:\.[a-z0-9_]+)+)['"`]/g)) {
    if (byId.has(m[1])) use(m[1], path.relative(ROOT, f));
  }
}
for (const id of byId.keys()) if (!used.has(id)) bad(`lines: ${id} is never used (not in the Ink, not in src/)`);

const nInk = [...used.values()].filter((w) => !w.includes(path.sep) && !w.endsWith('.ts')).length;
if (problems.length) {
  for (const p of problems) console.error(`story_lint: ${p}`);
  console.error(`story_lint: FAIL (${problems.length} problem${problems.length > 1 ? 's' : ''})`);
  process.exit(1);
}
console.log(`story_lint: OK (${byId.size} lines, ${speakers.length} speakers, ${nInk} ids used in Ink, ${used.size - nInk} by the game)`);
