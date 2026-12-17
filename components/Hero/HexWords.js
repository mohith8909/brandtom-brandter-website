'use client';
import { Fragment, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import styles from './HexWords.module.css';
import { prefersReducedMotion, whenIntroDone } from '../Motion/gsap';
import { serviceHref } from '../site';

/*
 * The services as a row of brand hexagons under the hero's buttons. One at a time a hexagon
 * opens into a pill with its service name (the shape morphs while the letters roll in), and
 * closes again as the next one opens, left to right through all eight.
 * Hover or keyboard focus opens one at once and holds the cycle; a click opens its service.
 * Touch: the first tap opens it, a second tap opens the service. Phones show the same
 * animation on two lines of four (one open pill and three hexagons fit across a phone).
 * Reduced motion: no cycle; hovering or tapping still opens a hexagon.
 */

// ATL / BTL Promotions has no card of its own: it opens Creative Campaigns, where promotions live
const WORDS = [
    { label: 'Creative Campaigns', slug: 'creative-campaigns', color: 'var(--c-coral)', ink: 'var(--c-ink)' },
    { label: 'Brand Strategy', slug: 'brand-strategy', color: 'var(--c-blue)', ink: 'var(--c-ink)' },
    { label: 'Content & Copywriting', slug: 'content-copywriting', color: 'var(--c-magenta)', ink: '#fff' },
    { label: 'Brand Communication', slug: 'brand-communication', color: 'var(--c-royal)', ink: '#fff' },
    { label: 'Digital Marketing', slug: 'digital-marketing', color: 'var(--c-lime)', ink: 'var(--c-ink)' },
    { label: 'Graphic Designing', slug: 'graphic-design', color: 'var(--c-plum)', ink: '#fff' },
    { label: 'Content Production', slug: 'content-production', color: 'var(--c-paper)', ink: 'var(--c-ink)' },
    { label: 'ATL / BTL Promotions', slug: 'creative-campaigns', color: 'var(--c-coral)', ink: 'var(--c-ink)' },
];
// long enough for the service's scene in the hero's app window (ServiceWindow) to play
const CYCLE_MS = 4200;
const MID = (WORDS.length - 1) / 2;

export default function HexWords() {
    const root = useRef(null);
    // the cycle waits until then: hover or focus holds it, a tap gives a few seconds to tap again
    const pausedUntil = useRef(0);
    const [open, setOpen] = useState(-1);
    const [shown, setShown] = useState(false);

    // in after the intro
    useEffect(() => whenIntroDone(() => setShown(true)), []);

    // each pill's open width: its label's width
    useEffect(() => {
        const measure = () => root.current?.querySelectorAll(`.${styles.hex}`).forEach((a) => {
            a.style.setProperty('--open-w', `${a.querySelector(`.${styles.label}`).offsetWidth}px`);
        });
        measure();
        document.fonts?.ready.then(measure);
        window.addEventListener('resize', measure);
        return () => window.removeEventListener('resize', measure);
    }, []);

    // the cycle: only while the row is on screen and the tab is showing
    useEffect(() => {
        if (!shown || prefersReducedMotion()) return undefined;
        let visible = true;
        const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; });
        io.observe(root.current);
        const next = () => { if (visible && Date.now() >= pausedUntil.current && !document.hidden) setOpen((i) => (i + 1) % WORDS.length); };
        const first = setTimeout(next, WORDS.length * 70 + 500);   // after the row has popped in
        const id = setInterval(next, CYCLE_MS);
        return () => { clearTimeout(first); clearInterval(id); io.disconnect(); };
    }, [shown]);

    // the app window in the hero's right half plays the open service's scene (ServiceWindow)
    useEffect(() => {
        if (open < 0) return;
        window.dispatchEvent(new CustomEvent('bb:service', { detail: { index: open, label: WORDS[open].label, slug: WORDS[open].slug, color: WORDS[open].color } }));
    }, [open]);

    // the water behind the hero ripples where a hexagon opens (HeroGlass listens for bb:splash)
    useEffect(() => {
        const a = root.current?.querySelectorAll(`.${styles.hex}`)[open];
        if (!a || prefersReducedMotion()) return;
        const r = a.getBoundingClientRect();
        window.dispatchEvent(new CustomEvent('bb:splash', { detail: { x: r.left + r.width / 2, y: r.top + r.height / 2, power: 0.25, size: r.height } }));
    }, [open]);

    const hold = (i) => { pausedUntil.current = Infinity; setOpen(i); };
    const release = () => { pausedUntil.current = Date.now() + CYCLE_MS; };
    // touch has no hover: the first tap opens a hexagon (and holds it a while), the second follows its link
    const onClick = (e, i) => {
        if (open !== i && window.matchMedia('(hover: none)').matches) {
            e.preventDefault();
            pausedUntil.current = Date.now() + 6000;
            setOpen(i);
        }
    };

    return (
        <nav ref={root} aria-label="Our services" className={`${styles.row} ${shown ? styles.shown : ''}`}>
            <div className={styles.hexes}>
                {WORDS.map((w, i) => (
                    <Fragment key={w.label}>
                        {/* phones: the second line starts here */}
                        {i === WORDS.length / 2 && <span className={styles.break} aria-hidden="true" />}
                        <Link
                            href={serviceHref(w.slug)}
                            aria-label={w.label}
                            className={`${styles.hex} ${open === i ? styles.open : ''}`}
                            // a closed one's first tap only opens it, so the page transition must not take that click
                            data-transition={open === i ? undefined : 'manual'}
                            style={{ '--c': w.color, '--ink': w.ink, '--d': Math.round(Math.abs(i - MID)) }}
                            onMouseEnter={() => hold(i)}
                            onMouseLeave={release}
                            onFocus={() => hold(i)}
                            onBlur={release}
                            onClick={(e) => onClick(e, i)}
                        >
                            <span className={styles.label} aria-hidden="true">
                                {[...w.label].map((ch, j) => <span key={j} style={{ '--j': j }}>{ch === ' ' ? ' ' : ch}</span>)}
                            </span>
                        </Link>
                    </Fragment>
                ))}
            </div>
        </nav>
    );
}
