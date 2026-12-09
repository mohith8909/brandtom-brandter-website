/*
 * The story as a filmed sequence: a 36-second film (six shots, one per part) cut into
 * still frames, drawn on the canvas as the visitor scrolls, so it plays forward and back
 * at their pace and in any browser. It takes the same calls as the 3D scene (scene.js),
 * so GlassStory can use either.
 *
 * Loading: once the intro is over and the page is idle (GlassStory calls calibrate). The
 * frames come in 17 packs (scripts/pack-film.mjs), not 720 files: on the live host each
 * request waits about half a second for its first byte, so one file per frame took over a
 * minute and visitors scrolled through gaps. A pack is read as it streams, each frame used
 * as soon as its bytes are in. First the opening, then every 16th frame, so the whole story
 * works within a moment, then finer passes (the part on screen first). Phones stop at every
 * second frame (and blend between them); with data saver on, only a sparse set loads.
 *
 * Smoothness: the playhead sits between two frames most of the time, so both are drawn, the
 * later one faded in by how far along it is. Slow scrolling glides instead of stepping. The
 * canvas is drawn only when the picture changes, in the same tick as the smooth scroll (the
 * caller passes GSAP's ticker), and the slow camera drift is a CSS animation the compositor
 * runs, so a resting frame costs nothing.
 *
 * Memory: frames are kept as their small compressed files. Only a short run of frames round
 * the playhead, mostly ahead of it in the direction of travel, is decoded at full size, plus
 * a dense set across the film at half size for fast scrubbing (blended, the softness doesn't
 * show while moving). That keeps a desktop near 200 MB and a phone near 120 MB.
 */

import { FILM_PACKS } from './filmPacks';

const FRAMES = 720;           // 0.0 s to 35.95 s at 20 frames a second
const FPS = 20;
const FW = 1280, FH = 720;   // the film's frame size
const SRC = (i) => `/assets/story/film/${String(i).padStart(3, '0')}.webp`;
const PACK_SRC = (f) => `/assets/story/film/packs/${f}`;
const PARALLEL = 3;          // packs loading at once

// The opening: the spark falls out of the dark and lights up. It plays once by itself as
// the story arrives, so the first thing a visitor sees is the lit crystal, not a black frame.
const INTRO_END = 70;         // frames 0..70 (0 to 3.5 s)
const INTRO_SECS = 2.6;

// Story time (0..12, as GlassStory's captions use it) to film time. Each shot's key moment
// lands just before its caption arrives (Ideas 1.45, Strategy 3.6, Craft 5.3, Recall 7.75,
// Impact 10.2), and each part rests on its strongest frame (0.95, 2.9, 4.75, 6.45, 9.4, 11).
const KEYS_T = [0, 0.95, 1.45, 2.9, 3.6, 4.75, 5.3, 6.45, 7.75, 9.4, 10.2, 11.0, 12];
const KEYS_F = [
    3.5,   // the crystal has landed and lit
    5.5,   // Spark rests: light pooling round it
    9.8,   // it shatters as "Ideas" arrives
    12.0,  // Ideas rests: the swarm of pieces
    14.0,  // the pieces cool to teal as "Strategy" arrives
    18.0,  // Strategy rests: the one red cell that wins
    20.6,  // the cell opens into windows as "Craft" arrives
    23.5,  // Craft rests: the work inside the glass
    26.8,  // the head starts forming as "Recall" arrives
    28.8,  // Recall rests: pieces still flying in
    32.0,  // the finished head, new light, as "Impact" arrives
    35.9,  // Impact rests
    35.9,
];
const filmTime = (T) => {
    for (let k = 0; k < KEYS_T.length - 1; k++) {
        if (T <= KEYS_T[k + 1]) {
            const x = (T - KEYS_T[k]) / (KEYS_T[k + 1] - KEYS_T[k]);
            return KEYS_F[k] + (KEYS_F[k + 1] - KEYS_F[k]) * Math.max(0, Math.min(1, x));
        }
    }
    return KEYS_F[KEYS_F.length - 1];
};
const easeOut = (x) => 1 - Math.pow(1 - x, 3);

export function createFilmPlayer(canvas, { onFrame, ticker } = {}) {
    const ctx = canvas.getContext('2d', { alpha: false });
    const saveData = !!navigator.connection?.saveData;
    const coarse = window.matchMedia?.('(pointer: coarse)').matches;
    // phones get every second frame (blending covers the gaps): half the download and memory
    const PASSES = saveData ? [0, 16] : coarse ? [0, 16, 8, 4, 2] : [0, 16, 8, 4, 2, 1];
    // decoded at full size: frames this far ahead of the playhead (in the direction it is
    // moving) and behind it, and round the frame it is heading for
    const AHEAD = coarse ? 28 : 20, BEHIND = coarse ? 8 : 6, NEAR_AIM = 4;
    // decoded at half size across the whole film, so a fast scrub always has close frames
    let keyStep = coarse ? 16 : 8;
    const HALF = { resizeWidth: 640, resizeHeight: 360, resizeQuality: 'medium' };
    // how quickly the film catches up with the scroll (the page's own smooth scroll already
    // eases the wheel, so this only rounds off the steps)
    const FOLLOW = 15;

    const blobs = new Array(FRAMES).fill(null);  // compressed files
    const bmps = new Array(FRAMES).fill(null);   // decoded, ready to draw
    const full = new Uint8Array(FRAMES);         // 1 when bmps[i] is the full-size picture

    let T = 0, target = 0, last = performance.now(), running = false, active = false, dead = false;
    let W = 1, H = 1, tall = false, dir = 1;
    // how far the story's top edge is below the top of the screen, in CSS pixels (GlassStory
    // reports it as the page scrolls, so drawing never has to ask the browser for layout)
    let edge = 0;
    // the opening: -1 not started, then the time it started; done once it has played (or skipped)
    let introAt = -1, introDone = false, activeSince = 0, introProg = 0;

    const introP = () => (introDone ? 1 : introProg);
    const shownTime = () => filmTime(T) * easeOut(introP());
    const toFrame = (f) => Math.max(0, Math.min(FRAMES - 1, Math.round(f * FPS)));
    let shown = 0;                                  // frame on screen now
    const aim = () => toFrame(filmTime(target));    // frame the playhead is heading for

    // ---------- loading ----------
    let started = false;
    const packs = FILM_PACKS.filter((pk) => PASSES.includes(pk.step));
    const rank = (pk) => PASSES.indexOf(pk.step);
    const loose = [];          // frames to fetch one by one (only if a pack fails)
    const start = () => {
        if (started) return;
        started = true;
        for (let n = 0; n < PARALLEL; n++) next();
    };
    const next = () => {
        if (dead) return;
        if (packs.length) {
            // the coarsest pass left first; within it, the pack nearest the playhead
            const want = introDone ? aim() : shown;
            let pick = 0, best = Infinity;
            packs.forEach((pk, k) => {
                const mid = (pk.frames[0] + pk.frames[pk.frames.length - 1]) / 2;
                const score = rank(pk) * 1e4 + Math.abs(mid - want);
                if (score < best) { best = score; pick = k; }
            });
            const pk = packs.splice(pick, 1)[0];
            loadPack(pk)
                .catch(() => { for (const i of pk.frames) if (!blobs[i]) loose.push(i); })
                .finally(next);
        } else if (loose.length) {
            const i = loose.shift();
            fetch(SRC(i))
                .then((r) => (r.ok ? r.blob() : null))
                .then((b) => { if (!dead && b) { blobs[i] = b; ensure(); } })
                .catch(() => {})
                .finally(next);
        }
    };
    // reads a pack as it arrives and hands over each frame as soon as all its bytes are in
    const loadPack = async (pk) => {
        const r = await fetch(PACK_SRC(pk.file));
        if (!r.ok) throw new Error(`pack ${r.status}`);
        const total = pk.sizes.reduce((a, b) => a + b, 0);
        let k = 0, off = 0;
        const take = (buf, got) => {
            let n = 0;
            while (k < pk.frames.length && off + pk.sizes[k] <= got) {
                if (!blobs[pk.frames[k]]) blobs[pk.frames[k]] = new Blob([buf.subarray(off, off + pk.sizes[k])], { type: 'image/webp' });
                off += pk.sizes[k]; k++; n++;
            }
            if (n && !dead) ensure();
        };
        const reader = r.body?.getReader?.();
        if (!reader) {
            const buf = new Uint8Array(await r.arrayBuffer());
            if (buf.length !== total) throw new Error('pack size');
            take(buf, buf.length);
            return;
        }
        const buf = new Uint8Array(total);
        let got = 0;
        for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            if (dead) { reader.cancel(); return; }
            if (got + value.length > total) throw new Error('pack size');
            buf.set(value, got);
            got += value.length;
            take(buf, got);
        }
        if (got !== total) throw new Error('pack cut short');
    };

    // ---------- decoding: keep the frames that may be needed next, let the rest go ----------
    let busy = 0;
    const decoding = new Map();   // frame -> level being decoded
    const isKey = (i) => i % keyStep === 0 || i === FRAMES - 1;
    // 2: wanted at full size, 1: at half size, 0: not wanted
    const level = (i, a, b) => {
        const d = (i - a) * dir;
        if ((d >= -BEHIND && d <= AHEAD) || Math.abs(i - b) <= NEAR_AIM) return 2;
        return isKey(i) ? 1 : 0;
    };
    const ensure = () => {
        if (dead) return;
        const a = shown, b = introDone ? aim() : Math.min(INTRO_END, shown + AHEAD);
        for (let i = 0; i < FRAMES; i++) {
            if (bmps[i] && !decoding.has(i) && level(i, a, b) === 0) { bmps[i].close(); bmps[i] = null; full[i] = 0; }
        }
        while (busy < 3) {
            let best = -1, bd = Infinity, bl = 0;
            for (let i = 0; i < FRAMES; i++) {
                if (!blobs[i] || decoding.has(i)) continue;
                const l = level(i, a, b);
                if (!l) continue;
                const have = bmps[i] ? (full[i] ? 2 : 1) : 0;
                if (have === l) continue;
                let score;
                if (l === 2) {
                    // ahead of the playhead first, nearest first; then round where it is heading
                    const d = (i - a) * dir;
                    score = Math.min(d >= 0 ? d : -2 * d, Math.abs(i - b) + 4);
                    if (have) score += 40; // a half-size picture already covers it
                } else {
                    // a missing key frame matters more than shrinking one held at full size
                    score = (have ? 5000 : 1000) + Math.abs(i - a);
                }
                if (score < bd) { bd = score; best = i; bl = l; }
            }
            if (best < 0) break;
            const i = best, l = bl;
            busy++;
            decoding.set(i, l);
            (l === 2 ? createImageBitmap(blobs[i]) : createImageBitmap(blobs[i], HALF))
                .then((bm) => {
                    if (dead) { bm.close(); return; }
                    // a browser that ignores the resize gives full pictures: space the keys wider
                    if (l === 1 && bm.width > 700 && keyStep < (coarse ? 32 : 16)) keyStep *= 2;
                    bmps[i]?.close();
                    bmps[i] = bm;
                    full[i] = l === 2 ? 1 : 0;
                    dirty = true;
                    wake();
                })
                .catch(() => {})
                .finally(() => { busy--; decoding.delete(i); ensure(); });
        }
    };

    // ---------- drawing ----------
    // the ready frames either side of a position (the key frames guarantee some close by)
    const below = (p) => { for (let i = Math.floor(p); i >= 0; i--) if (bmps[i]) return i; return -1; };
    const above = (p) => { for (let i = Math.ceil(p); i < FRAMES; i++) if (bmps[i]) return i; return -1; };
    let drawnIdx = -1, drawMs = 0, draws = 0;
    // what is on the canvas now, so an unchanged picture is never drawn again
    let dirty = true, pa = -1, pb = -1, pm = -1, pk = -1;
    const draw = () => {
        const p = Math.max(0, Math.min(FRAMES - 1, shownTime() * FPS));
        const f = Math.round(p);
        if (f !== shown) { shown = f; ensure(); }
        let a = below(p), b = above(p);
        if (a < 0) a = b;
        if (b < 0) b = a;
        if (a < 0) return;
        // how far the playhead is from frame a towards frame b
        const mix = b > a ? (p - a) / (b - a) : 0;
        // while the story slides up into view, its top edge melts into the section above
        // (gone by the time the story fills the screen)
        const k = Math.max(0, Math.min(1, edge / (H * 0.5)));
        if (!dirty && a === pa && b === pb && Math.abs(mix - pm) < 0.002 && Math.abs(k - pk) < 0.002) return;
        const t0 = performance.now();
        dirty = false; pa = a; pb = b; pm = mix; pk = k;
        drawnIdx = a + mix * (b - a);
        const cw = canvas.width, ch = canvas.height;
        ctx.fillStyle = '#0a0a0f';
        ctx.fillRect(0, 0, cw, ch);
        // placed by the film's own size, so half-size key frames land exactly on full ones
        let s, cx, cy;
        if (tall) {
            // portrait: the film fills the upper part of the screen (the captions sit below)
            // and fades into the page colour; a full-height crop would cut away most of each shot
            s = Math.max(cw / FW, (ch * 0.56) / FH);
            cx = cw / 2; cy = ch * 0.34;
        } else {
            s = Math.max(cw / FW, ch / FH); // cover
            cx = cw / 2; cy = ch / 2;
        }
        const w = FW * s, h = FH * s;
        const x = cx - w / 2, y = cy - h / 2;
        ctx.drawImage(bmps[a], x, y, w, h);
        if (mix > 0.004) {
            ctx.globalAlpha = mix;
            ctx.drawImage(bmps[b], x, y, w, h);
            ctx.globalAlpha = 1;
        }
        // the film's pure blacks lifted to the page's own ink, so its dark edges match the page
        ctx.globalCompositeOperation = 'lighten';
        ctx.fillStyle = '#0a0a0f';
        ctx.fillRect(0, 0, cw, ch);
        ctx.globalCompositeOperation = 'source-over';
        if (k > 0.01) {
            const g = ctx.createLinearGradient(0, 0, 0, ch * 0.35);
            g.addColorStop(0, `rgba(10,10,15,${k})`);
            g.addColorStop(1, 'rgba(10,10,15,0)');
            ctx.fillStyle = g;
            ctx.fillRect(0, 0, cw, ch * 0.35);
        }
        if (tall) {
            const g = ctx.createLinearGradient(0, y + h * 0.7, 0, y + h);
            g.addColorStop(0, 'rgba(10,10,15,0)');
            g.addColorStop(1, 'rgba(10,10,15,1)');
            ctx.fillStyle = g;
            ctx.fillRect(0, y + h * 0.7, cw, ch - (y + h * 0.7));
        }
        draws++;
        drawMs = performance.now() - t0;
    };

    const resize = () => {
        const r = canvas.getBoundingClientRect();
        W = Math.max(1, r.width); H = Math.max(1, r.height);
        tall = W / H < 1;
        // the frames are 1280 wide: drawing much sharper than that only costs memory
        const pr = Math.min(window.devicePixelRatio || 1, 1.5);
        const cw = Math.round(W * pr), ch = Math.round(H * pr);
        // setting a canvas's size wipes it, so only when it really changed (phones fire resize
        // events as the address bar slides, with the story's own size unchanged)
        if (cw === canvas.width && ch === canvas.height) return;
        canvas.width = cw;
        canvas.height = ch;
        ctx.imageSmoothingQuality = 'high';
        dirty = true;
        draw();
    };

    // ---------- the opening ----------
    // starts once the story fills most of the screen and its first frames are in (or after a
    // short wait, on a slow line); skipped if the visitor is already past the first part
    const introCheck = (now) => {
        if (introDone || introAt >= 0) return;
        if (target > 0.95) { introDone = true; ensure(); return; }
        let ready = 0;
        for (let i = 0; i <= INTRO_END; i++) if (bmps[i] || blobs[i]) ready++;
        const enough = ready >= INTRO_END - 3 || now - activeSince > 2500;
        if (enough && edge < H * 0.4) introAt = now;
    };

    // ---------- loop ----------
    // runs while something moves: the playhead catching up, the opening, a frame arriving.
    // On GSAP's ticker it runs right after the smooth scroll moves the page, in the same frame.
    const tick = () => {
        if (!active || dead) { stop(); return; }
        const now = performance.now();
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        const was = T;
        T += (target - T) * (1 - Math.exp(-dt * FOLLOW));
        if (Math.abs(target - T) < 1e-4) T = target;
        introCheck(now);
        const intro = !introDone && introAt >= 0;
        if (intro) {
            // a visitor scrolling on before the opening ends doesn't wait for it: it hurries
            introProg = Math.min(1, introProg + dt / (target > 0.95 ? 0.45 : INTRO_SECS));
            if (introProg >= 1) { introDone = true; ensure(); }
        }
        draw();
        if (T !== was || intro) onFrame?.(T);
        // at rest, once the opening has played: stop until something changes (while the
        // opening waits for its frames it keeps checking, at no drawing cost)
        if (T === target && !dirty && introDone) stop();
    };
    const raf = () => { if (running) { tick(); if (running) rafId = requestAnimationFrame(raf); } };
    let rafId = 0;
    function stop() {
        if (!running) return;
        running = false;
        if (ticker) ticker.remove(tick); else cancelAnimationFrame(rafId);
    }
    function wake() {
        if (running || !active || dead) return;
        running = true;
        last = performance.now();
        if (ticker) ticker.add(tick); else rafId = requestAnimationFrame(raf);
    }

    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    resize();

    return {
        setTarget: (t) => {
            const nt = Math.max(0, Math.min(12, t));
            // which way the visitor is going: the frames ahead get decoded first
            if (Math.abs(nt - target) > 1e-3) {
                const d = nt > target ? 1 : -1;
                if (d !== dir) { dir = d; ensure(); }
            }
            target = nt;
            wake();
        },
        setEdge: (px) => { edge = Math.max(0, px); wake(); },
        jump: (t) => {
            target = T = t;
            if (t > 0.95) introDone = true;
            dirty = true;
            draw();
            onFrame?.(T);
            ensure();
        },
        setActive: (on) => {
            if (on && !active) activeSince = performance.now();
            active = on;
            if (on) { dirty = true; wake(); } else stop();
        },
        // called once the intro is over and the page is idle: start loading the frames
        calibrate: start,
        resize,
        debug: {
            loaded: () => blobs.filter(Boolean).length,
            decoded: () => bmps.filter(Boolean).length,
            frame: () => shown,
            drawn: () => drawnIdx,
            drawMs: () => drawMs,
            draws: () => draws,
            spread: () => pb - pa,     // frames apart of the two pictures blended now (1 = neighbours)
            full: () => full.reduce((a, b) => a + b, 0),
            running: () => running,
            intro: () => (introDone ? 'done' : introAt < 0 ? 'waiting' : 'playing'),
        },
        dispose: () => {
            dead = true;
            stop();
            ro.disconnect();
            bmps.forEach((b) => b?.close());
            bmps.fill(null);
            blobs.fill(null);
        },
    };
}
