/*
 * Packs the story film's 720 frames (public/assets/story/film/NNN.webp) into 17 files, so the
 * browser makes 17 requests instead of 720. On the live host every request waits about half
 * a second before its first byte, so one file per frame took over a minute to fill the film.
 *
 * Each pack is the frames' files back to back; the player reads a pack as it streams and uses
 * each frame the moment its bytes are in. The packs go in the order the player wants them:
 * the opening, then every 16th frame (the whole story works), then finer passes, each split
 * by time so the part the visitor is watching can come first.
 *
 * Run after changing the frames:  node scripts/pack-film.mjs
 * Writes public/assets/story/film/packs/*.bin and components/GlassStory/filmPacks.js
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILM = path.join(root, 'public/assets/story/film');
const OUT = path.join(FILM, 'packs');
const FRAMES = 720;
const INTRO_END = 70;

const file = (i) => path.join(FILM, `${String(i).padStart(3, '0')}.webp`);

// [step, frames, how many packs to split it into by time]
const plan = [];
const seen = new Set();
const take = (list) => list.filter((i) => !seen.has(i) && seen.add(i));
const range = (step) => { const a = []; for (let i = 0; i < FRAMES; i += step) a.push(i); return a; };

plan.push({ step: 0, frames: take(range(1).slice(0, INTRO_END + 1)), parts: 1 }); // the opening
plan.push({ step: 16, frames: take([...range(16), FRAMES - 1]), parts: 1 });
plan.push({ step: 8, frames: take(range(8)), parts: 1 });
plan.push({ step: 4, frames: take(range(4)), parts: 2 });
plan.push({ step: 2, frames: take(range(2)), parts: 4 });
plan.push({ step: 1, frames: take(range(1)), parts: 8 });
if (seen.size !== FRAMES) throw new Error(`packed ${seen.size} of ${FRAMES} frames`);

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

const packs = [];
let total = 0;
for (const { step, frames, parts } of plan) {
    const per = Math.ceil(frames.length / parts);
    for (let p = 0; p < parts; p++) {
        const list = frames.slice(p * per, (p + 1) * per);
        const bufs = list.map((i) => fs.readFileSync(file(i)));
        const data = Buffer.concat(bufs);
        const hash = crypto.createHash('sha1').update(data).digest('hex').slice(0, 10);
        const name = `${String(packs.length).padStart(2, '0')}-${hash}.bin`;
        fs.writeFileSync(path.join(OUT, name), data);
        packs.push({ file: name, step, frames: list, sizes: bufs.map((b) => b.length) });
        total += data.length;
    }
}

const js = `// Made by scripts/pack-film.mjs from public/assets/story/film/*.webp: do not edit by hand.
// Each pack: its file in /assets/story/film/packs/, the pass it belongs to (0 = the opening),
// and its frames in the order their bytes appear, with each frame's size in bytes.
export const FILM_PACKS = ${JSON.stringify(packs)};
`;
fs.writeFileSync(path.join(root, 'components/GlassStory/filmPacks.js'), js);
console.log(`${packs.length} packs, ${(total / 1e6).toFixed(1)} MB`);
for (const p of packs) console.log(p.file, `step ${p.step}`, `${p.frames.length} frames`, `${(p.sizes.reduce((a, b) => a + b, 0) / 1e6).toFixed(2)} MB`);
