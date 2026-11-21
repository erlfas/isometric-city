// Compile the story (story/main.ink and the files it INCLUDEs) to public/story/main.json with
// inkjs's compiler, and copy story/lines.en.json, story/speakers.json and story/items.json (the
// items, their text ids and the hotspots in the town) and story/case.json (clues, proof sets,
// places: the journal) next to it. Runs
// before `npm run dev` and `npm run build` (package.json); public/story/ is a build output
// (git-ignored).
//
// usage: node scripts/build_story.mjs [--watch]
//   --watch: recompile when a file in story/ changes (Vite then serves the new JSON; reload
//            the page).
// Exit code 1 on an Ink compile error (the messages name the file and line).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Compiler, CompilerOptions } from 'inkjs/full';

/** INCLUDEs resolve against story/ (inkjs's PosixFileHandler, not exported by the ESM build). */
const fileHandler = (root) => ({
  ResolveInkFilename: (name) => path.resolve(root, name),
  LoadInkFileContents: (name) => fs.readFileSync(name, 'utf8'),
});

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const STORY_DIR = path.join(ROOT, 'story');
const OUT_DIR = path.join(ROOT, 'public', 'story');
const COPIED = ['lines.en.json', 'speakers.json', 'items.json', 'case.json'];

/** Compile story/main.ink; returns { json (string), errors, warnings }. */
export function compileStory() {
  const errors = [], warnings = [];
  const handler = (msg, type) => {
    // ErrorType: 0 author (TODO), 1 warning, 2 error
    if (type === 2) errors.push(msg); else if (type === 1) warnings.push(msg);
  };
  const main = path.join(STORY_DIR, 'main.ink');
  const src = fs.readFileSync(main, 'utf8');
  const opts = new CompilerOptions(main, [], false, handler, fileHandler(STORY_DIR));
  let json = null;
  try {
    const story = new Compiler(src, opts).Compile();
    if (story && !errors.length) json = story.ToJson();
  } catch (e) {
    if (!errors.length) errors.push(String(e?.message ?? e));
  }
  return { json, errors, warnings };
}

function build() {
  const t0 = Date.now();
  const { json, errors, warnings } = compileStory();
  for (const w of warnings) console.warn(`[story] ${w}`);
  if (errors.length || !json) {
    for (const e of errors) console.error(`[story] ${e}`);
    return false;
  }
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(path.join(OUT_DIR, 'main.json'), json);
  for (const f of COPIED) {
    // Parse first: a broken JSON file fails here, not in the browser.
    const data = JSON.parse(fs.readFileSync(path.join(STORY_DIR, f), 'utf8'));
    fs.writeFileSync(path.join(OUT_DIR, f), JSON.stringify(data));
  }
  console.log(`[story] public/story/main.json + ${COPIED.join(', ')} (${Date.now() - t0} ms)`);
  return true;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const ok = build();
  if (process.argv.includes('--watch')) {
    let timer = null;
    fs.watch(STORY_DIR, () => {
      clearTimeout(timer);
      timer = setTimeout(build, 150);
    });
    console.log('[story] watching story/');
  } else if (!ok) process.exit(1);
}
