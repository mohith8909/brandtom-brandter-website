/*
 * The story as a filmed sequence: a 36-second film (six shots, one per part) cut into
 * still frames, drawn on the canvas as the visitor scrolls, so it plays forward and back
 * at their pace and in any browser. It takes the same calls as the 3D scene (scene.js),
 * so GlassStory can use either.
 *
 * Loading: nothing until the visitor scrolls towards the story (GlassStory calls calibrate).
 * Then the opening seconds, then every 16th frame, so the whole story works within a moment,
 * and the frames in between fill in after. Phones load every second frame (and blend between
 * them); with data saver on, only a sparse set loads.
 *
 * Smoothness: the playhead sits between two frames most of the time, so both are drawn, the
 * later one faded in by how far along it is. Slow scrolling glides instead of stepping.
 *
 * Memory: frames are kept as their small compressed files. Only the frames around the
 * playhead (plus a sparse set across the film, for fast scrubbing) are decoded at a time,
 * so a phone never holds hundreds of full-size pictures.
 */

const FRAMES = 720;           // 0.0 s to 35.95 s at 20 frames a second
const FPS = 20;
const SRC = (i) => `/assets/story/film/${String(i).padStart(3, '0')}.webp`;
const PARALLEL = 6;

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

export function createFilmPlayer(canvas, { onFrame } = {}) {
    const ctx = canvas.getContext('2d', { alpha: false });
    const saveData = !!navigator.connection?.saveData;
    const coarse = window.matchMedia?.('(pointer: coarse)').matches;
    // decoded frames kept ready: a sparse set across the film, plus a window round the playhead
    const KEY = coarse ? 32 : 16;
    const WIN = coarse ? 24 : 32;
    // phones get every second frame (blending covers the gaps): half the download and memory
    const PASSES = saveData ? [16] : coarse ? [16, 8, 4, 2] : [16, 8, 4, 2, 1];
    const INTRO_STEP = saveData ? 8 : coarse ? 2 : 1;

    const blobs = new Array(FRAMES).fill(null);  // compressed files
    const bmps = new Array(FRAMES).fill(null);   // decoded, ready to draw

    let T = 0, target = 0, last = performance.now(), raf = 0, active = false, dead = false;
    let W = 1, H = 1, tall = false;
    // the opening: -1 not started, then the time it started; done once it has played (or skipped)
    let introAt = -1, introDone = false, activeSince = 0, introProg = 0;

    const introP = () => (introDone ? 1 : introProg);
    const shownTime = () => filmTime(T) * easeOut(introP());
    const toFrame = (f) => Math.max(0, Math.min(FRAMES - 1, Math.round(f * FPS)));
    let shown = 0;                                  // frame on screen now
    const aim = () => toFrame(filmTime(target));    // frame the playhead is heading for

    // ---------- loading ----------
    let started = false;
    const queue = [];
    const start = () => {
        if (started) return;
        started = true;
        const seen = new Set();
        const add = (i) => { if (!seen.has(i)) { seen.add(i); queue.push(i); } };
        for (let i = 0; i <= INTRO_END; i += INTRO_STEP) add(i);
        for (const step of PASSES) for (let i = 0; i < FRAMES; i += step) add(i);
        add(FRAMES - 1); // the last part's resting frame
        for (let n = 0; n < PARALLEL; n++) next();
    };
    const next = () => {
        if (dead || !queue.length) return;
        // frames near the playhead jump the queue, so a visitor scrubbing early sees detail first
        const want = introDone ? aim() : shown;
        let pick = 0;
        if (queue.length > 1) {
            let best = Infinity;
            for (let k = 0; k < Math.min(queue.length, 40); k++) {
                const d = Math.abs(queue[k] - want) + k * 0.5;
                if (d < best) { best = d; pick = k; }
            }
        }
        const i = queue.splice(pick, 1)[0];
        fetch(SRC(i))
            .then((r) => (r.ok ? r.blob() : null))
            .then((b) => { if (!dead && b) { blobs[i] = b; ensure(); } })
            .catch(() => {})
            .finally(next);
    };

    // ---------- decoding: keep the frames that may be needed next, let the rest go ----------
    let busy = 0;
    const decoding = new Set();
    const wanted = (i, a, b) => i % KEY === 0 || Math.abs(i - a) <= WIN || Math.abs(i - b) <= WIN;
    const ensure = () => {
        if (dead) return;
        const a = shown, b = introDone ? aim() : Math.min(INTRO_END, shown + WIN);
        for (let i = 0; i < FRAMES; i++) {
            if (bmps[i] && !wanted(i, a, b)) { bmps[i].close(); bmps[i] = null; }
        }
        while (busy < 3) {
            let best = -1, bd = Infinity;
            for (let i = 0; i < FRAMES; i++) {
                if (!blobs[i] || bmps[i] || decoding.has(i) || !wanted(i, a, b)) continue;
                // the window round the playhead first (nearest first), the sparse set after
                const d = Math.min(Math.abs(i - a), Math.abs(i - b));
                const score = d <= WIN ? d : 1000 + d;
                if (score < bd) { bd = score; best = i; }
            }
            if (best < 0) break;
            const i = best;
            busy++;
            decoding.add(i);
            createImageBitmap(blobs[i])
                .then((bm) => {
                    if (dead) { bm.close(); return; }
                    bmps[i] = bm;
                    if (!raf) draw(performance.now()); // a frame arrived while nothing is moving
                })
                .catch(() => {})
                .finally(() => { busy--; decoding.delete(i); ensure(); });
        }
    };

    // ---------- drawing ----------
    // the ready frames either side of a position (the sparse set guarantees some close by)
    const below = (p) => { for (let i = Math.floor(p); i >= 0; i--) if (bmps[i]) return i; return -1; };
    const above = (p) => { for (let i = Math.ceil(p); i < FRAMES; i++) if (bmps[i]) return i; return -1; };
    let drawnIdx = -1, drawMs = 0;
    const draw = (now) => {
        const t0 = performance.now();
        const p = Math.max(0, Math.min(FRAMES - 1, shownTime() * FPS));
        const f = Math.round(p);
        if (f !== shown) { shown = f; ensure(); }
        let a = below(p), b = above(p);
        if (a < 0) a = b;
        if (b < 0) b = a;
        if (a < 0) return;
        // how far the playhead is from frame a towards frame b
        const mix = b > a ? (p - a) / (b - a) : 0;
        const img = bmps[a];
        drawnIdx = a + mix * (b - a);
        const cw = canvas.width, ch = canvas.height;
        ctx.fillStyle = '#0a0a0f';
        ctx.fillRect(0, 0, cw, ch);
        let s, cx, cy;
        if (tall) {
            // portrait: the film fills the upper part of the screen (the captions sit below)
            // and fades into the page colour; a full-height crop would cut away most of each shot
            s = Math.max(cw / img.width, (ch * 0.56) / img.height);
            cx = cw / 2; cy = ch * 0.34;
        } else {
            s = Math.max(cw / img.width, ch / img.height); // cover
            cx = cw / 2; cy = ch / 2;
        }
        // a slow drift, as if the camera were still running: a gentle push in and out and a
        // slight float, so a resting frame never looks like a still. Too slow to notice as motion.
        const t = now / 1000;
        s *= 1.03 + 0.015 * Math.sin((t * 2 * Math.PI) / 17);
        cx += Math.sin((t * 2 * Math.PI) / 23) * cw * 0.006;
        cy += Math.sin((t * 2 * Math.PI) / 19) * ch * 0.004;
        const w = img.width * s, h = img.height * s;
        const x = cx - w / 2, y = cy - h / 2;
        ctx.drawImage(img, x, y, w, h);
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
        // while the story slides up into view, its top edge melts into the section above
        // (gone by the time the story fills the screen)
        const top = canvas.getBoundingClientRect().top;
        const k = Math.max(0, Math.min(1, top / (H * 0.5)));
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
        drawMs = performance.now() - t0;
    };

    const resize = () => {
        const r = canvas.getBoundingClientRect();
        W = Math.max(1, r.width); H = Math.max(1, r.height);
        tall = W / H < 1;
        // the frames are 1280 wide: drawing much sharper than that only costs memory
        const pr = Math.min(window.devicePixelRatio || 1, 1.5);
        canvas.width = Math.round(W * pr);
        canvas.height = Math.round(H * pr);
        ctx.imageSmoothingQuality = 'high';
        draw(performance.now());
    };

    // ---------- the opening ----------
    // starts once the story fills most of the screen and its first frames are in (or after a
    // short wait, on a slow line); skipped if the visitor is already past the first part
    const introCheck = (now) => {
        if (introDone || introAt >= 0) return;
        if (target > 0.95) { introDone = true; ensure(); return; }
        let ready = 0;
        for (let i = 0; i <= INTRO_END; i++) if (bmps[i] || blobs[i]) ready++;
        const enough = ready >= Math.floor(INTRO_END / INTRO_STEP) - 3 || now - activeSince > 2500;
        if (enough && canvas.getBoundingClientRect().top < H * 0.4) introAt = now;
    };

    // ---------- loop ----------
    const frame = (now) => {
        raf = 0;
        if (!active || dead) return;
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        T += (target - T) * (1 - Math.exp(-dt * 9));
        if (Math.abs(target - T) < 1e-4) T = target;
        introCheck(now);
        if (!introDone && introAt >= 0) {
            // a visitor scrolling on before the opening ends doesn't wait for it: it hurries
            introProg = Math.min(1, introProg + dt / (target > 0.95 ? 0.45 : INTRO_SECS));
            if (introProg >= 1) { introDone = true; ensure(); }
        }
        draw(now);   // every frame while on screen: the drift keeps moving
        onFrame?.(T);
        raf = requestAnimationFrame(frame);
    };
    const wake = () => {
        if (raf || !active) return;
        last = performance.now();
        raf = requestAnimationFrame(frame);
    };

    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    resize();

    return {
        setTarget: (t) => { target = Math.max(0, Math.min(12, t)); wake(); },
        jump: (t) => {
            target = T = t;
            if (t > 0.95) introDone = true;
            draw(performance.now());
            onFrame?.(T);
            ensure();
        },
        setActive: (on) => {
            if (on && !active) activeSince = performance.now();
            active = on;
            if (on) wake();
        },
        // called once the visitor heads for the story: start loading the frames
        calibrate: start,
        resize,
        debug: {
            loaded: () => blobs.filter(Boolean).length,
            decoded: () => bmps.filter(Boolean).length,
            frame: () => shown,
            drawn: () => drawnIdx,
            drawMs: () => drawMs,
            intro: () => (introDone ? 'done' : introAt < 0 ? 'waiting' : 'playing'),
        },
        dispose: () => {
            dead = true;
            cancelAnimationFrame(raf);
            ro.disconnect();
            bmps.forEach((b) => b?.close());
            bmps.fill(null);
            blobs.fill(null);
        },
    };
}
