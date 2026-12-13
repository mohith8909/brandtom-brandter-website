/*
 * The story as flat motion graphics: one hexagon that keeps changing shape, drawn on a 2D
 * canvas from the scroll position (story time 0..12, the same time GlassStory's captions use).
 * Nothing is downloaded: every shape is worked out each frame, so it is sharp at any size and
 * plays at the visitor's pace, forwards and back.
 *
 *   01 Spark     a coral dot pulses on the empty page and grows into a hexagon
 *   02 Ideas     it bursts into a field of hexagons in every brand colour
 *   03 Strategy  they line up in a honeycomb; one coral cell is picked out by a crosshair
 *   04 Craft     that cell opens into six panels, each becoming a medium (phone, billboard...)
 *   05 Recall    the panels release hexagons that fly in arcs and snap into the logo
 *   06 Impact    the logo sends out ripples and the hexagons stack up into a rising chart
 *
 * The page colour floods in from the first spark as the story arrives (the sections around it
 * are ink), and ink floods back from the logo at the end, so the story joins the page without
 * a seam. It takes the same calls as the film and the 3D scene, so GlassStory can use any.
 */

import { HEAD_CELLS, HEAD_R } from './headCells';
import { MARK_SHAPES, MARK_HEAD, MARK_W, MARK_H } from './markShapes';

const INK = '#0A0A0F';
const PAPER = '#F4F1EC';
const C = {
    coral: [255, 51, 37], blue: [0, 163, 234], lime: [143, 215, 58],
    magenta: [174, 42, 115], plum: [121, 39, 132], royal: [49, 105, 201],
};
const PALETTE = [C.coral, C.blue, C.lime, C.magenta, C.plum, C.royal];
const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const hexToRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

// The logo's eight loose hexagons (logo-image pixels: centre x, centre y, height, colour), drawn
// as exact geometry; the head is the traced artwork (markShapes.js). Order = drawing order.
const LOOSE = [
    [151.5, 39, 36, '#D62C43'], [218, 83, 114, '#FF3325'], [88, 69, 44, '#FF372C'], [124, 98, 66, '#B02B73'],
    [88, 162.5, 47, '#00A1ED'], [183, 222, 118, '#00A3EA'], [170, 158, 66, '#AE2B73'], [134, 297, 50, '#90D639'],
];

// ---------- small helpers ----------
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const seg = (t, a, b) => clamp01((t - a) / (b - a));
const lerp = (a, b, t) => a + (b - a) * t;
const io = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const out3 = (x) => 1 - Math.pow(1 - x, 3);
const expo = (x) => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * x));
const back = (x) => { const c1 = 1.70158, c3 = c1 + 1; return x <= 0 ? 0 : 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };
const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

const rng = (seed) => () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

// A pointy-top hexagon; `round` 0 = sharp corners, 1 = a circle (the spark's dot)
function hexPath(ctx, x, y, r, round = 0, rot = 0) {
    const v = [];
    for (let k = 0; k < 6; k++) {
        const a = rot - Math.PI / 2 + (k * Math.PI) / 3;
        v.push([x + r * Math.cos(a), y + r * Math.sin(a)]);
    }
    if (round < 0.01) {
        ctx.moveTo(v[0][0], v[0][1]);
        for (let k = 1; k < 6; k++) ctx.lineTo(v[k][0], v[k][1]);
        ctx.closePath();
        return;
    }
    const cr = round * r * 0.866;
    const m = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const s = m(v[5], v[0]);
    ctx.moveTo(s[0], s[1]);
    for (let k = 0; k < 6; k++) {
        const n = m(v[k], v[(k + 1) % 6]);
        ctx.arcTo(v[k][0], v[k][1], n[0], n[1], cr);
    }
    ctx.closePath();
}

// ---------- the cast ----------
const N = 42;                     // hexagons in parts 1 to 4
const GRID_R = 0.085;             // honeycomb cell size (stage units)
const CORE_R = 0.21;              // the chosen cell, opened up in Craft
const PETAL_R = 0.2;
// Craft: the six panels around the chosen cell, from the top left, clockwise
const PETAL_ANGLES = [-120, -60, 0, 60, 120, 180];
const PETAL_COLORS = [C.magenta, C.blue, C.plum, C.lime, C.royal, C.blue];
const PETAL_ICONS = ['phone', 'billboard', 'film', 'speech', 'play', 'poster'];
const FLIGHT = 0.7;               // a logo cell's flight, story time
const FLY_END = 0.8;              // the part of it spent travelling (the rest is the landing)
const TRAILS = 3;                 // ghosts behind a fast-moving shape
const TRAIL_DT = 0.035;           // story time between ghosts
const LATTICE_DONE = 4.2;         // every cell of the full-screen honeycomb is in by then

function buildCast() {
    const rand = rng(7);
    const cast = [];
    // the honeycomb: cells inside an oval, nearest the middle first
    const sx = Math.sqrt(3) * GRID_R * 1.1, sy = 1.5 * GRID_R * 1.1;
    const cells = [];
    for (let row = -6; row <= 6; row++) {
        for (let col = -9; col <= 9; col++) {
            const x = (col + (row & 1 ? 0.5 : 0)) * sx, y = row * sy;
            if ((x / 1.0) ** 2 + (y / 0.62) ** 2 <= 1) cells.push([x, y]);
        }
    }
    cells.sort((a, b) => Math.hypot(a[0], a[1] * 1.4) - Math.hypot(b[0], b[1] * 1.4));
    const winner = [sx, 0];       // one cell right of the middle
    const free = cells.filter((c) => Math.hypot(c[0] - winner[0], c[1] - winner[1]) > 1e-6).slice(0, N - 1);

    for (let i = 0; i < N; i++) {
        let scatter;
        if (i === 0) scatter = { x: 0.2, y: -0.18, r: 0.11, color: C.coral, outline: false };
        else {
            const a = rand() * Math.PI * 2, d = Math.sqrt(rand());
            const big = rand() < 0.22;
            scatter = {
                x: Math.cos(a) * d * 1.02, y: Math.sin(a) * d * 0.86,
                r: big ? 0.1 + rand() * 0.07 : 0.025 + rand() * 0.05,
                color: PALETTE[(i + Math.floor(rand() * 3)) % PALETTE.length],
                outline: rand() < 0.13,
            };
        }
        cast.push({ i, scatter, delay: rand(), phase: rand() * 10, cell: null, petal: -1 });
    }
    // each hexagon takes the free cell nearest to where it drifted (so the move into line is short)
    cast[0].cell = winner;
    const left = free.slice();
    for (const p of cast.slice(1).sort((a, b) => b.scatter.r - a.scatter.r)) {
        let bi = 0, bd = Infinity;
        left.forEach((c, k) => { const d = Math.hypot(c[0] - p.scatter.x, c[1] - p.scatter.y); if (d < bd) { bd = d; bi = k; } });
        p.cell = left.splice(bi, 1)[0];
    }
    // the honeycomb pours into the chosen cell nearest first (0..1)
    const far = Math.max(...cast.map((p) => Math.hypot(p.cell[0] - winner[0], p.cell[1] - winner[1])));
    cast.forEach((p) => { p.merge = Math.hypot(p.cell[0] - winner[0], p.cell[1] - winner[1]) / far; });
    // the six cells next to the chosen one become Craft's panels
    const byNear = cast.slice(1).sort((a, b) =>
        Math.hypot(a.cell[0] - winner[0], a.cell[1] - winner[1]) - Math.hypot(b.cell[0] - winner[0], b.cell[1] - winner[1]));
    const used = new Set();
    PETAL_ANGLES.forEach((deg, k) => {
        // the nearest unused neighbour in roughly that direction
        const a = (deg * Math.PI) / 180;
        let best = null, bs = Infinity;
        for (const p of byNear.slice(0, 12)) {
            if (used.has(p)) continue;
            const dx = p.cell[0] - winner[0], dy = p.cell[1] - winner[1];
            const s = Math.hypot(dx - Math.cos(a) * sx, dy - Math.sin(a) * sx);
            if (s < bs) { bs = s; best = p; }
        }
        used.add(best);
        best.petal = k;
    });
    // faint outlines that drift behind the ideas (stage units, spread over the whole frame)
    const ghosts = [];
    for (let k = 0; k < 14; k++) {
        ghosts.push({ x: (rand() * 2 - 1) * 2.6, y: (rand() * 2 - 1) * 1.3, r: 0.22 + rand() * 0.5, phase: rand() * 10 });
    }
    return { cast, winner, ghosts };
}

// Logo cells (Recall): the head's cells and the eight loose hexagons, each flying in from a panel
function buildTiles() {
    const rand = rng(21);
    const tiles = [];
    HEAD_CELLS.forEach(([x, y, color]) => tiles.push({ x, y, r: HEAD_R, color: hexToRgb(color), loose: false }));
    LOOSE.forEach(([x, y, h, color]) => tiles.push({ x, y, r: h / 2, color: hexToRgb(color), loose: true }));
    // the head fills from the neck up, with some scatter; the loose hexagons arrive among them
    tiles.forEach((t) => {
        const up = 1 - (t.y - 40) / 320;
        t.order = t.loose ? 0.1 + rand() * 0.75 : clamp01(0.75 * up + 0.25 * rand());
        // each cell comes out of the panel nearest its colour (0 = the chosen cell, 1..6 = a panel),
        // so the panels visibly turn into the logo: lime into the chin, blue into the face...
        const srcs = [C.coral, ...PETAL_COLORS];
        let best = 0, bd = Infinity;
        srcs.forEach((sc, k) => {
            // (two panels are blue: the cells pick either)
            const dd = (sc[0] - t.color[0]) ** 2 + (sc[1] - t.color[1]) ** 2 + (sc[2] - t.color[2]) ** 2 + (k === 2 || k === 6 ? rand() * 400 : 0);
            if (dd < bd) { bd = dd; best = k; }
        });
        t.src = best;
        t.bend = (rand() < 0.5 ? -1 : 1) * (0.25 + rand() * 0.35);
        t.spin = (rand() < 0.5 ? -1 : 1);
    });
    tiles.forEach((t) => { t.ts = 7.1 + t.order * 1.25; });
    return tiles;
}

// ---------- icons for the six media (drawn in a box from -1 to 1) ----------
function drawIcon(ctx, kind, x, y, s, lw) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    ctx.lineWidth = lw / s;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.fillStyle = PAPER;
    ctx.strokeStyle = INK;
    const rr = (x0, y0, w, h, r) => { ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x0, y0, w, h, r); else ctx.rect(x0, y0, w, h); };
    if (kind === 'phone') {
        rr(-0.38, -0.7, 0.76, 1.4, 0.14); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(-0.1, -0.56); ctx.lineTo(0.1, -0.56); ctx.stroke();
    } else if (kind === 'billboard') {
        ctx.beginPath(); ctx.moveTo(-0.35, 0.3); ctx.lineTo(-0.35, 0.72); ctx.moveTo(0.35, 0.3); ctx.lineTo(0.35, 0.72); ctx.stroke();
        rr(-0.78, -0.5, 1.56, 0.82, 0.05); ctx.fill(); ctx.stroke();
        ctx.beginPath();
        for (const lx of [-0.45, 0, 0.45]) { ctx.moveTo(lx, -0.5); ctx.lineTo(lx, -0.66); ctx.moveTo(lx - 0.1, -0.66); ctx.lineTo(lx + 0.1, -0.66); }
        ctx.stroke();
    } else if (kind === 'film') {
        rr(-0.78, -0.52, 1.56, 1.04, 0.08); ctx.fill(); ctx.stroke();
        ctx.fillStyle = INK;
        for (let k = 0; k < 4; k++) {
            const yy = -0.38 + k * 0.25;
            ctx.fillRect(-0.68, yy - 0.05, 0.12, 0.1);
            ctx.fillRect(0.56, yy - 0.05, 0.12, 0.1);
        }
        ctx.beginPath(); ctx.rect(-0.42, -0.34, 0.84, 0.68); ctx.stroke();
    } else if (kind === 'speech') {
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(-0.72, -0.55, 1.44, 0.9, 0.2); else ctx.rect(-0.72, -0.55, 1.44, 0.9);
        ctx.moveTo(-0.3, 0.35); ctx.lineTo(-0.42, 0.7); ctx.lineTo(0.02, 0.35);
        ctx.fill(); ctx.stroke();
        ctx.fillStyle = PAPER; ctx.fillRect(-0.28, 0.3, 0.27, 0.1); // hide the seam under the tail
    } else if (kind === 'play') {
        ctx.beginPath(); ctx.arc(0, 0, 0.62, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = INK;
        ctx.beginPath(); ctx.moveTo(-0.18, -0.3); ctx.lineTo(0.32, 0); ctx.lineTo(-0.18, 0.3); ctx.closePath(); ctx.fill();
    } else if (kind === 'poster') {
        ctx.beginPath(); ctx.moveTo(-0.34, -0.62); ctx.lineTo(-0.34, -0.85); ctx.moveTo(0.34, -0.62); ctx.lineTo(0.34, -0.85); ctx.stroke();
        rr(-0.52, -0.62, 1.04, 1.36, 0.04); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
}

export function createMorphScene(canvas, { onFrame } = {}) {
    let ctx = canvas.getContext('2d', { alpha: false });
    // the full-screen honeycomb, drawn once and reused (see drawGuides)
    let latticeCv = null, latticeKey = '';
    const { cast, winner, ghosts } = buildCast();
    let anchors = [];                     // where each caption's numbered hexagon is (CSS px)
    const tiles = buildTiles();
    const launches = Array.from({ length: 7 }, (_, k) => tiles.filter((c) => c.src === k).map((c) => c.ts).sort((a, b) => a - b));
    // hover on the Craft panels (0..5) and the chosen cell (6), eased
    const hoverAmt = new Float32Array(7);
    let hoverOn = -1;
    // the logo, once, as paths in its own pixels
    const markPaths = MARK_SHAPES.map(([color, loops]) => {
        const p = new Path2D();
        for (const l of loops) {
            p.moveTo(l[0], l[1]);
            for (let k = 2; k < l.length; k += 2) p.lineTo(l[k], l[k + 1]);
            p.closePath();
        }
        return [color, p];
    });
    // the head's outline: the colours reach a little past it and are clipped to it
    const headPath = new Path2D();
    headPath.moveTo(MARK_HEAD[0], MARK_HEAD[1]);
    for (let k = 2; k < MARK_HEAD.length; k += 2) headPath.lineTo(MARK_HEAD[k], MARK_HEAD[k + 1]);
    headPath.closePath();

    let W = 1, H = 1, dpr = 1, tall = false, lastW = 0, lastH = 0;
    // the free band between the header and the words (CSS px from the top), set by the page;
    // used on phones, where both crowd the stage
    let band = null;
    // the stage's resting centre and unit, and how far it rises and zooms for Craft
    let cy0 = 0, u0 = 1, craftLift = 0, craftZoom = 1;
    let cx = 0, cy = 0, u = 1;            // stage centre and unit, CSS px
    let T = 0, target = 0, edge = 0;
    let raf = 0, active = false, dead = false, last = performance.now(), drawMs = 0, drawnAt = 0;

    const resize = () => {
        const r = canvas.getBoundingClientRect();
        W = Math.max(1, r.width); H = Math.max(1, r.height);
        tall = W / H < 1;
        dpr = Math.min(window.devicePixelRatio || 1, 2);
        // full sharpness on high-resolution screens (flat shapes are cheap to fill); only very
        // large screens (beyond about 2560 x 1600 at 2x) draw a little softer
        if (W * H * dpr * dpr > 16.5e6) dpr = Math.sqrt(16.5e6 / (W * H));
        const cw = Math.round(W * dpr), ch = Math.round(H * dpr);
        // a phone's address bar sliding fires resize without changing the story's size:
        // keep the drawing surface then (resetting it clears and reallocates it, a visible hitch)
        if (canvas.width === cw && canvas.height === ch && W === lastW && H === lastH) return;
        lastW = W; lastH = H;
        canvas.width = cw;
        canvas.height = ch;
        layout();
    };
    // Where the stage sits. The shapes reach about one stage unit above and below its centre,
    // so on phones the stage is centred in the free band and sized to fill it
    const layout = () => {
        const b = band && band.bottom - band.top > 80 ? band : null;
        if (tall) {
            if (b) { cx = W * 0.5; cy = (b.top + b.bottom) / 2; u = Math.min(W * 0.44, (b.bottom - b.top) * 0.47); }
            else { cx = W * 0.5; cy = H * 0.33; u = Math.min(W * 0.44, H * 0.245); }   // clear of the header above, the words below
            // Craft's cluster is compact (about 0.55 units up and down, 0.57 across), so the
            // camera zooms in on it to fill the room between the header and Craft's words
            // (which run higher, with the service tags) and rises to sit in that room
            craftLift = 0; craftZoom = 1;
            if (b) {
                const bottom = b.craft || b.bottom;
                const uc = Math.max(u, Math.min((bottom - b.top - 24) / 1.1, W * 0.79));
                craftZoom = uc / u;
                const want = Math.max(b.top + 0.55 * uc + 12, Math.min(cy, bottom - 0.55 * uc - 12));
                craftLift = want - cy;
            }
        } else {
            // the stage takes the width the words leave free (they end at 6vw + min(38vw, 560px)),
            // so on wide screens it grows instead of floating small on the right
            const words = W * 0.06 + Math.min(W * 0.38, 560);
            const free = W - words;
            u = Math.min(free * 0.48, H * 0.47);
            cx = words + free * 0.5; cy = H * 0.5;
            // a phone on its side: the header and the progress bar take a large share of the height
            if (b && H < 520) { cy = (b.top + b.bottom) / 2; u = Math.min(free * 0.48, (b.bottom - b.top) * 0.5); }
            // Craft: zoom in on the compact cluster, within the free width and clear of the header and the progress bar
            // (a little less than it could, so the cluster keeps some air around it)
            const room = b && H < 520 ? b.bottom - b.top : H - 260;
            craftLift = 0;
            craftZoom = Math.max(u, Math.min(free * 0.7, room / 1.1)) / u;
        }
        cy0 = cy; u0 = u;
        latticeKey = '';
        draw(performance.now());
    };

    // stage units to CSS px
    const X = (x) => cx + x * u;
    const Y = (y) => cy + y * u;

    // where the logo sits: centred for Recall, moving left and smaller for Impact
    const markPlace = (t) => {
        const m = io(seg(t, 9.95, 10.6));
        const hUnits = (tall ? 1.55 : 1.6) * lerp(1, tall ? 0.78 : 0.74, m);
        const s = (hUnits * u) / MARK_H;           // CSS px per logo pixel
        const mx = lerp(0, tall ? -0.42 : -0.3, m), my = lerp(0, -0.04, m);
        return { s, x0: X(mx) - (MARK_W / 2) * s, y0: Y(my) - (MARK_H / 2) * s };
    };
    const markPt = (mp, x, y) => [mp.x0 + x * mp.s, mp.y0 + y * mp.s];

    const drawMark = (mp) => {
        ctx.save();
        ctx.translate(mp.x0, mp.y0);
        ctx.scale(mp.s, mp.s);
        ctx.save();
        ctx.clip(headPath);
        ctx.lineJoin = 'round';
        ctx.lineWidth = 0.6;            // (logo pixels) closes hairline gaps where two colours meet
        for (const [color, p] of markPaths) {
            ctx.fillStyle = color;
            ctx.strokeStyle = color;
            ctx.fill(p, 'evenodd');
            ctx.stroke(p);
        }
        ctx.restore();
        for (const [x, y, h, color] of LOOSE) {
            ctx.beginPath();
            hexPath(ctx, x, y, h / 2);
            ctx.fillStyle = color;
            ctx.fill();
        }
        ctx.restore();
    };

    // ---------- where things are at a given story time ----------
    const DIST = Math.sqrt(3) * CORE_R + 0.035;
    const petalXY = (k) => { const a = (PETAL_ANGLES[k] * Math.PI) / 180; return [Math.cos(a) * DIST, Math.sin(a) * DIST]; };
    // how much of a panel (or the chosen cell) is left while its cells fly off to the logo
    const srcLeft = (src, tt) => {
        const list = launches[src];
        if (!list.length) return 1 - seg(tt, 7.1, 7.6);
        let gone = 0;
        while (gone < list.length && list[gone] <= tt) gone++;
        return 1 - gone / list.length;
    };

    // one of the 42 hexagons of parts 1 to 4, at story time tt
    const coreAt = (p, tt, sec) => {
        const d = p.delay;
        const burst = p.i === 0 ? io(seg(tt, 0.95, 1.7)) : expo(seg(tt, 0.95 + d * 0.3, 1.95 + d * 0.3));
        const grid = io(seg(tt, 2.95 + d * 0.45, 3.75 + d * 0.45));
        const S = p.scatter;
        // Spark: everything waits at the centre; only the first hexagon shows
        let x = lerp(0, S.x, burst), y = lerp(0, S.y, burst);
        let r = p.i === 0 ? lerp(lerp(0.035, 0.1, io(seg(tt, 0, 0.9))), S.r, burst) : S.r * burst;
        const round = p.i === 0 ? 1 - io(seg(tt, 0.1, 0.85)) : 0;
        if (p.i === 0 && tt < 1.2) r *= 1 + 0.05 * Math.sin(sec * 2.6) * (1 - seg(tt, 0.9, 1.2));
        let rot = 0, squash = 0;
        // Ideas: a slow drift so the field is never still
        const drift = burst * (1 - grid);
        if (drift > 0) {
            x += 0.022 * drift * Math.sin(sec * 0.55 + p.phase);
            y += 0.022 * drift * Math.cos(sec * 0.47 + p.phase * 1.3);
            rot = 0.22 * drift * Math.sin(sec * 0.35 + p.phase);
        }
        let fillA = S.outline ? 0 : 0.9, strokeA = S.outline ? 0.45 : 0;
        let color = S.color;
        // Strategy: into the honeycomb, as outlines (the chosen one stays solid coral)
        if (grid > 0) {
            x = lerp(x, p.cell[0], grid); y = lerp(y, p.cell[1], grid);
            r = lerp(r, GRID_R * 0.93, grid);
            if (p.i === 0) { fillA = 0.95; strokeA = 0; color = mix(color, C.coral, grid); }
            else { fillA = lerp(fillA, 0, grid); strokeA = lerp(strokeA, 0.3, grid); }
        }
        if (p.i === 0) {
            // the crosshair locks on: a quick squash and settle
            const sq = seg(tt, 4.5, 4.85);
            squash = Math.sin(sq * Math.PI) * 0.16 * (1 - sq);
            // Craft: it moves to the middle and grows, swelling as the other cells pour into it
            const craft = io(seg(tt, 4.95, 5.7));
            if (craft > 0) {
                x = lerp(x, 0, craft); y = lerp(y, 0, craft); r = lerp(r, CORE_R, craft);
                r *= 1 + 0.1 * Math.sin(Math.PI * seg(tt, 4.9, 5.75));
            }
            if (tt > 7.05) r *= Math.pow(srcLeft(0, tt), 0.6);
        } else if (p.petal >= 0) {
            // six neighbours become the panels
            const craft = io(seg(tt, 4.95 + d * 0.25, 5.75 + d * 0.25));
            if (craft > 0) {
                const [px0, py0] = petalXY(p.petal);
                x = lerp(x, px0, craft); y = lerp(y, py0, craft);
                r = lerp(r, PETAL_R, craft);
                color = PETAL_COLORS[p.petal];
                fillA = lerp(0, 0.92, craft); strokeA = lerp(0.3, 0, craft);
            }
            if (tt > 7.05) r *= Math.pow(srcLeft(p.petal + 1, tt), 0.6);
        } else {
            // the rest of the honeycomb pours into the chosen cell, nearest first, turning coral
            const m = io(seg(tt, 4.85 + p.merge * 0.5, 5.3 + p.merge * 0.5));
            if (m > 0) {
                const c0 = coreAt(cast[0], tt, sec);
                x = lerp(x, c0.x, m); y = lerp(y, c0.y, m);
                r = lerp(r, r * 0.3, m);
                color = C.coral;
                fillA = 0.9 * seg(m, 0, 0.25) * (1 - seg(m, 0.8, 1));
                strokeA *= 1 - seg(m, 0, 0.3);
                if (m >= 1) r = 0;
            }
        }
        return { x, y, r, round, rot, squash, fillA, strokeA, color };
    };

    // a logo cell in flight: it travels for the first FLY_END of its time, then pops and settles
    const tileAt = (c, f, mp) => {
        const e = io(Math.min(1, f / FLY_END));
        const [sx, sy] = c.src > 0 ? petalXY(c.src - 1) : [0, 0];
        const S = [X(sx), Y(sy)], E = markPt(mp, c.x, c.y);
        const dx = E[0] - S[0], dy = E[1] - S[1];
        const Cx = (S[0] + E[0]) / 2 - dy * c.bend, Cy = (S[1] + E[1]) / 2 + dx * c.bend;
        const x = (1 - e) * (1 - e) * S[0] + 2 * (1 - e) * e * Cx + e * e * E[0];
        const y = (1 - e) * (1 - e) * S[1] + 2 * (1 - e) * e * Cy + e * e * E[1];
        const pop = f > FLY_END ? Math.sin((Math.PI * (f - FLY_END)) / (1 - FLY_END)) * 0.2 : 0;
        const r = c.r * mp.s * (lerp(c.loose ? 0.4 : 1.4, 1, e) + pop);
        return { x, y, r, rot: (1 - e) * c.spin * (Math.PI / 3) };
    };

    // ---------- the construction lines: a faint layer behind the shapes, filling the frame ----------
    // Thin lines at a few per cent ink, like a designer's construction lines. Each part has its
    // own: the spark's rings carry on to the edges, faint outlines drift behind the ideas, the
    // honeycomb runs on to the edges with the crosshair's guides, lines run out from the panels,
    // the logo cells leave their flight paths, and the chart gets its grid.
    const chartGeo = () => {
        // (kept inside the stage: the last column ends just under one stage unit right of centre)
        const cr = 0.046;
        // (phones: a size smaller and further in, clear of the screen's edge and the logo)
        const c = tall ? 0.04 : cr;
        return { cr: c, cdx: Math.sqrt(3) * c * 1.18, cdy: c * 2.14, x0: tall ? 0.33 : 0.44, base: tall ? 0.56 : 0.62 };
    };
    // the honeycomb running on to the screen's edges (Strategy), at story time t
    const drawLattice = (t, A) => {
        const sx = Math.sqrt(3) * GRID_R * 1.1, sy = 1.5 * GRID_R * 1.1;
        const cols = Math.ceil(W / (sx * u) / 2) + 2, rows = Math.ceil(H / (sy * u) / 2) + 2;
        for (let row = -rows; row <= rows; row++) {
            for (let col = -cols; col <= cols; col++) {
                const x = (col + (row & 1 ? 0.5 : 0)) * sx, y = row * sy;
                if (x * x + (y / 0.62) ** 2 <= 1) continue;          // the real honeycomb
                const d = Math.hypot(x, y * 1.3);
                const a = seg(t, 3.0 + (d - 1) * 0.22, 3.4 + (d - 1) * 0.22) * Math.max(0, 1 - (d - 1) / 3.4);
                if (a <= 0.01) continue;
                ctx.beginPath();
                hexPath(ctx, X(x), Y(y), GRID_R * 0.93 * u * (0.6 + 0.4 * a));
                ctx.strokeStyle = A(0.11 * a);
                ctx.stroke();
            }
        }
    };

    const drawGuides = (t, sec, mp, line, px) => {
        const A = (a) => `${line}${Math.max(0, a).toFixed(3)})`;
        const reach = Math.hypot(Math.max(cx, W - cx), Math.max(cy, H - cy));
        ctx.lineWidth = px * 0.8;

        // 01 Spark: the rings carry on to the edges of the screen
        const v0 = 1 - seg(t, 0.9, 1.4);
        if (v0 > 0) {
            const f = (sec * 0.12) % 1;
            for (let k = 0; k < 12; k++) {
                const R = (0.7 + (k + f) * 0.42) * u;
                if (R > reach * 1.2) break;
                ctx.beginPath();
                hexPath(ctx, X(0), Y(0), R);
                ctx.strokeStyle = A(0.1 * v0 * (1 - R / (reach * 1.2)) * Math.min(1, (k + f) / 1.5));
                ctx.stroke();
            }
        }

        // 02 Ideas: large faint outlines drift slowly behind the coloured ones
        const v1 = seg(t, 0.95, 1.6) * (1 - seg(t, 3.0, 3.6));
        if (v1 > 0) {
            for (const g of ghosts) {
                const gx = X(g.x * lerp(0.6, 1, v1) + 0.05 * Math.sin(sec * 0.11 + g.phase));
                const gy = Y(g.y * lerp(0.6, 1, v1) + 0.04 * Math.cos(sec * 0.09 + g.phase));
                ctx.beginPath();
                hexPath(ctx, gx, gy, g.r * u, 0, 0.15 * Math.sin(sec * 0.07 + g.phase));
                ctx.strokeStyle = A(0.075 * v1);
                ctx.stroke();
            }
        }

        // 03 Strategy: the honeycomb runs on to the edges; the crosshair's guides cross the screen
        const v2 = seg(t, 3.0, 3.5) * (1 - seg(t, 4.9, 5.3));
        if (v2 > 0 && t >= LATTICE_DONE) {
            // every cell is in: draw the saved picture rather than ~360 outlines each frame
            const key = `${W}x${H}x${dpr}x${line}x${u.toFixed(1)}`;
            if (latticeKey !== key) {
                latticeKey = key;
                latticeCv = latticeCv || document.createElement('canvas');
                latticeCv.width = canvas.width; latticeCv.height = canvas.height;
                const main = ctx;
                ctx = latticeCv.getContext('2d');
                ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
                ctx.clearRect(0, 0, W, H);
                ctx.lineWidth = px * 0.8;
                drawLattice(LATTICE_DONE, A);
                ctx = main;
            }
            ctx.save();
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.globalAlpha = v2;
            ctx.drawImage(latticeCv, 0, 0);
            ctx.restore();
        } else if (v2 > 0) {
            ctx.save();
            ctx.globalAlpha = v2;
            drawLattice(t, A);
            ctx.restore();
        }
        const cross = back(seg(t, 3.95, 4.45)) * (1 - seg(t, 4.95, 5.25));

        if (cross > 0) {
            const wx = X(winner[0]), wy = Y(winner[1]);
            ctx.beginPath();
            ctx.moveTo(wx - (wx + 10) * Math.min(1, cross), wy); ctx.lineTo(wx + (W - wx + 10) * Math.min(1, cross), wy);
            ctx.moveTo(wx, wy - (wy + 10) * Math.min(1, cross)); ctx.lineTo(wx, wy + (H - wy + 10) * Math.min(1, cross));
            ctx.strokeStyle = A(0.16 * Math.min(1, cross));
            ctx.stroke();
            // measuring ticks along the horizontal guide, one per honeycomb cell
            const step = Math.sqrt(3) * GRID_R * 1.1 * u;
            ctx.beginPath();
            for (let k = -20; k <= 20; k++) {
                const x = wx + k * step;
                if (k === 0 || x < 0 || x > W) continue;
                ctx.moveTo(x, wy - 4); ctx.lineTo(x, wy + 4);
            }
            ctx.strokeStyle = A(0.2 * Math.min(1, cross));
            ctx.stroke();
        }

        // 04 Craft: lines run out from each panel to the edges, and a ring holds them together
        const v3 = out3(seg(t, 5.6, 6.15)) * (1 - seg(t, 6.9, 7.15));
        if (v3 > 0) {
            ctx.beginPath();
            PETAL_ANGLES.forEach((deg) => {
                const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
                const r0 = (DIST + PETAL_R * 1.02) * u;
                const r1 = r0 + (reach * 1.3 - r0) * v3;
                ctx.moveTo(X(0) + c * r0, Y(0) + s * r0);
                ctx.lineTo(X(0) + c * r1, Y(0) + s * r1);
            });
            ctx.strokeStyle = A(0.12 * v3);
            ctx.stroke();
            ctx.beginPath();
            hexPath(ctx, X(0), Y(0), (DIST + PETAL_R * 1.5) * u, 0, Math.PI / 6);
            ctx.strokeStyle = A(0.08 * v3);
            ctx.stroke();
        }

        // 05 Recall: the logo cells leave faint flight paths behind them
        const v4 = seg(t, 7.1, 7.4) * (1 - seg(t, 9.1, 9.7));
        if (v4 > 0) {
            ctx.strokeStyle = A(0.1 * v4);
            ctx.beginPath();
            tiles.forEach((c, i) => {
                if (i % 3 || t < c.ts) return;
                const f = Math.min(FLY_END, seg(t, c.ts, c.ts + FLIGHT));
                for (let k = 0; k <= 14; k++) {
                    const p = tileAt(c, (f * k) / 14, mp);
                    if (k === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
                }
            });
            ctx.stroke();
        }

        // 06 Impact: the chart's grid, out to the edge
        const v5 = seg(t, 10.1, 10.6);
        if (v5 > 0) {
            const g = chartGeo();
            const left = X(g.x0 - 0.12) - (X(g.x0 - 0.12) - X(-0.2)) * 0;
            ctx.beginPath();
            for (let row = 0; row <= 7; row++) {
                const y = Y(g.base + g.cr * 1.25 - row * g.cdy);
                ctx.moveTo(left + (W - left) * (1 - v5), y);
                ctx.lineTo(W, y);
            }
            ctx.strokeStyle = A(0.1 * v5);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(left + (W - left) * (1 - v5), Y(g.base + g.cr * 1.25));
            ctx.lineTo(W, Y(g.base + g.cr * 1.25));
            ctx.strokeStyle = A(0.22 * v5);
            ctx.stroke();
        }
    };

    // ---------- the line from each caption to what it is about ----------
    // From the caption's numbered hexagon across the gap: straight, then at the hexagon's 30°
    // to the shape that matters in that part. It draws itself in as the words arrive and
    // pulls back before they leave. (Wide screens only: on tall ones the words sit below.)
    const STEP_AT = [0, 1.45, 3.6, 5.3, 7.75, 10.2];
    const drawLeader = (t, sec, mp, line, px, textIn) => {
        if (tall || !anchors.length) return;
        let i = 0;
        for (let k = 0; k < STEP_AT.length; k++) if (t >= STEP_AT[k]) i = k;
        const a = anchors[i];
        if (!a) return;
        const inP = i === 0 ? 1 : out3(seg(t, STEP_AT[i] + 0.3, STEP_AT[i] + 0.8));
        const outP = i < STEP_AT.length - 1 ? seg(t, STEP_AT[i + 1] - 0.45, STEP_AT[i + 1] - 0.25) : 0;   // as the words leave
        const prog = inP * (1 - outP) * textIn;
        if (prog <= 0.01) return;
        let E;
        if (i === 0) E = [X(0) - 0.14 * u, Y(0)];
        else if (i === 1) { const p = coreAt(cast[0], t, sec); E = [X(p.x), Y(p.y)]; }
        else if (i === 2) E = [X(winner[0]) - 0.17 * u, Y(winner[1])];
        else if (i === 3) { const [x, y] = petalXY(5); E = [X(x), Y(y)]; }
        else E = markPt(mp, 88, 162.5);
        const S = [a.x, a.y];
        if (E[0] - S[0] < 40) return;
        // straight across, then one 30° leg to the target
        const dy = E[1] - S[1];
        let P = [E[0] - Math.abs(dy) * Math.sqrt(3), S[1]];
        if (P[0] < S[0] + 20) P = [S[0] + 20, S[1]];
        const pts = [S, P, E];
        const segs = [Math.hypot(P[0] - S[0], P[1] - S[1]), Math.hypot(E[0] - P[0], E[1] - P[1])];
        let left = (segs[0] + segs[1]) * prog;
        ctx.beginPath();
        ctx.moveTo(S[0], S[1]);
        let end = S;
        for (let k = 0; k < 2; k++) {
            const [p0, p1] = [pts[k], pts[k + 1]];
            const l = Math.min(left, segs[k]);
            if (l <= 0) break;
            end = [p0[0] + ((p1[0] - p0[0]) * l) / segs[k], p0[1] + ((p1[1] - p0[1]) * l) / segs[k]];
            ctx.lineTo(end[0], end[1]);
            left -= l;
        }
        ctx.lineWidth = px;
        ctx.strokeStyle = `${line}${(0.45).toFixed(3)})`;
        ctx.stroke();
        // a small hexagon at the far end
        ctx.beginPath();
        hexPath(ctx, end[0], end[1], 3.2 * px);
        ctx.fillStyle = `${line}0.75)`;
        ctx.fill();
    };

    // ---------- one frame ----------
    const draw = (now) => {
        const t0 = performance.now();
        const sec = now / 1000;
        const t = T;
        // (the whole picture drifts up into Craft and back down after it, as one camera move)
        // (the camera pushes in on Craft and pulls back after it, as one move with the rise)
        const cam = io(seg(t, 5.25, 5.95)) * (1 - io(seg(t, 6.95, 7.6)));
        cy = cy0 + craftLift * cam;
        u = u0 * (1 + (craftZoom - 1) * cam);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const px = Math.max(1, u / 260);        // a hairline that scales a little with the stage

        // background: the page colour floods in from the spark as the story arrives,
        // and ink floods back from the logo at the end
        const far = Math.hypot(Math.max(cx, W - cx), Math.max(cy, H - cy)) / 0.866 + 4;
        const flood = io(clamp01(1 - edge / (H * 0.8)));
        if (flood >= 1) { ctx.fillStyle = PAPER; ctx.fillRect(0, 0, W, H); }
        else {
            ctx.fillStyle = INK; ctx.fillRect(0, 0, W, H);
            if (flood > 0) { ctx.beginPath(); hexPath(ctx, cx, cy, far * flood); ctx.fillStyle = PAPER; ctx.fill(); }
        }
        const mp = markPlace(t);
        const inkBack = io(seg(t, 11.3, 11.95));
        if (inkBack > 0) {
            const [mx, my] = markPt(mp, MARK_W / 2, MARK_H / 2);
            const farM = Math.hypot(Math.max(mx, W - mx), Math.max(my, H - my)) / 0.866 + 4;
            ctx.beginPath(); hexPath(ctx, mx, my, farM * inkBack, 0, 0); ctx.fillStyle = INK; ctx.fill();
        }
        const onInk = inkBack > 0.5;
        const line = onInk ? 'rgba(244,241,236,' : 'rgba(10,10,15,';

        // ---- the construction lines, and the line from the words ----
        drawGuides(t, sec, mp, line, px);
        drawLeader(t, sec, mp, line, px, clamp01((flood - 0.6) / 0.4));

        // ---- 01 Spark: rings pulse out from the dot ----
        const sparkVis = 1 - seg(t, 0.85, 1.25);
        if (sparkVis > 0) {
            ctx.lineWidth = px;
            for (let k = 0; k < 3; k++) {
                const f = (sec * 0.42 + k / 3) % 1;
                ctx.beginPath();
                hexPath(ctx, X(0), Y(0), (0.13 + f * 0.5) * u);
                ctx.strokeStyle = `${line}${(Math.pow(1 - f, 1.6) * 0.5 * sparkVis).toFixed(3)})`;
                ctx.stroke();
            }
        }

        // ---- 01 to 04: the hexagons ----
        // ghosts first (behind): where each fast-moving hexagon was a moment ago, fading out,
        // like the smear frames of hand-made animation
        for (const p of cast) {
            const now0 = coreAt(p, t, sec);
            if (now0.r * u < 0.3) continue;
            const prev = coreAt(p, t - TRAIL_DT, sec);
            if (Math.hypot(now0.x - prev.x, now0.y - prev.y) < 0.012) continue;
            for (let k = TRAILS; k >= 1; k--) {
                const g = coreAt(p, t - TRAIL_DT * k, sec);
                const a = Math.max(g.fillA, g.strokeA * 0.6) * (0.3 / k);
                if (g.r * u < 0.3 || a < 0.01) continue;
                ctx.beginPath();
                hexPath(ctx, X(g.x), Y(g.y), g.r * u * (1 - 0.08 * k), g.round, g.rot);
                ctx.fillStyle = rgba(g.color, a);
                ctx.fill();
            }
        }
        for (const p of cast) {
            const s = coreAt(p, t, sec);
            const hv = p.i === 0 ? hoverAmt[6] : p.petal >= 0 ? hoverAmt[p.petal] : 0;
            const r = s.r * (1 + 0.08 * hv);
            if (r * u < 0.3 || (s.fillA < 0.01 && s.strokeA < 0.01)) continue;
            ctx.beginPath();
            if (s.squash) {
                ctx.save();
                ctx.translate(X(s.x), Y(s.y));
                ctx.scale(1 + s.squash, 1 - s.squash);
                hexPath(ctx, 0, 0, r * u, s.round, s.rot);
                ctx.restore();
            } else hexPath(ctx, X(s.x), Y(s.y), r * u, s.round, s.rot);
            if (s.fillA > 0.01) { ctx.fillStyle = rgba(s.color, s.fillA); ctx.fill(); }
            if (s.strokeA > 0.01) { ctx.lineWidth = px; ctx.strokeStyle = `${line}${s.strokeA.toFixed(3)})`; ctx.stroke(); }
        }

        // ---- 03 Strategy: the crosshair picks out the chosen cell ----
        const crossOut = 1 - seg(t, 4.95, 5.25);
        const lines = back(seg(t, 3.95, 4.45)), ring = io(seg(t, 4.05, 4.6));
        if (lines > 0 && crossOut > 0) {
            const wx = X(winner[0]), wy = Y(winner[1]);
            const L = 0.44 * u * lines;
            ctx.lineWidth = px * 1.4;
            ctx.strokeStyle = `${line}${(0.85 * crossOut).toFixed(3)})`;
            ctx.beginPath();
            ctx.moveTo(wx - L, wy); ctx.lineTo(wx + L, wy);
            ctx.moveTo(wx, wy - L); ctx.lineTo(wx, wy + L);
            ctx.stroke();
            if (ring > 0) {
                // the ring closes, then tightens once, as if it locks on
                const lock = Math.sin(Math.PI * seg(t, 4.55, 4.85));
                ctx.beginPath();
                ctx.arc(wx, wy, 0.17 * u * (1 - 0.12 * lock), -Math.PI / 2, -Math.PI / 2 + ring * Math.PI * 2);
                ctx.stroke();
            }
        }

        // ---- 04 Craft: each panel shows a medium (its service's name is a link on top) ----
        const iconsOut = 1 - seg(t, 6.95, 7.2);
        if (t > 5.5 && iconsOut > 0) {
            PETAL_ANGLES.forEach((deg, k) => {
                const a = back(seg(t, 5.55 + k * 0.07, 5.95 + k * 0.07)) * iconsOut;
                if (a <= 0.01) return;
                const [px0, py0] = petalXY(k);
                const pr = PETAL_R * u * (1 + 0.08 * hoverAmt[k]);
                drawIcon(ctx, PETAL_ICONS[k], X(px0), Y(py0) - pr * 0.16, pr * 0.42 * a, px * 1.6);
            });
        }

        // ---- 05 Recall: cells fly out of the panels and snap into the logo ----
        if (t > 7.05) {
            const allIn = t >= 9.1;
            if (allIn) drawMark(mp);
            else {
                // the logo shows through the cells that have landed
                const landed = new Path2D();
                let any = false;
                for (const c of tiles) {
                    if (t < c.ts + FLIGHT) continue;
                    const [x, y] = markPt(mp, c.x, c.y);
                    hexPath(landed, x, y, c.r * mp.s * (c.loose ? 1.04 : 1.12));
                    any = true;
                }
                if (any) { ctx.save(); ctx.clip(landed); drawMark(mp); ctx.restore(); }
                for (const c of tiles) {
                    const f = seg(t, c.ts, c.ts + FLIGHT);
                    if (f <= 0 || f >= 1) continue;
                    // ghosts along the way
                    for (let k = TRAILS; k >= 1; k--) {
                        const fg = f - 0.06 * k;
                        if (fg <= 0 || fg >= FLY_END) continue;
                        const g = tileAt(c, fg, mp);
                        ctx.beginPath();
                        hexPath(ctx, g.x, g.y, g.r * (1 - 0.1 * k), 0, g.rot);
                        ctx.fillStyle = rgba(c.color, 0.32 / k);
                        ctx.fill();
                    }
                    const s = tileAt(c, f, mp);
                    ctx.beginPath();
                    hexPath(ctx, s.x, s.y, s.r, 0, s.rot);
                    ctx.fillStyle = rgba(c.color, 0.95);
                    ctx.fill();
                }
            }
            // each big hexagon sends out one thin ring as it lands
            for (const c of tiles) {
                if (!c.loose) continue;
                const k = seg(t, c.ts + FLIGHT, c.ts + FLIGHT + 0.4);
                if (k <= 0 || k >= 1) continue;
                const [x, y] = markPt(mp, c.x, c.y);
                ctx.beginPath();
                hexPath(ctx, x, y, c.r * mp.s * (1 + 0.55 * out3(k)));
                ctx.lineWidth = px;
                ctx.strokeStyle = `${line}${(0.5 * (1 - k)).toFixed(3)})`;
                ctx.stroke();
            }
        }

        // ---- 06 Impact: ripples from the face, and a chart of hexagons rising ----
        const imp = io(seg(t, 10.05, 10.6));
        if (imp > 0) {
            const [ex, ey] = markPt(mp, 368, 215);
            const rowsC = [C.lime, C.blue, C.royal, C.plum, C.magenta, C.coral, C.coral];
            for (let k = 0; k < 3; k++) {
                const f = (sec * 0.33 + k / 3) % 1;
                const R = (0.08 + f * 0.3) * u;
                const a = Math.sin(Math.PI * f) * imp * 0.9;
                for (let j = 0; j < 7; j++) {
                    const ang = ((-48 + j * 16) * Math.PI) / 180;
                    ctx.beginPath();
                    hexPath(ctx, ex + Math.cos(ang) * R, ey + Math.sin(ang) * R, 0.017 * u * (1 - f * 0.35));
                    ctx.fillStyle = rgba(rowsC[6 - j], a);
                    ctx.fill();
                }
            }
            const { cr, cdx, cdy, x0, base } = chartGeo();
            const heights = [2, 3, 4, 5, 6, 7];
            heights.forEach((h, j) => {
                for (let row = 0; row < h; row++) {
                    const a = back(seg(t, 10.2 + j * 0.09 + row * 0.035, 10.5 + j * 0.09 + row * 0.035));
                    if (a <= 0.01) continue;
                    ctx.beginPath();
                    hexPath(ctx, X(x0 + j * cdx), Y(base - row * cdy), cr * u * a);
                    ctx.fillStyle = rgba(rowsC[Math.min(row, 6)], 0.95);
                    ctx.fill();
                }
            });
        }
        drawMs = performance.now() - t0;
    };

    // ---------- loop ----------
    const frame = (now) => {
        raf = 0;
        if (!active || dead) return;
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        T += (target - T) * (1 - Math.exp(-dt * 10));
        if (Math.abs(target - T) < 1e-4) T = target;
        for (let k = 0; k < 7; k++) hoverAmt[k] += ((k === hoverOn ? 1 : 0) - hoverAmt[k]) * (1 - Math.exp(-dt * 14));
        // while the page is scrolling (or a panel is hovered) every frame is drawn; at rest only
        // the slow pulses and drift move, and 30 frames a second is plenty for them (it halves
        // the work, and the battery use, while a visitor just reads)
        const moving = T !== target || hoverOn >= 0 || hoverAmt.some((v) => v > 0.002);
        if (moving || now - drawnAt >= 32) {
            draw(now);
            drawnAt = now;
            onFrame?.(T);
        }
        raf = requestAnimationFrame(frame);
    };
    const wake = () => {
        if (raf || !active || dead) return;
        last = performance.now();
        raf = requestAnimationFrame(frame);
    };

    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    resize();

    return {
        setTarget: (t) => { target = Math.max(0, Math.min(12, t)); wake(); },
        setBand: (b) => {
            const same = band && b && Math.abs(band.top - b.top) < 1 && Math.abs(band.bottom - b.bottom) < 1
                && Math.abs((band.craft || 0) - (b.craft || 0)) < 1;
            if (same || (!band && !b)) return;
            band = b; layout();
        },
        setAnchors: (a) => { anchors = a || []; if (!raf) draw(performance.now()); },
        setEdge: (px) => { edge = Math.max(0, px); if (!raf) draw(performance.now()); },
        jump: (t) => { target = T = Math.max(0, Math.min(12, t)); draw(performance.now()); onFrame?.(T); },
        setActive: (on) => { active = on; if (on) wake(); },
        calibrate: () => {},
        // Craft's panels on screen (CSS px), for the service links laid over them: 0..5 the
        // panels, 6 the chosen cell in the middle; `show` is how far they are in (0..1)
        panels: () => {
            const show = seg(T, 5.75, 6.0) * (1 - seg(T, 6.9, 7.05));
            const items = PETAL_ANGLES.map((_, k) => { const [x, y] = petalXY(k); return { x: X(x), y: Y(y), r: PETAL_R * u }; });
            items.push({ x: X(0), y: Y(0), r: CORE_R * u });
            return { show, items };
        },
        setHover: (k) => { hoverOn = k; wake(); },
        resize,
        debug: { time: () => T, drawMs: () => drawMs },
        dispose: () => { dead = true; cancelAnimationFrame(raf); ro.disconnect(); },
    };
}
