'use client';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import styles from './NewsMotion.module.css';
import { prefersReducedMotion, whenIntroDone } from '../Motion/gsap';

/*
 * Motion for the News page:
 *   FlapText        split-flap (departure board) letters
 *   HeadlineTicker  slowly scrolling strip of the latest headlines
 *   useLandCards    story cards rise into place as they scroll into view
 *   useAutoGlide    the "Just launched" strip drifts on its own until touched
 * Everything is skipped for visitors with reduced motion switched on.
 */

const useIsoLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

/* ---------- split-flap text ---------- */

const POOL_UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const POOL_LOWER = 'abcdefghijklmnopqrstuvwxyz';
const POOL_DIGIT = '0123456789';
const randomLike = (ch) => {
    const pool = /[A-Z]/.test(ch) ? POOL_UPPER : /[a-z]/.test(ch) ? POOL_LOWER : /\d/.test(ch) ? POOL_DIGIT : null;
    return pool ? pool[(Math.random() * pool.length) | 0] : ch;
};

/**
 * Text whose letters flip like a departure board.
 * scramble: on first appearance (after the intro) every letter flips through a few
 * random letters before landing, left to right. Afterwards, whenever `text` changes,
 * only the letters that changed flip.
 * Each letter keeps the width of its final letter, so nothing around it jumps.
 */
export function FlapText({ text, scramble = false, className = '', tileClassName = '' }) {
    const target = [...text];
    const [shown, setShown] = useState(target);
    const flips = useRef(target.map(() => 0)); // per-letter counter, restarts the flip animation
    const [, force] = useState(0);
    const prev = useRef(null);

    useEffect(() => {
        const old = prev.current;
        prev.current = text;
        const finalChars = [...text];
        const first = old === null;
        if (prefersReducedMotion() || (first && !scramble)) { setShown(finalChars); return undefined; }

        const oldChars = old ? [...old] : [];
        // how many random letters each position shows before landing
        const steps = finalChars.map((ch, i) => {
            if (!/[A-Za-z0-9]/.test(ch)) return 0;
            if (first) return 5 + i * 2;
            return oldChars[i] !== ch ? 3 : 0;
        });
        if (!steps.some(Boolean)) { setShown(finalChars); return undefined; }

        let timer = 0, cancelled = false;
        const tick = () => {
            if (cancelled) return;
            let busy = false;
            const next = finalChars.map((ch, i) => {
                if (steps[i] > 0) {
                    steps[i]--;
                    busy = true;
                    flips.current[i] = (flips.current[i] || 0) + 1;
                    return steps[i] === 0 ? ch : randomLike(ch);
                }
                return ch;
            });
            setShown(next);
            force((n) => n + 1);
            if (busy) timer = setTimeout(tick, 70);
        };
        const begin = () => { timer = setTimeout(tick, first ? 250 : 0); };
        const cancelIntro = first ? whenIntroDone(begin) : (begin(), () => {});
        return () => { cancelled = true; clearTimeout(timer); cancelIntro(); };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [text]);

    return (
        <span className={`${styles.flap} ${className}`}>
            <span className="sr-only">{text}</span>
            {target.map((ch, i) => (
                <span key={i} className={`${styles.cell} ${ch === ' ' ? styles.space : ''} ${tileClassName}`} aria-hidden="true">
                    {/* The letters are drawn by CSS (content: attr(data-ch)), so the page's
                        text stays exactly the real words for search engines and copy-paste.
                        The final letter holds the width; the flipping letter sits on top. */}
                    <span className={styles.sizer} data-ch={ch === ' ' ? ' ' : ch} />
                    <span
                        key={flips.current[i] || 0}
                        className={`${styles.face} ${flips.current[i] ? styles.flip : ''}`}
                        data-ch={(shown[i] ?? ch) === ' ' ? ' ' : shown[i] ?? ch}
                    />
                </span>
            ))}
        </span>
    );
}

/* ---------- live headline ticker ---------- */

/**
 * A strip of the latest headlines that scrolls slowly and endlessly. Pauses while the
 * pointer or keyboard focus is on it. Headlines that arrive later slide in highlighted.
 */
export function HeadlineTicker({ items, colorFor }) {
    const seen = useRef(null);
    const [freshIds, setFreshIds] = useState(() => new Set());
    // a visible pause button: hover and focus already pause it, but touch screens have neither
    const [paused, setPaused] = useState(false);

    useEffect(() => {
        const ids = items.map((s) => s.id);
        if (seen.current) {
            const added = ids.filter((id) => !seen.current.has(id));
            if (added.length) {
                setFreshIds(new Set(added));
                const t = setTimeout(() => setFreshIds(new Set()), 6000);
                seen.current = new Set(ids);
                return () => clearTimeout(t);
            }
        }
        seen.current = new Set(ids);
        return undefined;
    }, [items]);

    if (!items.length) return null;
    // ~5 seconds per headline keeps it readable
    const duration = Math.max(40, items.length * 5);

    const row = (copy) => items.map((s) => (
        <li key={`${copy}-${s.id}`} className={`${styles.tickItem} ${freshIds.has(s.id) ? styles.tickFresh : ''}`}>
            <span className={styles.tickHex} style={{ '--c': colorFor(s) }} aria-hidden="true" />
            <a
                href={s.link}
                target="_blank"
                rel="noopener noreferrer"
                tabIndex={copy ? -1 : undefined}
                className={styles.tickLink}
            >
                <span className={styles.tickSource}>{s.source}</span> {s.title}
            </a>
        </li>
    ));

    return (
        <div className={`${styles.ticker} ${paused ? styles.tickPaused : ''}`} role="region" aria-label="Latest headlines">
            <span className={styles.tickLabel} aria-hidden="true"><span className={styles.tickDot} />Live</span>
            <div className={styles.tickViewport}>
                <div className={styles.tickTrack} style={{ '--dur': `${duration}s` }}>
                    <ul className={styles.tickRow}>{row(0)}</ul>
                    {/* second copy makes the loop seamless; hidden from assistive tech */}
                    <ul className={styles.tickRow} aria-hidden="true">{row(1)}</ul>
                </div>
            </div>
            <button
                type="button"
                className={styles.tickPause}
                onClick={() => setPaused((p) => !p)}
                aria-pressed={paused}
                aria-label={paused ? 'Play the moving headlines' : 'Pause the moving headlines'}
            >
                {paused
                    ? <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M3 1.5v11l9-5.5z" fill="currentColor" /></svg>
                    : <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M3 1.5h3v11H3zM8 1.5h3v11H8z" fill="currentColor" /></svg>}
            </button>
        </div>
    );
}

/* ---------- cards landing ---------- */

/**
 * Cards inside `ref` with [data-land] rise into place as they come into view, a little
 * after each other along a row. `key` changes (new search, new tab) replay it.
 * Done before paint, so cards never flash in their final place first, and cards stay
 * visible if scripts don't run.
 */
export function useLandCards(ref, key) {
    useIsoLayoutEffect(() => {
        const root = ref.current;
        // Opened in a background tab: the browser doesn't report visibility there, so
        // don't hide anything waiting for it
        if (!root || prefersReducedMotion() || document.visibilityState !== 'visible') return undefined;
        const cards = [...root.querySelectorAll('[data-land]:not([data-landed])')];
        cards.forEach((el) => el.classList.add(styles.landPending));
        let order = 0, resetTimer = 0, anyLanded = false;
        const land = (el) => {
            el.setAttribute('data-landed', '');
            el.classList.add(styles.landIn);
            el.classList.remove(styles.landPending);
        };
        const io = new IntersectionObserver((entries) => {
            entries.filter((e) => e.isIntersecting).forEach((e) => {
                const el = e.target;
                io.unobserve(el);
                el.style.transitionDelay = `${(order++ % 6) * 70}ms`;
                anyLanded = true;
                land(el);
            });
            clearTimeout(resetTimer);
            resetTimer = setTimeout(() => { order = 0; }, 200);
        }, { rootMargin: '0px 0px -8% 0px' });
        cards.forEach((el) => io.observe(el));
        // Safety net: if the browser never reports (e.g. the tab went to the background),
        // never leave stories invisible
        const safety = setTimeout(() => {
            if (anyLanded) return;
            io.disconnect();
            root.querySelectorAll(`.${styles.landPending}`).forEach(land);
        }, 3000);
        return () => { io.disconnect(); clearTimeout(resetTimer); clearTimeout(safety); };
    }, [ref, key]);
}

/* ---------- strip that glides on its own ---------- */

/**
 * The element scrolls sideways slowly by itself while it is on screen, returning to
 * the start at the end. It stops for good the moment the visitor touches, scrolls,
 * hovers or tabs into it, so it never fights them.
 */
export function useAutoGlide(ref, enabled = true) {
    useEffect(() => {
        const el = ref.current;
        if (!el || !enabled || prefersReducedMotion()) return undefined;
        let raf = 0, last = 0, visible = false, paused = false, stopped = false, pos = el.scrollLeft;
        const SPEED = 22; // px per second

        const step = (now) => {
            raf = 0;
            if (stopped || !visible) return;
            const dt = last ? Math.min((now - last) / 1000, 0.05) : 0;
            last = now;
            if (!paused) {
                const max = el.scrollWidth - el.clientWidth;
                if (max <= 0) return;
                pos += SPEED * dt;
                if (pos >= max) {
                    pos = 0;
                    el.scrollTo({ left: 0, behavior: 'smooth' });
                    last = 0;
                    setTimeout(() => { if (!stopped && visible) raf = requestAnimationFrame(step); }, 1600);
                    return;
                }
                el.scrollLeft = pos;
            }
            raf = requestAnimationFrame(step);
        };
        const start = () => { if (!raf && !stopped && visible) { last = 0; pos = el.scrollLeft; raf = requestAnimationFrame(step); } };

        el.style.scrollSnapType = 'none'; // snapping would pull the slow glide back
        const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) start(); });
        io.observe(el);

        const stop = () => {
            stopped = true;
            cancelAnimationFrame(raf);
            el.style.scrollSnapType = '';
        };
        const pause = () => { paused = true; };
        const resume = () => { paused = false; last = 0; pos = el.scrollLeft; };
        el.addEventListener('pointerdown', stop);
        el.addEventListener('wheel', stop, { passive: true });
        el.addEventListener('touchstart', stop, { passive: true });
        el.addEventListener('focusin', stop);
        el.addEventListener('mouseenter', pause);
        el.addEventListener('mouseleave', resume);
        return () => {
            stop();
            io.disconnect();
            el.removeEventListener('pointerdown', stop);
            el.removeEventListener('wheel', stop);
            el.removeEventListener('touchstart', stop);
            el.removeEventListener('focusin', stop);
            el.removeEventListener('mouseenter', pause);
            el.removeEventListener('mouseleave', resume);
        };
    }, [ref, enabled]);
}

export const motionStyles = styles;
