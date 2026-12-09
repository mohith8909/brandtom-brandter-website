/*
 * Traces the logo mark (public/assets/story/mark.png, 360 x 378) into flat colour shapes, so the
 * scroll story can draw the logo sharp at any size (the largest logo artwork is only 378 px tall).
 *
 * The image is enlarged 4x, every pixel is given the nearest of the logo's own colours (found
 * from the image), small specks are cleaned up, and the outline of each colour is traced and
 * simplified. Output: components/GlassStory/markShapes.js, in the image's own pixels.
 *
 * Run after changing the mark:  node scripts/vectorize-mark.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(root, 'public/assets/story/mark.png');
const OUT = path.join(root, 'components/GlassStory/markShapes.js');
const F = 4;            // enlargement
const TOL = 1.4;        // simplification tolerance, enlarged pixels
const MIN_AREA = 400;   // smallest loop kept, enlarged pixels²

const meta = await sharp(SRC).metadata();
const W0 = meta.width, H0 = meta.height;

// 1. the logo's colours: the most common solid colours of the original image
const orig = await sharp(SRC).ensureAlpha().raw().toBuffer();
const bins = new Map();
for (let i = 0; i < W0 * H0; i++) {
    if (orig[i * 4 + 3] < 250) continue;
    const r = orig[i * 4], g = orig[i * 4 + 1], b = orig[i * 4 + 2];
    const k = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    const e = bins.get(k) || { n: 0, r: 0, g: 0, b: 0 };
    e.n++; e.r += r; e.g += g; e.b += b;
    bins.set(k, e);
}
let solid = 0;
for (const e of bins.values()) solid += e.n;
const centers = [];
for (const e of [...bins.values()].sort((a, b) => b.n - a.n)) {
    if (e.n < solid * 0.004) break;
    const c = [e.r / e.n, e.g / e.n, e.b / e.n];
    // merge bins of what is really one colour
    if (centers.some((d) => Math.hypot(d.c[0] - c[0], d.c[1] - c[1], d.c[2] - c[2]) < 22)) continue;
    centers.push({ c, n: e.n });
}

// The eight loose hexagons are drawn as exact geometry by the story (LOGO_HEXES: centre x,
// centre y, height, in image pixels), so only the head is traced: they are left out here.
const LOOSE = [[151.5, 39, 36], [218, 83, 114], [88, 69, 44], [124, 98, 66], [88, 162.5, 47], [170, 158, 66], [183, 222, 118], [134, 297, 50]];
const inLoose = (x, y) => LOOSE.some(([cx, cy, h]) => {
    const r = h / 2 + 3, dx = Math.abs(x - cx), dy = Math.abs(y - cy);
    return dx <= r * 0.866 && dy <= r - dx * 0.57735;
});

// 2. enlarge and label every pixel (0 = background)
const W = W0 * F, H = H0 * F;
const big = await sharp(SRC).ensureAlpha().resize(W, H, { kernel: 'lanczos3' }).raw().toBuffer();
let lab = new Uint8Array(W * H);
for (let i = 0; i < W * H; i++) {
    const a = big[i * 4 + 3];
    if (a < 128 || inLoose((i % W) / F, Math.floor(i / W) / F)) continue;
    // un-premultiply against nothing: colours at the edge are mixed with transparency only
    const r = big[i * 4], g = big[i * 4 + 1], b = big[i * 4 + 2];
    let best = 0, bd = Infinity;
    centers.forEach((d, k) => {
        const dist = (d.c[0] - r) ** 2 + (d.c[1] - g) ** 2 + (d.c[2] - b) ** 2;
        if (dist < bd) { bd = dist; best = k + 1; }
    });
    lab[i] = best;
}

// 3. clean-up: each pixel takes the most common label around it (twice)
const majority = (src) => {
    const out = new Uint8Array(src.length);
    const count = new Uint16Array(centers.length + 1);
    for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
            count.fill(0);
            for (let dy = -2; dy <= 2; dy++) {
                const yy = y + dy;
                if (yy < 0 || yy >= H) continue;
                for (let dx = -2; dx <= 2; dx++) {
                    const xx = x + dx;
                    if (xx < 0 || xx >= W) continue;
                    count[src[yy * W + xx]]++;
                }
            }
            let best = src[y * W + x], bn = count[best];
            for (let k = 0; k < count.length; k++) if (count[k] > bn) { bn = count[k]; best = k; }
            out[y * W + x] = best;
        }
    }
    return out;
};
lab = majority(majority(lab));

// The head's outline is traced once, as one shape (all its colours together), so the front of
// the face is one smooth curve rather than the edges of three colours that never quite line up.
// The colours are then spread a little past it (the outline clips them when drawn), so only
// the outline decides where the head ends.
const headMask = new Uint8Array(W * H);
for (let i = 0; i < W * H; i++) headMask[i] = lab[i] > 0 ? 1 : 0;
// Thin strips (the soft edge between two colours, read as a third colour) are taken out of
// every colour (an "opening": shrink by 3 enlarged pixels, then grow back), and the gap is
// filled from the neighbours below. Corners are rebuilt from straight lines later anyway.
const step = (m, grow) => {
    const o = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
            const i = y * W + x;
            const nb = [x > 0 ? m[i - 1] : 0, x < W - 1 ? m[i + 1] : 0, y > 0 ? m[i - W] : 0, y < H - 1 ? m[i + W] : 0];
            o[i] = grow ? (m[i] || nb.some(Boolean) ? 1 : 0) : (m[i] && nb.every(Boolean) ? 1 : 0);
        }
    }
    return o;
};
for (let L = 1; L <= centers.length; L++) {
    let m = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) m[i] = lab[i] === L ? 1 : 0;
    for (let k = 0; k < 3; k++) m = step(m, false);
    for (let k = 0; k < 3; k++) m = step(m, true);
    for (let i = 0; i < W * H; i++) if (lab[i] === L && !m[i]) lab[i] = 0;
}
for (let pass = 0; pass < 14; pass++) {
    const grown = lab.slice();
    for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
            const i = y * W + x;
            if (lab[i]) continue;
            const n = (x > 0 && lab[i - 1]) || (x < W - 1 && lab[i + 1]) || (y > 0 && lab[i - W]) || (y < H - 1 && lab[i + W]);
            if (n) grown[i] = n;
        }
    }
    lab = grown;
}

// 4. trace: the pixel-edge outline of each colour, region on the left, chained into loops
const at = (g, x, y) => (x < 0 || y < 0 || x >= W || y >= H ? 0 : g[y * W + x]);
const traceLabel = (L, g = lab) => {
    // directed edges between pixel corners; key = corner index
    const next = new Map();
    const add = (x0, y0, x1, y1) => {
        const k = y0 * (W + 1) + x0;
        const list = next.get(k);
        const v = y1 * (W + 1) + x1;
        if (list) list.push(v); else next.set(k, [v]);
    };
    for (let y = 0; y <= H; y++) {
        for (let x = 0; x <= W; x++) {
            // horizontal edge between (x,y-1) above and (x,y) below, from corner (x,y) to (x+1,y)
            if (x < W) {
                const up = at(g, x, y - 1) === L, dn = at(g, x, y) === L;
                if (dn && !up) add(x + 1, y, x, y);      // region below: walk right-to-left on top edge
                if (up && !dn) add(x, y, x + 1, y);      // region above: walk left-to-right
            }
            if (y < H) {
                const lf = at(g, x - 1, y) === L, rt = at(g, x, y) === L;
                if (rt && !lf) add(x, y, x, y + 1);      // region right: walk down the left edge
                if (lf && !rt) add(x, y + 1, x, y);      // region left: walk up
            }
        }
    }
    const loops = [];
    for (const [startK] of next) {
        while (next.get(startK)?.length) {
            const pts = [];
            let k = startK;
            let prevDir = null;
            do {
                const list = next.get(k);
                if (!list || !list.length) break;
                // at a corner where two loops touch, keep turning the same way
                let pickI = 0;
                if (list.length > 1 && prevDir) {
                    const x = k % (W + 1), y = Math.floor(k / (W + 1));
                    let bestTurn = -Infinity;
                    list.forEach((v, i) => {
                        const dx = (v % (W + 1)) - x, dy = Math.floor(v / (W + 1)) - y;
                        const turn = prevDir[0] * dy - prevDir[1] * dx; // cross: prefer one side
                        if (turn > bestTurn) { bestTurn = turn; pickI = i; }
                    });
                }
                const v = list.splice(pickI, 1)[0];
                const x = k % (W + 1), y = Math.floor(k / (W + 1));
                pts.push([x, y]);
                prevDir = [(v % (W + 1)) - x, Math.floor(v / (W + 1)) - y];
                k = v;
            } while (k !== startK);
            if (pts.length > 3) loops.push(pts);
        }
    }
    return loops;
};

const area = (p) => { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
// Douglas-Peucker on a closed loop (split at the point farthest from the first)
const dp = (pts, tol) => {
    const keep = new Uint8Array(pts.length);
    let far = 0, fd = -1;
    for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[0][0], pts[i][1] - pts[0][1]); if (d > fd) { fd = d; far = i; } }
    keep[0] = keep[far] = 1;
    const ext = [...pts, pts[0]];
    const rec2 = (a, b) => {
        const [x0, y0] = ext[a], [x1, y1] = ext[b];
        const L = Math.hypot(x1 - x0, y1 - y0) || 1;
        let md = -1, mi = -1;
        for (let i = a + 1; i < b; i++) {
            const d = Math.abs((x1 - x0) * (y0 - ext[i][1]) - (x0 - ext[i][0]) * (y1 - y0)) / L;
            if (d > md) { md = d; mi = i; }
        }
        if (md > tol) { if (mi < pts.length) keep[mi] = 1; rec2(a, mi); rec2(mi, b); }
    };
    rec2(0, far);
    rec2(far, pts.length);
    return pts.filter((_, i) => keep[i]);
};
// the pixel staircase first becomes the midpoints of its steps, so diagonals come out straight
const midpoints = (p) => p.map((a, i) => { const b = p[(i + 1) % p.length]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; });
// then a light rolling average takes out the specks left on straight edges (corners stay put
// well enough at this size: they are averaged over a pixel or two of the original)
const smooth = (p, n = 3) => p.map((_, i) => {
    let x = 0, y = 0;
    for (let k = -n; k <= n; k++) { const q = p[(i + k + p.length) % p.length]; x += q[0]; y += q[1]; }
    return [x / (2 * n + 1), y / (2 * n + 1)];
});

// The head is built from hexagon planes, so its straight edges run at only a few angles
// (vertical, and 30° either way; flat for the neck). A stretch of outline that really is
// straight (every traced point within MAX_DEV of one line at an exact hexagon angle) becomes
// that line, and two such lines meet at a clean corner. Everything else (the crown, the face,
// the neck's wave) is a curve, drawn from the full detailed outline and smoothed properly, so
// it has no kinks. That is what makes the traced head as crisp as the hexagons beside it.
const FAMILIES = [90, 30, -30, 0].map((d) => (d * Math.PI) / 180);
const SNAP = (8 * Math.PI) / 180;      // how close to a hexagon angle an edge must run
const MIN_RUN = 40;                    // shortest straight line, enlarged pixels (10 in the logo)
const MAX_DEV = 1.8;                   // how far the outline may stray from it, enlarged pixels
const famOf = (dx, dy) => {
    const a = Math.atan2(dy, dx);
    for (let k = 0; k < FAMILIES.length; k++) {
        let d = Math.abs(a - FAMILIES[k]) % Math.PI;
        d = Math.min(d, Math.PI - d);
        if (d < SNAP) return k;
    }
    return -1;
};
// Douglas-Peucker on an open run of points, returning the kept indices
const dpOpen = (pts, a, b, tol, keep) => {
    const [x0, y0] = pts[a], [x1, y1] = pts[b];
    const L = Math.hypot(x1 - x0, y1 - y0) || 1;
    let md = -1, mi = -1;
    for (let i = a + 1; i < b; i++) {
        const d = Math.abs((x1 - x0) * (y0 - pts[i][1]) - (x0 - pts[i][0]) * (y1 - y0)) / L;
        if (d > md) { md = d; mi = i; }
    }
    if (md > tol) { keep.add(mi); dpOpen(pts, a, mi, tol, keep); dpOpen(pts, mi, b, tol, keep); }
};
const simplifyOpen = (pts, tol) => {
    if (pts.length < 3) return pts;
    const keep = new Set([0, pts.length - 1]);
    dpOpen(pts, 0, pts.length - 1, tol, keep);
    return [...keep].sort((x, y) => x - y).map((i) => pts[i]);
};
// Gaussian smoothing of an open run, its two ends held in place
const gaussOpen = (pts, sigma) => {
    const n = pts.length, R = Math.ceil(sigma * 2.5);
    if (n < 5) return pts;
    return pts.map((p, i) => {
        if (i === 0 || i === n - 1) return p;
        const r = Math.min(R, i, n - 1 - i);     // narrower near the ends, so they stay put
        let sx = 0, sy = 0, sw = 0;
        for (let k = -r; k <= r; k++) { const w = Math.exp(-(k * k) / (2 * sigma * sigma)); sx += pts[i + k][0] * w; sy += pts[i + k][1] * w; sw += w; }
        return [sx / sw, sy / sw];
    });
};
const intersect = (A, B) => {
    const [ax, ay] = A.c, [bx, by] = B.c, [adx, ady] = A.d, [bdx, bdy] = B.d;
    const den = adx * bdy - ady * bdx;
    if (Math.abs(den) < 1e-6) return null;
    const t = ((bx - ax) * bdy - (by - ay) * bdx) / den;
    return [ax + adx * t, ay + ady * t];
};
const project = (L, p) => {
    const t = (p[0] - L.c[0]) * L.d[0] + (p[1] - L.c[1]) * L.d[1];
    return [L.c[0] + L.d[0] * t, L.c[1] + L.d[1] * t];
};
const analyzeLoop = (raw) => {
    const n = raw.length;
    if (n < 12) return { simple: raw };
    // corners of the outline (indices into raw), found on a closed loop: split at the far point
    let far = 0, fd = -1;
    for (let i = 1; i < n; i++) { const d = Math.hypot(raw[i][0] - raw[0][0], raw[i][1] - raw[0][1]); if (d > fd) { fd = d; far = i; } }
    const ext = [...raw, raw[0]];
    const keep = new Set([0, far, n]);
    dpOpen(ext, 0, far, 1.1, keep);
    dpOpen(ext, far, n, 1.1, keep);
    const idx = [...keep].sort((x, y) => x - y).filter((i) => i < n);
    const m = idx.length;
    // edges between neighbouring corners, with their direction family
    const edges = idx.map((i0, k) => {
        const i1 = idx[(k + 1) % m];
        const a = raw[i0], b = raw[i1];
        return { i0, i1, f: famOf(b[0] - a[0], b[1] - a[1]), len: Math.hypot(b[0] - a[0], b[1] - a[1]) };
    });
    // the run of dense points from one index to another, going round the loop
    const span = (i0, i1) => { const out = []; for (let i = i0; ; i = (i + 1) % n) { out.push(raw[i]); if (i === i1) break; } return out; };
    // group neighbouring edges of one family; start where the family changes
    let s0 = edges.findIndex((e, k) => e.f !== edges[(k - 1 + m) % m].f);
    if (s0 < 0) s0 = 0;
    let runs = [];
    for (let k = 0; k < m; k++) {
        const e = edges[(s0 + k) % m];
        const last = runs[runs.length - 1];
        if (last && last.f === e.f && e.f >= 0) { last.i1 = e.i1; last.len += e.len; }
        else runs.push({ f: e.f, i0: e.i0, i1: e.i1, len: e.len });
    }
    // which runs really are straight lines
    for (const r of runs) {
        r.straight = false;
        if (r.f < 0 || r.len < MIN_RUN) continue;
        const pts = span(r.i0, r.i1);
        let cx = 0, cy = 0;
        for (const p of pts) { cx += p[0]; cy += p[1]; }
        const a = FAMILIES[r.f];
        const line = { c: [cx / pts.length, cy / pts.length], d: [Math.cos(a), Math.sin(a)] };
        let dev = 0;
        for (const p of pts.slice(2, -2)) dev = Math.max(dev, Math.abs((p[0] - line.c[0]) * line.d[1] - (p[1] - line.c[1]) * line.d[0]));
        if (dev <= MAX_DEV) { r.straight = true; r.line = line; }
    }
    // neighbouring curved runs are one curve
    const merged = [];
    for (const r of runs) {
        const last = merged[merged.length - 1];
        if (last && !last.straight && !r.straight) { last.i1 = r.i1; }
        else merged.push({ ...r });
    }
    if (merged.length > 1 && !merged[0].straight && !merged[merged.length - 1].straight) {
        const last = merged.pop();
        merged[0].i0 = last.i0;
    }
    runs = merged;
    if (!runs.some((r) => r.straight)) return { simple: simplifyOpen(gaussOpen(raw, 5), 0.5) };
    return { raw, runs, n, span };
};

// Lines of different shapes that are really one shared edge (same angle, within a pixel or so of
// each other) become exactly the same line, so neighbouring colours meet without a seam.
const shareLines = (all) => {
    const lines = [];
    for (const a of all) if (a.runs) for (const r of a.runs) if (r.straight) lines.push(r.line);
    const off = (L) => -L.c[0] * L.d[1] + L.c[1] * L.d[0];   // distance along the line's normal
    for (let f = 0; f < FAMILIES.length; f++) {
        const fam = lines.filter((L) => Math.abs(Math.atan2(L.d[1], L.d[0]) - FAMILIES[f]) < 1e-6).sort((a, b) => off(a) - off(b));
        let group = [];
        const settle = () => {
            if (group.length < 2) { group = []; return; }
            const o = group.reduce((s2, L) => s2 + off(L), 0) / group.length;
            for (const L of group) {
                const d = o - off(L);                       // move along the normal (-dy, dx)
                L.c = [L.c[0] - L.d[1] * d, L.c[1] + L.d[0] * d];
            }
            group = [];
        };
        for (const L of fam) {
            if (group.length && off(L) - off(group[group.length - 1]) > 2.2) settle();
            group.push(L);
        }
        settle();
    }
};

const buildLoop = (an) => {
    if (an.simple) return an.simple;
    const { raw, runs, span } = an;
    // rebuild: a corner where two lines meet, a smooth curve wherever there is no line
    const out = [];
    const R = runs.length;
    for (let k = 0; k < R; k++) {
        const r = runs[k], prev = runs[(k - 1 + R) % R], next = runs[(k + 1) % R];
        if (r.straight) {
            if (prev.straight) {
                const p = intersect(prev.line, r.line);
                const at = raw[r.i0];
                out.push(p && Math.hypot(p[0] - at[0], p[1] - at[1]) < 24 ? p : project(r.line, at));
            }
        } else {
            let pts = span(r.i0, r.i1);
            // a short bit between two lines is just the corner, softened by the artwork's edge
            if (prev.straight && next.straight && pts.length < 20) {
                const p = intersect(prev.line, next.line);
                const mid = pts[pts.length >> 1];
                if (p && Math.hypot(p[0] - mid[0], p[1] - mid[1]) < 14) { out.push(p); continue; }
            }
            if (prev.straight) pts[0] = project(prev.line, pts[0]);
            if (next.straight) pts[pts.length - 1] = project(next.line, pts[pts.length - 1]);
            pts = simplifyOpen(gaussOpen(pts, 5), 0.45);
            out.push(...pts);
        }
    }
    return out;
};

const hex = (c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
const flat = (p) => p.flatMap(([x, y]) => [Math.round((x / F) * 10) / 10, Math.round((y / F) * 10) / 10]);
// (slivers, thin strips of soft edge between two colours, are left out: average width under
// about 1.5 logo pixels)
const wide = (p) => (2 * Math.abs(area(p))) / p.length >= 6;
const analyzed = centers.map((d, k) => traceLabel(k + 1)
    .filter((p) => Math.abs(area(p)) >= MIN_AREA && wide(p))
    .map((p) => analyzeLoop(smooth(midpoints(p), 2))));
const headLoop = traceLabel(1, headMask).sort((a, b) => Math.abs(area(b)) - Math.abs(area(a)))[0];
const headAn = analyzeLoop(smooth(midpoints(headLoop), 2));
shareLines([...analyzed.flat(), headAn]);
const shapes = [];
centers.forEach((d, k) => {
    const loops = analyzed[k].map(buildLoop).filter((p) => p.length >= 3).map(flat);
    if (loops.length) shapes.push({ color: hex(d.c), area: loops.reduce((s, l) => s + l.length, 0), loops });
});

const outline = flat(buildLoop(headAn));

const js = `// Made by scripts/vectorize-mark.mjs from public/assets/story/mark.png: do not edit by hand.
// The logo mark as flat colour shapes, in the image's pixels (${W0} x ${H0}). Each entry: a colour and
// its outlines as flat [x, y, x, y, ...] lists; fill them together with the even-odd rule, clipped
// to MARK_HEAD (the head's outline, one flat list): the colours reach a little past it.
export const MARK_W = ${W0};
export const MARK_H = ${H0};
export const MARK_HEAD = ${JSON.stringify(outline)};
export const MARK_SHAPES = ${JSON.stringify(shapes.map(({ color, loops }) => [color, loops]))};
`;
fs.writeFileSync(OUT, js);
console.log(`${centers.length} colours, ${shapes.reduce((s, x) => s + x.loops.length, 0)} outlines, ${shapes.reduce((s, x) => s + x.area, 0)} points, ${(js.length / 1024).toFixed(1)} KB`);
console.log(shapes.map((s) => `${s.color} ${s.loops.length}`).join('  '));
