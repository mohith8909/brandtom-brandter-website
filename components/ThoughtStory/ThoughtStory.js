'use client';
import { useId, useRef } from 'react';
import Link from 'next/link';
import styles from './ThoughtStory.module.css';
import { gsap, useGSAP, prefersReducedMotion } from '../Motion/gsap';

/*
 * "One Thought": a pinned, scroll-scrubbed story told with the logo itself.
 *
 *  01 The Thought   one small hexagon glows in the dark
 *  02 Ideation      it bursts into a cloud of hexagons in every brand colour
 *  03 Strategy      the cloud snaps into a tidy honeycomb
 *  04 Craft         the cells turn into the work: films, design, social...
 *  05 The Brand     the cells fly into the logo; the head fills with colour from the neck up
 *  06 Impact        the mark settles beside the wordmark and sends out rings
 *
 * Everything is SVG. Logo hexagon positions were measured from the logo artwork, so the
 * assembled hexagons sit exactly on the real logo image, which then takes over.
 */

const PALETTE = ['#FF3325', '#00A3EA', '#8FD73A', '#AE2A73', '#792784', '#3169C9'];

// The logo's hexagons in logo-image pixels: centre x, centre y, height, colour
const LOGO_HEXES = [
    [151.5, 39, 36, '#D62B40'], // the first thought
    [218, 83, 114, '#FE3326'],
    [88, 69, 44, '#F23A2F'],
    [124, 98, 66, '#B02A73'],
    [88, 162.5, 47, '#00A0E8'],
    [170, 158, 66, '#AE2A73'],
    [183, 222, 118, '#00A3EA'],
    [134, 297, 50, '#8FD73A'],
];

// Points inside the head silhouette (logo pixels) where the remaining cells dissolve
const HEAD_POINTS = [[298, 78], [266, 322], [294, 174], [318, 158], [286, 290], [302, 242], [318, 182], [262, 274],
    [250, 306], [270, 166], [310, 122], [278, 222], [214, 306], [234, 322], [286, 126], [274, 254], [306, 206],
    [270, 194], [198, 326], [310, 266], [286, 150], [242, 346], [230, 290], [246, 154], [298, 102]];

const CRAFT = ['Ad Films', 'Design', 'Social', 'Packaging', 'Influencers', 'Events'];

// Honeycomb of radius 3 (37 cells), nearest the centre first
const CELLS = (() => {
    const out = [];
    for (let q = -3; q <= 3; q++) for (let r = -3; r <= 3; r++) {
        const s = -q - r;
        if (Math.abs(s) <= 3) out.push({ q, r, d: Math.max(Math.abs(q), Math.abs(r), Math.abs(s)) });
    }
    return out.sort((a, b) => a.d - b.d || Math.atan2(a.r, a.q) - Math.atan2(b.r, b.q));
})();

// Craft labels sit on six cells of the second ring
const LABEL_AT = [7, 9, 11, 13, 15, 17];

const HEX = '0,-50 43.3,-25 43.3,25 0,50 -43.3,25 -43.3,-25';
const MARK_REF = [203, 190];   // centre of the mark's artwork in logo pixels
const LOCKUP_REF = [624, 190]; // centre of the full logo lockup

let seed = 11;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const SCATTER = CELLS.map(() => ({ u: rnd(), v: rnd(), r: (rnd() - 0.5) * 120, s: 0.35 + rnd() * 0.75 }));

const STEPS = [
    { n: '01', name: 'The Spark', line: 'Every idea starts with a SPARK.', sub: 'Bring us yours, however small it looks.' },
    { n: '02', name: 'Ideas', line: 'We test it a hundred ways.', sub: 'Research, workshops and every what-if worth asking.' },
    { n: '03', name: 'Strategy', line: 'Then find the one that wins.', sub: 'One clear position. One audience. One big idea.' },
    { n: '04', name: 'Craft', line: 'And make it impossible to ignore.', sub: 'Films, design, content and campaigns that stop the scroll.' },
    { n: '05', name: 'Recall', line: 'Until it lives in people’s minds.', sub: 'Seen once. Remembered everywhere.' },
    { n: '06', name: 'Impact', line: 'From Thoughts to Impact.', sub: 'Recall, reach and real growth. Your SPARK could be next.' },
];

const LAYOUTS = {
    wide: { W: 1600, H: 900, cx: 1040, cy: 450, gap: 56, mark: 2.1, lockup: { k: 0.72, cx: 1100, cy: 450 }, area: [0.42, 0.04, 0.98, 0.96] },
    tall: { W: 900, H: 1600, cx: 450, cy: 600, gap: 58, mark: 2.0, lockup: { k: 0.72, cx: 450, cy: 560 }, area: [0.04, 0.06, 0.96, 0.66] },
};

const place = (k, cx, cy, ref) => ({ x: cx - ref[0] * k, y: cy - ref[1] * k, k });

export default function ThoughtStory() {
    const root = useRef(null);
    const uid = useId().replace(/[^a-zA-Z0-9]/g, '');

    useGSAP(() => {
        const q = gsap.utils.selector(root);
        const svg = q(`.${styles.stage}`)[0];
        const hexes = q('[data-hex]');
        const polys = hexes.map((g) => g.querySelector('polygon'));
        const labels = q('[data-label]');
        const rings = q('[data-ring]');
        const caps = q(`.${styles.step}`);
        const markG = q('[data-mark]')[0];
        const markImg = q('[data-markimg]')[0];
        const headImg = q('[data-headimg]')[0];
        const headClip = q('[data-headclip]')[0];
        const wordClip = q('[data-wordclip]')[0];
        const seedGlow = q('[data-seed]')[0];
        const bar = q(`.${styles.barFill}`)[0];
        const cta = q(`.${styles.cta}`)[0];

        if (prefersReducedMotion()) {
            root.current.classList.add(styles.static);
            svg.setAttribute('viewBox', '0 0 1600 900');
            const m = place(1, 800, 450, LOCKUP_REF);
            markG.setAttribute('transform', `translate(${m.x} ${m.y}) scale(1)`);
            gsap.set([markImg], { opacity: 1 });
            wordClip.setAttribute('width', 820);
            return;
        }

        const mm = gsap.matchMedia();
        mm.add({ wide: '(min-aspect-ratio: 1/1)', tall: '(max-aspect-ratio: 1/1)' }, (ctx) => {
            const L = ctx.conditions.wide ? LAYOUTS.wide : LAYOUTS.tall;
            svg.setAttribute('viewBox', `0 0 ${L.W} ${L.H}`);

            const M5 = place(L.mark, L.cx, L.cy, MARK_REF);
            const M6 = place(L.lockup.k, L.lockup.cx, L.lockup.cy, LOCKUP_REF);
            const toStage = (M, x, y) => [M.x + x * M.k, M.y + y * M.k];

            // per-hexagon state, written to the SVG on every update
            const st = CELLS.map(() => ({ x: L.cx, y: L.cy, s: 0, r: 0 }));
            const ringSt = rings.map(() => ({ s: 0 }));
            const mark = { ...M5 };
            const headC = toStage(M6, 262, 205);
            const render = () => {
                st.forEach((o, i) => hexes[i].setAttribute('transform', `translate(${o.x} ${o.y}) rotate(${o.r}) scale(${o.s})`));
                ringSt.forEach((o, i) => rings[i].setAttribute('transform', `translate(${headC[0]} ${headC[1]}) scale(${o.s})`));
                markG.setAttribute('transform', `translate(${mark.x} ${mark.y}) scale(${mark.k})`);
            };

            // reset everything this layout touches
            st[0].s = 0.16;
            polys.forEach((p, i) => p.setAttribute('fill', i === 0 ? LOGO_HEXES[0][3] : PALETTE[i % PALETTE.length]));
            gsap.set(hexes, { opacity: 1 });
            gsap.set([markImg, headImg], { opacity: 0 });
            gsap.set(headImg, { opacity: 1 });
            gsap.set(labels, { opacity: 0 });
            gsap.set(rings, { opacity: 0 });
            gsap.set(caps, { autoAlpha: 0, y: 30 });
            gsap.set(caps[0], { autoAlpha: 1, y: 0 });
            gsap.set(cta, { autoAlpha: 0, y: 20 });
            gsap.set(seedGlow, { opacity: 1, attr: { cx: L.cx, cy: L.cy } });
            headClip.setAttribute('y', 365); headClip.setAttribute('height', 0);
            wordClip.setAttribute('width', 0);
            render();

            const tl = gsap.timeline({
                defaults: { ease: 'power2.inOut' },
                onUpdate: render,
                scrollTrigger: {
                    trigger: root.current,
                    start: 'top top',
                    end: ctx.conditions.wide ? '+=650%' : '+=550%',
                    scrub: 0.8,
                    pin: true,
                    onUpdate: (self) => gsap.set(bar, { scaleX: self.progress }),
                    // while pinned, the floating buttons step aside (see their CSS)
                    onToggle: (self) => document.documentElement.classList.toggle('story-pinned', self.isActive),
                },
            });

            const caption = (i, at) => {
                tl.to(caps[i - 1], { autoAlpha: 0, y: -30, duration: 0.4, ease: 'power1.in' }, at);
                tl.to(caps[i], { autoAlpha: 1, y: 0, duration: 0.5, ease: 'power2.out' }, at + 0.35);
            };

            // 01 the thought breathes and grows a little
            tl.to(st[0], { s: 0.42, r: 30, duration: 1, ease: 'power1.inOut' }, 0);
            tl.to(seedGlow, { attr: { r: 260 }, duration: 1 }, 0);

            // 02 ideation: burst into a cloud
            caption(1, 1);
            const [ax0, ay0, ax1, ay1] = L.area;
            st.forEach((o, i) => {
                const p = SCATTER[i];
                tl.to(o, {
                    x: (ax0 + (ax1 - ax0) * p.u) * L.W,
                    y: (ay0 + (ay1 - ay0) * p.v) * L.H,
                    s: i === 0 ? 0.9 : p.s, r: p.r, duration: 1.3, ease: 'expo.out',
                }, 1 + (i === 0 ? 0 : 0.05 + (i % 9) * 0.02));
            });
            tl.to(seedGlow, { opacity: 0, duration: 0.6 }, 1);

            // 03 strategy: snap into the honeycomb
            caption(2, 3);
            CELLS.forEach((c, i) => {
                tl.to(st[i], {
                    x: L.cx + L.gap * Math.sqrt(3) * (c.q + c.r / 2),
                    y: L.cy + L.gap * 1.5 * c.r,
                    s: 0.94, r: 0, duration: 1.2, ease: 'power3.inOut',
                }, 3 + c.d * 0.08);
            });

            // 04 craft: a colour wave runs out from the centre, the work appears on six cells
            caption(3, 5);
            CELLS.forEach((c, i) => {
                const at = 5.1 + c.d * 0.18;
                tl.to(st[i], { s: 0.7, duration: 0.25, ease: 'power1.in' }, at)
                  .to(st[i], { s: LABEL_AT.includes(i) ? 1.32 : 0.94, duration: 0.45, ease: 'back.out(2.2)' }, at + 0.25);
                tl.to(polys[i], { attr: { fill: PALETTE[(i + 2) % PALETTE.length] }, duration: 0.3 }, at + 0.15);
            });
            LABEL_AT.forEach((idx, n) => tl.to(labels[n], { opacity: 1, duration: 0.4 }, 5.6 + n * 0.08));

            // 05 the brand: cells fly into the logo, the head fills bottom-up
            caption(4, 7);
            tl.to(labels, { opacity: 0, duration: 0.3 }, 7);
            st.forEach((o, i) => {
                if (i < LOGO_HEXES.length) {
                    const [lx, ly, h, col] = LOGO_HEXES[i];
                    const [x, y] = toStage(M5, lx, ly);
                    tl.to(o, { x, y, s: (h * M5.k) / 100, r: 0, duration: 1.4, ease: 'power3.inOut' }, 7.1 + i * 0.05);
                    tl.to(polys[i], { attr: { fill: col }, duration: 0.8 }, 7.4);
                } else {
                    const [px, py] = HEAD_POINTS[(i - LOGO_HEXES.length) % HEAD_POINTS.length];
                    const [x, y] = toStage(M5, px, py);
                    tl.to(o, { x, y, s: 0.12, r: 90, duration: 1.3, ease: 'power3.inOut' }, 7.2 + (i % 7) * 0.05);
                    tl.to(hexes[i], { opacity: 0, duration: 0.4 }, 8.2 + (i % 7) * 0.04);
                }
            });
            tl.to(headClip, { attr: { y: 50, height: 315 }, duration: 1.1, ease: 'power2.inOut' }, 7.9);
            // swap the hexagons for the real artwork (same pixels, so the swap is invisible)
            tl.to(markImg, { opacity: 1, duration: 0.35, ease: 'none' }, 8.9);
            tl.to(hexes.slice(0, LOGO_HEXES.length), { opacity: 0, duration: 0.35, ease: 'none' }, 9.05);

            // 06 impact: the lockup, the wordmark and rings of colour
            caption(5, 9.6);
            tl.to(mark, { ...M6, duration: 1.3, ease: 'power3.inOut' }, 9.6);
            tl.to(wordClip, { attr: { width: 820 }, duration: 1, ease: 'power2.out' }, 10.4);
            ringSt.forEach((o, i) => {
                const at = 10.5 + i * 0.35;
                tl.fromTo(rings[i], { opacity: 0.9 }, { opacity: 0, duration: 1.4, ease: 'power1.in' }, at);
                tl.fromTo(o, { s: 0.5 }, { s: 9, duration: 1.4, ease: 'power2.out' }, at);
            });
            tl.to(cta, { autoAlpha: 1, y: 0, duration: 0.5 }, 11);
            tl.to({}, { duration: 0.6 }, 11.9); // a short hold on the final frame

            return () => { tl.scrollTrigger?.kill(); document.documentElement.classList.remove('story-pinned'); };
        });
        return () => mm.revert();
    }, { scope: root });

    return (
        <div className={styles.pinWrap}>
            <section ref={root} id="story" className={styles.story} data-chapter="Our Story" aria-labelledby={`${uid}-h`}>
                <h2 id={`${uid}-h`} className={styles.srOnly}>How one idea becomes a brand</h2>
                <div className={styles.glow} aria-hidden="true" />

                <svg className={styles.stage} viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
                    <defs>
                        <radialGradient id={`${uid}-seed`}>
                            <stop offset="0" stopColor="#FF3325" stopOpacity="0.45" />
                            <stop offset="1" stopColor="#FF3325" stopOpacity="0" />
                        </radialGradient>
                        <clipPath id={`${uid}-head`} clipPathUnits="userSpaceOnUse">
                            <rect data-headclip x="180" y="365" width="165" height="0" />
                        </clipPath>
                        <clipPath id={`${uid}-word`} clipPathUnits="userSpaceOnUse">
                            <rect data-wordclip x="370" y="0" width="0" height="378" />
                        </clipPath>
                    </defs>

                    <circle data-seed cx="1040" cy="450" r="120" fill={`url(#${uid}-seed)`} />

                    {[0, 1, 2].map((i) => (
                        <polygon key={i} data-ring points={HEX} fill="none" stroke={PALETTE[i]} strokeWidth="1.2"
                            vectorEffect="non-scaling-stroke" opacity="0" />
                    ))}

                    <g data-mark>
                        <image data-headimg href="/assets/story/head.png" x="180" y="50" width="165" height="315"
                            clipPath={`url(#${uid}-head)`} />
                        <image data-markimg href="/assets/story/mark.png" x="0" y="0" width="360" height="378" opacity="0" />
                        <image href="/assets/story/wordmark.png" x="360" y="0" width="828" height="378"
                            clipPath={`url(#${uid}-word)`} />
                    </g>

                    {CELLS.map((c, i) => {
                        const label = LABEL_AT.indexOf(i);
                        return (
                            <g key={i} data-hex transform="scale(0)">
                                <polygon points={HEX} />
                                {label >= 0 && (
                                    <text data-label className={styles.cellLabel} textAnchor="middle" dominantBaseline="central" opacity="0">
                                        {CRAFT[label]}
                                    </text>
                                )}
                            </g>
                        );
                    })}
                </svg>

                <div className={styles.copy}>
                    {STEPS.map((s, i) => (
                        <div key={s.n} className={styles.step}>
                            <span className={styles.num}><span>{s.n}</span> {s.name}</span>
                            <p className={styles.line}>{s.line}</p>
                            <p className={styles.sub}>{s.sub}</p>
                            {i === STEPS.length - 1 && (
                                <Link href="/contact-us" className={styles.cta}>Start your story <span aria-hidden="true">→</span></Link>
                            )}
                        </div>
                    ))}
                </div>

                <div className={styles.bar} aria-hidden="true"><span className={styles.barFill} /></div>
            </section>
        </div>
    );
}
