// Story lint (docs/rpg_plan.md section 4), first version (RPG M2). Compiles story/main.ink in
// memory and checks it against story/lines.en.json and story/speakers.json:
//   - the Ink compiles without errors;
//   - no Ink output is raw text: every printed string and every choice label is a line id;
//   - every id used (Ink output, choice labels, `# hint:` tags, and id literals in src/**/*.ts)
//     exists in lines.en.json, and every entry there is used; a hint id may instead have a
//     `.touch` and a `.keys` wording (lines.ts hintText), and then both must exist;
//   - ids are unique, entries are well formed ({ id, speaker, text, voice: { voiceId, file,
//     durationMs[, variants: { m, f }] } }), voice files exist, every line's speaker and every
//     `# speaker:` tag is in speakers.json, `# gesture:` tags name a gesture of
//     src/engine/gestures.ts, `# pace:` is click or auto;
//   - every knot can be reached from an entry point (the speakers' knots, `ambient`,
//     `show_something`) by diverts, tunnels, choices or function calls;
//   - the game's own text (src/game/**): every literal passed to L('...') is a line id that
//     exists, as is every literal that looks like one of our ids (its first part is one of the
//     line ids' first parts, e.g. 'hint.tlak'); no string literal with words in it is written to
//     textContent / innerHTML / title / placeholder / aria-label (UI text lives in lines.en.json);
//   - items (M3): story/items.json against lines.en.json, public/models/items.glb and the Ink,
//     both ways (see the items section below).
//   - the case (M4): story/case.json's clues, questions, proof sets and places (see below).
//   - the story (M6): each of the case's cast reacts to every key item, the three endings
//     call ending(); fixed hotspots may be markers (no model).
//
// usage: node scripts/story_lint.mjs        (exit code 1 on any problem; runs in pre-commit)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileStory, STORY_DIR } from './build_story.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
/** Knots the game enters by name (src/game/story.ts), besides the speakers' own. */
const GAME_ENTRIES = ['ambient', 'show_something', 'pick_up', 'examine', 'use_on', 'show_to', 'show_aside', 'combine'];
const ID = /^[a-z0-9_]+(\.[a-z0-9_]+)+$/;
const VARIANTS = ['m', 'f'];

const problems = [];
const bad = (msg) => problems.push(msg);
const readJson = (f) => JSON.parse(fs.readFileSync(path.join(STORY_DIR, f), 'utf8'));

/** The gestures the game plays: the keys of GESTURES in src/engine/gestures.ts (one source). */
function gestureNames() {
  const src = fs.readFileSync(path.join(ROOT, 'src', 'engine', 'gestures.ts'), 'utf8').replace(/\r\n/g, '\n');
  const start = src.indexOf('export const GESTURES');
  if (start < 0) { bad('gestures.ts: no GESTURES table'); return new Set(); }
  const body = src.slice(start, src.indexOf('\n};', start));
  return new Set([...body.matchAll(/^ {2}([a-z_]+): \{/gm)].map((m) => m[1]));
}
const GESTURES = gestureNames();
if (!GESTURES.size) bad('gestures.ts: no gestures found in GESTURES');

// ---------------------------------------------------------------- data files
const lines = readJson('lines.en.json');
const speakers = readJson('speakers.json');
const speakerIds = new Set(speakers.map((s) => s.id));
const byId = new Map();
const voiceOk = (v, where) => {
  if (!v || typeof v.voiceId !== 'string' || typeof v.file !== 'string' || typeof v.durationMs !== 'number') {
    bad(`lines: ${where}: voice must be { voiceId, file, durationMs }`);
    return;
  }
  if (v.file && !fs.existsSync(path.join(ROOT, 'public', v.file.replace(/^\//, '')))) bad(`lines: ${where}: voice file ${v.file} is missing`);
};
for (const l of lines) {
  if (!l || typeof l.id !== 'string' || !ID.test(l.id)) { bad(`lines: bad id ${JSON.stringify(l?.id)}`); continue; }
  if (byId.has(l.id)) bad(`lines: duplicate id ${l.id}`);
  byId.set(l.id, l);
  if (typeof l.text !== 'string' || !l.text.trim()) bad(`lines: ${l.id} has no text`);
  if (typeof l.speaker !== 'string') bad(`lines: ${l.id} has no speaker field ("" for none)`);
  else if (l.speaker && !speakerIds.has(l.speaker)) bad(`lines: ${l.id}: unknown speaker "${l.speaker}"`);
  voiceOk(l.voice, l.id);
  const vars = l.voice?.variants;
  if (vars !== undefined) {
    if (!vars || typeof vars !== 'object') bad(`lines: ${l.id}: voice.variants must be { m?, f? }`);
    else for (const [k, v] of Object.entries(vars)) {
      if (!VARIANTS.includes(k)) bad(`lines: ${l.id}: voice variant "${k}" (only m, f)`);
      voiceOk(v, `${l.id} (variant ${k})`);
    }
  }
}
for (const s of speakers) {
  if (!s.id || typeof s.name !== 'string' || typeof s.trade !== 'string' || typeof s.voiceDescription !== 'string') {
    bad(`speakers: ${JSON.stringify(s.id)} needs { id, name, trade, voiceDescription }`);
  }
  if (s.variants !== undefined) {
    for (const k of Object.keys(s.variants ?? {})) if (!VARIANTS.includes(k)) bad(`speakers: ${s.id}: variant "${k}" (only m, f)`);
  }
}
const prefixes = new Set([...byId.keys()].map((id) => id.split('.')[0]));

// ---------------------------------------------------------------- the compiled Ink
const { json, errors, warnings } = compileStory();
for (const e of errors) bad(`ink: ${e}`);
for (const w of warnings) console.warn(`warning: ink: ${w}`);
const used = new Map(); // id -> where
const use = (id, where) => { if (!used.has(id)) used.set(id, where); };
/** An id the game shows: the line itself, or (a hint) its two device wordings. True if it resolves. */
const resolve = (id, where) => {
  const keys = `${id}.keys`, touch = `${id}.touch`;
  if (byId.has(keys) || byId.has(touch)) {
    if (!byId.has(keys) || !byId.has(touch)) bad(`${where}: ${id} needs both ${keys} and ${touch}`);
    use(keys, where); use(touch, where);
    if (byId.has(id)) use(id, where);
    return true;
  }
  if (!byId.has(id)) return false;
  use(id, where);
  return true;
};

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
    else if (key === 'pace' && val !== 'click' && val !== 'auto') bad(`ink: ${knot}: # pace:${val} (click or auto)`);
    else if (key === 'hint' && !resolve(val, `ink:${knot}`)) bad(`ink: ${knot} uses unknown hint id ${val}`);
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
const nInk = used.size;

// ---------------------------------------------------------------- items and hotspots (M3)
// story/items.json against lines.en.json, items.glb and the Ink, both ways:
//   - I1-I18 (case section 8) each once; name / desc / variants' ids exist in lines.en.json
//     (and count as used), inline too; verb show | give; sound metal; a variant names its flag;
//   - hotspots: ids unique; kind item (with an existing item) or fixed (with a name id);
//     at = 3 numbers, stand = 2, yaw / scale / withdraw numbers; every model (model / models /
//     item_<id>) is a node of items.glb;
//   - flags: every flag items.json reads (variants, if / unless of a hotspot or a model) and
//     every has_flag("x") in the Ink is set by some set_flag("x"), or is the game's own
//     taken.<item hotspot>;
//   - items.glb: every item_<id> node is an item, every spot_* node is some hotspot's model;
//   - the Ink: every "I.." literal is an item; every `target == "..."` is an item or a
//     hotspot; every hotspot has a look (`target == "<id>"` in items.ink's examine).
const ITEM_ID = /^I\d+$/;
const itemsData = readJson('items.json');
const itemIds = new Set(), hotIds = new Set();
const lineRef = (id, where) => {
  if (typeof id !== 'string' || !byId.has(id)) bad(`${where}: ${JSON.stringify(id)} is not a line id`);
  else use(id, where);
};
// Story flags: those the Ink sets (set_flag("x")) and the game's own (taken.<hotspot>, set
// when an item is picked up). A flag items.json reads must be one of them, and every flag the
// Ink tests (has_flag("x")) must be set somewhere.
const inkSrc = fs.readdirSync(STORY_DIR).filter((n) => n.endsWith('.ink'))
  .map((n) => [n, fs.readFileSync(path.join(STORY_DIR, n), 'utf8').replace(/\/\/.*$/gm, '')]);
const flagsSet = new Set();
for (const [, src] of inkSrc) for (const m of src.matchAll(/\bset_flag\(\s*"([^"]+)"\s*\)/g)) flagsSet.add(m[1]);
// ... and those the game's events set (src/game/events.ts: setFlag('x'), M5; comments left
// out, so a flag only named in one does not count). The flags events.ts reads (flagBy('x'),
// flags.has('x')) are checked below, its clue ids (clueAt('C..')) with case.json.
const eventsSrc = fs.readFileSync(path.join(ROOT, 'src', 'game', 'events.ts'), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
for (const m of eventsSrc.matchAll(/\bsetFlag\(\s*'([a-z0-9_.]+)'\s*\)/g)) flagsSet.add(m[1]);
const gameFlag = (f) => /^taken\.[a-z0-9_]+$/.test(f);
const flagRef = (f, where) => {
  if (typeof f !== 'string' || !f) { bad(`${where}: a flag must be a name`); return; }
  if (gameFlag(f)) { if (!(itemsData.hotspots ?? []).some((h) => h?.kind === 'item' && `taken.${h.id}` === f)) bad(`${where}: flag ${f}: no item hotspot ${f.slice(6)}`); return; }
  if (!flagsSet.has(f)) bad(`${where}: flag "${f}" is never set (no set_flag("${f}") in the Ink)`);
};
for (const [n, src] of inkSrc) {
  for (const m of src.matchAll(/\bhas_flag\(\s*"([^"]+)"\s*\)/g)) flagRef(m[1], `ink ${n}: has_flag`);
}
for (const m of eventsSrc.matchAll(/\b(?:flagBy|flags\.has)\(\s*'([^']+)'/g)) flagRef(m[1], 'events.ts: reads flag');
for (const it of itemsData.items ?? []) {
  if (!it || !ITEM_ID.test(it.id ?? '')) { bad(`items.json: bad item id ${JSON.stringify(it?.id)}`); continue; }
  if (itemIds.has(it.id)) bad(`items.json: duplicate item ${it.id}`);
  itemIds.add(it.id);
  lineRef(it.name, `items.json ${it.id}.name`);
  lineRef(it.desc, `items.json ${it.id}.desc`);
  if (it.inline !== undefined) lineRef(it.inline, `items.json ${it.id}.inline`);
  if (it.verb !== 'show' && it.verb !== 'give') bad(`items.json: ${it.id}.verb must be show or give`);
  if (it.sound !== undefined && it.sound !== 'metal') bad(`items.json: ${it.id}.sound must be metal (or left out)`);
  for (const v of it.variants ?? []) {
    if (!v.flag) bad(`items.json: ${it.id}: a variant without a flag`);
    else flagRef(v.flag, `items.json ${it.id} variant`);
    if (v.name) lineRef(v.name, `items.json ${it.id} variant ${v.flag}`);
    if (v.desc) lineRef(v.desc, `items.json ${it.id} variant ${v.flag}`);
    if (v.inline) lineRef(v.inline, `items.json ${it.id} variant ${v.flag}`);
  }
}
for (let n = 1; n <= 18; n++) if (!itemIds.has(`I${n}`)) bad(`items.json: I${n} is missing (the case's items are I1-I18)`);
/** Node names of public/models/items.glb (its JSON chunk). */
const glbNodes = (() => {
  const f = path.join(ROOT, 'public', 'models', 'items.glb');
  if (!fs.existsSync(f)) { bad('public/models/items.glb is missing (build_assets.py -- items)'); return new Set(); }
  const b = fs.readFileSync(f);
  const json = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString('utf8'));
  return new Set((json.nodes ?? []).map((n) => n.name));
})();
const modelsUsed = new Set();
for (const h of itemsData.hotspots ?? []) {
  const where = `items.json hotspot ${h?.id}`;
  if (!h?.id || !/^[a-z0-9_]+$/.test(h.id)) { bad(`items.json: bad hotspot id ${JSON.stringify(h?.id)}`); continue; }
  if (hotIds.has(h.id) || itemIds.has(h.id)) bad(`${where}: duplicate id`);
  hotIds.add(h.id);
  if (h.kind === 'item') {
    if (!itemIds.has(h.item)) bad(`${where}: item ${JSON.stringify(h.item)} is not in items`);
    if (h.name) lineRef(h.name, where);
  } else if (h.kind === 'fixed') lineRef(h.name, `${where}.name`);
  else bad(`${where}: kind must be item or fixed`);
  if (h.inline !== undefined) lineRef(h.inline, `${where}.inline`);
  if (!Array.isArray(h.at) || h.at.length !== 3 || h.at.some((v) => !Number.isFinite(v))) bad(`${where}: at must be [x, y, z]`);
  if (h.stand !== undefined && (!Array.isArray(h.stand) || h.stand.length !== 2 || h.stand.some((v) => !Number.isFinite(v)))) bad(`${where}: stand must be [x, z]`);
  for (const k of ['yaw', 'scale', 'withdraw']) if (h[k] !== undefined && !Number.isFinite(h[k])) bad(`${where}: ${k} must be a number`);
  if (h.reach && h.reach !== 'ground' && h.reach !== 'table') bad(`${where}: reach must be ground or table`);
  if (h.if !== undefined) flagRef(h.if, `${where}.if`);
  if (h.unless !== undefined) flagRef(h.unless, `${where}.unless`);
  for (const m of h.models ?? []) {
    if (m.if !== undefined) flagRef(m.if, `${where} model ${m.model}.if`);
    if (m.unless !== undefined) flagRef(m.unless, `${where} model ${m.model}.unless`);
  }
  // a marker (M6) has no model: a fixed place on what the town draws, picked within `radius`
  if (h.marker !== undefined && (h.marker !== true || h.kind !== 'fixed' || h.model || h.models)) bad(`${where}: marker is true, on a fixed hotspot without models`);
  if (h.radius !== undefined && !Number.isFinite(h.radius)) bad(`${where}: radius must be a number`);
  if (h.marker && (!(h.radius > 0) || !Array.isArray(h.stand))) bad(`${where}: a marker needs a radius and a stand (nothing drawn to measure)`);
  const models = h.marker ? [] : h.models?.length ? h.models.map((m) => m.model) : [h.model ?? `item_${h.item}`];
  for (const m of models) {
    modelsUsed.add(m);
    if (!glbNodes.has(m)) bad(`${where}: model ${m} is not a node of items.glb`);
  }
}
for (const id of itemIds) if (glbNodes.size && !glbNodes.has(`item_${id}`)) bad(`items.glb: no node item_${id}`);
for (const n of glbNodes) {
  if (n.startsWith('item_') && !itemIds.has(n.slice(5))) bad(`items.glb: node ${n} is not an item of items.json`);
  if (n.startsWith('spot_') && !modelsUsed.has(n)) bad(`items.glb: node ${n} is no hotspot's model`);
}
{
  const ink = fs.readdirSync(STORY_DIR).filter((n) => n.endsWith('.ink'))
    .map((n) => [n, fs.readFileSync(path.join(STORY_DIR, n), 'utf8').replace(/\/\/.*$/gm, '')]);
  for (const [n, src] of ink) {
    for (const m of src.matchAll(/"(I\d+)"/g)) if (!itemIds.has(m[1])) bad(`ink ${n}: "${m[1]}" is not an item of items.json`);
    for (const m of src.matchAll(/\btarget\s*==\s*"([^"]*)"/g)) {
      if (!itemIds.has(m[1]) && !hotIds.has(m[1])) bad(`ink ${n}: target "${m[1]}" is neither an item nor a hotspot`);
    }
  }
  const itemsInk = ink.find(([n]) => n === 'items.ink')?.[1] ?? '';
  const start = itemsInk.indexOf('=== examine(');
  const next = itemsInk.indexOf('\n===', itemsInk.indexOf('\n', start));
  const examine = start < 0 ? '' : itemsInk.slice(start, next < 0 ? undefined : next);
  for (const id of hotIds) if (!examine.includes(`target == "${id}"`)) bad(`items.ink: examine has no look at hotspot "${id}"`);
}

// ---------------------------------------------------------------- the case (M4)
// story/case.json (the journal's clues, questions, proof sets and places, src/game/journal.ts):
//   - C1-C13 (case section 5) each once, with a text line id and a question that exists;
//   - every title / need / name is a line id (and counts as used);
//   - proof sets name only case clues, `best` is one, places have numeric x, z, r;
//   - every add_clue("..") in the Ink is a case clue.
{
  const cs = readJson('case.json');
  const qIds = new Set();
  for (const q of cs.questions ?? []) {
    if (!q?.id || qIds.has(q.id)) bad(`case.json: bad or duplicate question ${JSON.stringify(q?.id)}`);
    qIds.add(q.id);
    lineRef(q.title, `case.json question ${q.id}.title`);
  }
  const clueIds = new Set();
  for (const c of cs.clues ?? []) {
    if (!/^C\d+$/.test(c?.id ?? '') || clueIds.has(c.id)) { bad(`case.json: bad or duplicate clue ${JSON.stringify(c?.id)}`); continue; }
    clueIds.add(c.id);
    lineRef(c.text, `case.json clue ${c.id}.text`);
    if (!qIds.has(c.question)) bad(`case.json: clue ${c.id}: question "${c.question}" is not a question`);
  }
  for (let n = 1; n <= 13; n++) if (!clueIds.has(`C${n}`)) bad(`case.json: C${n} is missing (the case's clues are C1-C13)`);
  for (const p of cs.proof ?? []) {
    lineRef(p.title, `case.json proof ${p.id}.title`);
    lineRef(p.need, `case.json proof ${p.id}.need`);
    if (!Array.isArray(p.any) || !p.any.length) bad(`case.json: proof ${p.id} has no clue sets`);
    for (const set of p.any ?? []) for (const c of set) if (!clueIds.has(c)) bad(`case.json: proof ${p.id}: ${c} is not a clue`);
  }
  if (!['motive', 'link', 'opportunity'].every((id) => (cs.proof ?? []).some((p) => p.id === id))) bad('case.json: proof needs motive, link and opportunity');
  if (!clueIds.has(cs.best)) bad(`case.json: best ${JSON.stringify(cs.best)} is not a clue`);
  for (const p of cs.places ?? []) {
    lineRef(p.name, `case.json place ${p.id}.name`);
    if (![p.x, p.z, p.r].every(Number.isFinite)) bad(`case.json: place ${p.id}: x, z, r must be numbers`);
  }
  for (const [n, src] of inkSrc) {
    for (const m of src.matchAll(/\b(add_clue|has_clue)\(\s*"([^"]+)"\s*\)/g)) if (!clueIds.has(m[2])) bad(`ink ${n}: ${m[1]}("${m[2]}") is not a clue of case.json`);
  }
  for (const m of eventsSrc.matchAll(/\bclueAt\(\s*'([^']+)'\s*\)/g)) if (!clueIds.has(m[1])) bad(`events.ts: clueAt('${m[1]}') is not a clue of case.json`);
}

// ---------------------------------------------------------------- the story (M6)
// docs/rpg_plan.md section 4:
//   - each of the case's cast (a speaker with a `<knot>_opts` hub) has a reaction to every key
//     item (I2, I3, I7, I8, I10, I11, I12): `item == "<id>"` in its `<knot>_show(item)` knot, and
//     show_hub sends that speaker there;
//   - the three endings exist and each calls ending("<name>") (their knots are reached from the
//     council: the reachability check above).
{
  const KEY_ITEMS = ['I2', 'I3', 'I7', 'I8', 'I10', 'I11', 'I12'];
  const all = inkSrc.map(([, s]) => s).join('\n');
  // (within its own file: the last knot of a file ends there, not at the next file's first)
  const knotText = (name) => {
    for (const [, src] of inkSrc) {
      const m = src.match(new RegExp(`^===\\s*${name}\\b[^\\n]*$`, 'm'));
      if (!m) continue;
      const rest = src.slice(m.index + m[0].length);
      const next = rest.search(/^===/m);
      return next < 0 ? rest : rest.slice(0, next);
    }
    return null;
  };
  const hub = knotText('show_hub') ?? '';
  for (const s of speakers) {
    if (!s.knot || !knotText(`${s.knot}_opts`)) continue;
    const show = knotText(`${s.knot}_show`);
    if (!show) { bad(`ink: ${s.knot} has a hub but no ${s.knot}_show(item) knot`); continue; }
    if (!hub.includes(`"${s.id}": -> ${s.knot}_show(item)`)) bad(`ink: show_hub does not send "${s.id}" to ${s.knot}_show`);
    for (const it of KEY_ITEMS) if (!show.includes(`item == "${it}"`)) bad(`ink: ${s.knot}_show has no reaction to key item ${it}`);
    // back to the hub at its end, never DONE (that would close the conversation from the main flow)
    const body = show.split('\n').map((l) => l.replace(/\/\/.*$/, '').trim()).filter(Boolean);
    if (body[body.length - 1] !== `-> ${s.knot}_opts`) bad(`ink: ${s.knot}_show does not end with -> ${s.knot}_opts`);
    if (/->\s*DONE\b/.test(show)) bad(`ink: ${s.knot}_show diverts to DONE`);
  }
  // the ending first in its final scene: an Esc mid-verdict still ends the game
  for (const e of ['justice', 'word', 'wrong']) {
    const k = knotText(`end_${e}`);
    if (!k) { bad(`ink: ending knot end_${e} is missing`); continue; }
    const first = k.split('\n').map((l) => l.replace(/\/\/.*$/, '').trim()).find(Boolean);
    if (first !== `~ ending("${e}")`) bad(`ink: end_${e} does not call ending("${e}") first (${first})`);
  }
}

// ---------------------------------------------------------------- the game's own text
const tsFiles = [];
const scan = (dir) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) scan(p); else if (/\.tsx?$/.test(e.name)) tsFiles.push(p);
  }
};
scan(path.join(ROOT, 'src'));
const GAME_DIR = path.join(ROOT, 'src', 'game') + path.sep;
/** Words in a literal once ${...} and markup are taken out. */
const hasWords = (s) => /[A-Za-z]{2,}/.test(s.replace(/\$\{[^}]*\}/g, '').replace(/<[^>]*>/g, ''));
const lineOf = (src, k) => src.slice(0, k).split('\n').length;
for (const f of tsFiles) {
  const src = fs.readFileSync(f, 'utf8');
  const rel = path.relative(ROOT, f);
  const game = f.startsWith(GAME_DIR);
  for (const m of src.matchAll(/['"`]([a-z0-9_]+(?:\.[a-z0-9_]+)+)['"`]/g)) {
    const id = m[1];
    if (resolve(id, rel)) continue;
    // in the game's code, something shaped like one of our ids must be one
    if (game && prefixes.has(id.split('.')[0])) bad(`${rel}:${lineOf(src, m.index)}: unknown line id '${id}'`);
  }
  // L('...') anywhere: the literal must exist
  for (const m of src.matchAll(/\bL\(\s*(['"`])([^'"`]*)\1\s*\)/g)) {
    if (!resolve(m[2], rel)) bad(`${rel}:${lineOf(src, m.index)}: L('${m[2]}') is not a line id`);
  }
  if (!game) continue;
  // UI text written straight into the page
  for (const m of src.matchAll(/\.(textContent|innerText|innerHTML|title|placeholder)\s*=\s*(['"`])((?:\\.|(?!\2)[^\\])*)\2/g)) {
    if (hasWords(m[3])) bad(`${rel}:${lineOf(src, m.index)}: text written to ${m[1]}; put it in story/lines.en.json and use L()`);
    if (m[1] === 'innerHTML') {
      for (const a of m[3].matchAll(/\b(title|aria-label|placeholder|alt)="([^"]*)"/g)) {
        if (hasWords(a[2])) bad(`${rel}:${lineOf(src, m.index)}: ${a[1]}="${a[2]}" in markup; set it with L()`);
      }
    }
  }
  for (const m of src.matchAll(/setAttribute\(\s*['"](title|aria-label|placeholder|alt)['"]\s*,\s*(['"`])((?:\\.|(?!\2)[^\\])*)\2/g)) {
    if (hasWords(m[3])) bad(`${rel}:${lineOf(src, m.index)}: text in ${m[1]}; put it in story/lines.en.json and use L()`);
  }
}
for (const id of byId.keys()) if (!used.has(id)) bad(`lines: ${id} is never used (not in the Ink, not in src/)`);

if (problems.length) {
  for (const p of problems) console.error(`story_lint: ${p}`);
  console.error(`story_lint: FAIL (${problems.length} problem${problems.length > 1 ? 's' : ''})`);
  process.exit(1);
}
console.log(`story_lint: OK (${byId.size} lines, ${speakers.length} speakers, ${GESTURES.size} gestures, ${nInk} ids used in Ink, ${used.size - nInk} by the game)`);
