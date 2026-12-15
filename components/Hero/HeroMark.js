'use client';
import { useEffect, useRef } from 'react';
import styles from './HeroMark.module.css';
import { gsap, prefersReducedMotion } from '../Motion/gsap';

/*
 * The right half of the hero: one brand hexagon that becomes each service in turn.
 * It grows out of the full stop of "to Impact." once the headline settles (Hero sends
 * bb:headline). Then, whenever a hexagon in the services row opens (HexWords sends
 * bb:service), its outline glides into that service's symbol, in that service's colour,
 * and the water behind it ripples. It fades as the hero scrolls away (Hero's exit).
 * Wide screens only; reduced motion: a shorter glide, without the dip, turn or ripple.
 */

// Outlines on a 100 × 100 grid, as corner points. Every outline is turned into the same
// number of points, starting at the top and going clockwise, so a morph moves each point
// to its partner and corners glide into corners instead of tangling.
const OUTLINES = {
    hex: [[50, 4], [90, 27], [90, 73], [50, 96], [10, 73], [10, 27]],
    // the services, in the order of the hexagon row (components/Hero/HexWords.js)
    services: [
        // Creative Campaigns: a spark
        [[50, 5], [57.3, 32.4], [81.8, 18.2], [67.6, 42.7], [95, 50], [67.6, 57.3], [81.8, 81.8], [57.3, 67.6], [50, 95], [42.7, 67.6], [18.2, 81.8], [32.4, 57.3], [5, 50], [32.4, 42.7], [18.2, 18.2], [42.7, 32.4]],
        // Brand Strategy: a flag planted
        [[22, 94], [22, 8], [31, 8], [31, 12], [44, 7], [58, 15], [72, 17], [84, 12], [84, 52], [72, 57], [58, 55], [44, 47], [31, 52], [31, 94]],
        // Content & Copywriting: a speech bubble, its corners cut like a hexagon's
        [[18, 16], [82, 16], [92, 26], [92, 62], [82, 72], [46, 72], [24, 90], [29, 72], [18, 72], [8, 62], [8, 26]],
        // Brand Communication: a megaphone
        [[8, 40], [14, 34], [30, 34], [84, 10], [84, 90], [30, 66], [28, 66], [34, 90], [22, 90], [16, 66], [14, 66], [8, 60]],
        // Digital Marketing: a rising arrow
        [[6, 76], [34, 48], [50, 64], [70, 44], [60, 34], [92, 26], [84, 58], [76, 50], [50, 76], [34, 60], [14, 84]],
        // Graphic Designing: a pencil
        [[16.1, 83.9], [22.4, 56.4], [67.7, 11.1], [77.6, 11.1], [88.9, 22.4], [88.9, 32.3], [43.6, 77.6]],
        // Content Production: a play button
        [[26, 16], [34, 11], [86, 43], [90, 50], [86, 57], [34, 89], [26, 84]],
        // ATL / BTL Promotions: a billboard
        [[6, 16], [94, 16], [94, 64], [57, 64], [57, 94], [43, 94], [43, 64], [6, 64]],
    ],
};
const POINTS = 72;

/* corner points → POINTS points: every corner kept, the rest spread along the edges by length */
function resample(corners) {
    let pts = corners.slice();
    // clockwise on screen (y points down)
    const area = pts.reduce((a, [x, y], i) => { const [x2, y2] = pts[(i + 1) % pts.length]; return a + x * y2 - x2 * y; }, 0);
    if (area < 0) pts.reverse();
    // start at the corner nearest straight up from the middle, so every outline starts alike
    const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length;
    const cy = pts.reduce((a, p) => a + p[1], 0) / pts.length;
    const up = (p) => Math.abs(Math.atan2(p[0] - cx, cy - p[1]));
    const s = pts.reduce((best, p, i) => (up(p) < up(pts[best]) ? i : best), 0);
    pts = [...pts.slice(s), ...pts.slice(0, s)];

    const edges = pts.map((p, i) => [p, pts[(i + 1) % pts.length]]);
    const lens = edges.map(([a, b]) => Math.hypot(b[0] - a[0], b[1] - a[1]));
    const total = lens.reduce((a, b) => a + b, 0);
    // one point per corner, the rest shared out by edge length (largest remainders first)
    const spare = POINTS - pts.length;
    const share = lens.map((l) => (l / total) * spare);
    const extra = share.map(Math.floor);
    const left = spare - extra.reduce((a, b) => a + b, 0);
    share.map((v, i) => [v - Math.floor(v), i]).sort((a, b) => b[0] - a[0]).slice(0, left).forEach(([, i]) => { extra[i]++; });
    const out = [];
    edges.forEach(([a, b], i) => {
        for (let k = 0; k <= extra[i]; k++) {
            const t = k / (extra[i] + 1);
            out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
        }
    });
    return out;
}

const HEX = resample(OUTLINES.hex);
const SYMBOLS = OUTLINES.services.map(resample);
const toPath = (pts) => `M${pts.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join(' L')} Z`;

export default function HeroMark({ className = '' }) {
    const root = useRef(null);

    useEffect(() => {
        const box = root.current;
        const svg = box?.querySelector('svg');
        const path = box?.querySelector('path');
        if (!path) return undefined;
        const still = prefersReducedMotion();
        const cur = HEX.map((p) => p.slice());
        let tl = null;

        const onService = (e) => {
            const { index = -1, color } = e.detail || {};
            const target = SYMBOLS[index] || HEX;
            if (color) path.style.fill = color;
            tl?.kill();
            const from = cur.map((p) => p.slice());
            const morph = { t: 0 };
            const draw = () => {
                for (let i = 0; i < POINTS; i++) {
                    cur[i][0] = from[i][0] + (target[i][0] - from[i][0]) * morph.t;
                    cur[i][1] = from[i][1] + (target[i][1] - from[i][1]) * morph.t;
                }
                path.setAttribute('d', toPath(cur));
            };
            if (!box.offsetWidth) { // hidden on this screen: just keep up
                morph.t = 1;
                draw();
                return;
            }
            if (still) {
                tl = gsap.to(morph, { t: 1, duration: 0.6, ease: 'power1.inOut', onUpdate: draw });
                return;
            }
            // the water under it ripples as it changes (HeroGlass listens for bb:splash)
            const r = svg.getBoundingClientRect();
            window.dispatchEvent(new CustomEvent('bb:splash', { detail: { x: r.left + r.width / 2, y: r.top + r.height / 2, power: 0.55, size: r.height * 0.7 } }));
            // the points glide corner to corner; the whole shape dips and turns on the way,
            // then settles with a small overshoot
            tl = gsap.timeline()
                .to(morph, { t: 1, duration: 1, ease: 'power3.inOut', onUpdate: draw }, 0)
                .to(svg, { scale: 0.9, rotate: index % 2 ? 6 : -6, duration: 0.45, ease: 'power2.inOut' }, 0)
                .to(svg, { scale: 1, rotate: 0, duration: 0.8, ease: 'back.out(2.2)' }, 0.45);
        };
        window.addEventListener('bb:service', onService);

        // in: out of the full stop, as a small dot that grows into the hexagon
        const grow = () => {
            const stop = document.querySelector('[data-hero-stop]');
            // hidden on this screen: show it plainly, in case the window is made wider later
            if (!stop || !box.offsetWidth) {
                gsap.set(svg, { autoAlpha: 1 });
                return;
            }
            const s = stop.getBoundingClientRect();
            const r = svg.getBoundingClientRect();
            gsap.fromTo(svg,
                { x: s.left + s.width * 0.46 - (r.left + r.width / 2), y: s.top + s.height * 0.72 - (r.top + r.height / 2), scale: 0.08, rotate: -120, autoAlpha: 0 },
                { x: 0, y: 0, scale: 1, rotate: 0, autoAlpha: 1, duration: 1.3, ease: 'expo.out' });
        };
        if (still) gsap.set(svg, { autoAlpha: 1 });
        else {
            gsap.set(svg, { autoAlpha: 0 });
            window.addEventListener('bb:headline', grow, { once: true });
        }
        return () => {
            window.removeEventListener('bb:service', onService);
            window.removeEventListener('bb:headline', grow);
            tl?.kill();
        };
    }, []);

    return (
        <div ref={root} className={`${styles.mark} ${className}`} aria-hidden="true">
            <div className={styles.float}>
                <svg viewBox="0 0 100 100" className={styles.svg}>
                    <path d={toPath(HEX)} className={styles.shape} />
                </svg>
            </div>
        </div>
    );
}
