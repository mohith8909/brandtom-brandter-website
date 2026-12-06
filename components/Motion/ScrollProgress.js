'use client';
import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { ArrowUp } from 'lucide-react';
import { whenIntroDone } from './gsap';
import { FlapText } from '../News/NewsMotion';
import styles from './ScrollProgress.module.css';

/*
 * A small hexagon in the corner that fills with the logo spectrum as you move down the
 * page, with the current section's name beside it ("03 · Manifesto"). The name flips in
 * like a departure board when the section changes, then tucks away; hovering shows it
 * again. Clicking goes back to the top.
 * Sections name themselves with data-chapter="…".
 */

const HEX = 'M24 2 L43 13 L43 35 L24 46 L5 35 L5 13 Z';

export default function ScrollProgress() {
    const pathname = usePathname();
    const [ready, setReady] = useState(false);
    const [shown, setShown] = useState(false);
    const [chapter, setChapter] = useState({ index: 0, name: '' });
    const [labelOn, setLabelOn] = useState(false);
    const ringRef = useRef(null);
    const pct = useRef(0);
    const hideTimer = useRef(0);

    useEffect(() => whenIntroDone(() => setReady(true)), []);

    useEffect(() => {
        if (!ready) return undefined;
        let raf = 0, lastName = null, chapters = [];
        const collect = () => { chapters = [...document.querySelectorAll('[data-chapter]')]; };
        const update = () => {
            raf = 0;
            const doc = document.documentElement;
            const max = doc.scrollHeight - window.innerHeight;
            const p = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
            pct.current = p;
            ringRef.current?.style.setProperty('stroke-dashoffset', String(1 - p));
            // only on pages long enough to need it, and once past the top
            setShown(max > window.innerHeight * 0.6 && window.scrollY > window.innerHeight * 0.5);

            // the current section: the last one whose top has passed 40% of the screen
            let idx = -1;
            const line = window.innerHeight * 0.4;
            chapters.forEach((el, i) => { if (el.getBoundingClientRect().top <= line) idx = i; });
            const name = idx >= 0 ? chapters[idx].getAttribute('data-chapter') : '';
            if (name !== lastName) {
                lastName = name;
                setChapter({ index: idx + 1, name });
                // the header capsule shows it too
                window.__bbChapter = { index: idx + 1, name };
                window.dispatchEvent(new CustomEvent('bb:chapter', { detail: window.__bbChapter }));
                if (name) {
                    setLabelOn(true);
                    clearTimeout(hideTimer.current);
                    hideTimer.current = setTimeout(() => setLabelOn(false), 2400);
                }
            }
        };
        const onScroll = () => { if (!raf) raf = requestAnimationFrame(update); };
        const onResize = () => { collect(); onScroll(); };

        // sections can appear after the first paint (data loads, pinned spacers)
        collect();
        update();
        const late = setTimeout(onResize, 1200);
        window.addEventListener('scroll', onScroll, { passive: true });
        window.addEventListener('resize', onResize);
        return () => {
            cancelAnimationFrame(raf);
            clearTimeout(late);
            clearTimeout(hideTimer.current);
            window.removeEventListener('scroll', onScroll);
            window.removeEventListener('resize', onResize);
        };
    }, [ready, pathname]);

    const toTop = () => {
        if (window.__lenis) window.__lenis.scrollTo(0, { duration: 1.4 });
        else window.scrollTo({ top: 0, behavior: 'smooth' });
        document.querySelector('main h1, main')?.focus?.({ preventScroll: true });
    };

    const num = String(chapter.index).padStart(2, '0');
    // staff pages use this corner for the team chat
    if (pathname?.startsWith('/staff')) return null;
    return (
        <div className={`${styles.wrap} ${shown ? styles.shown : ''}`} data-scroll-progress>
            {chapter.name && (
                <span className={`${styles.label} ${labelOn ? styles.labelOn : ''}`} aria-hidden="true">
                    <span className={styles.num}>{num}</span>
                    <FlapText text={chapter.name} />
                </span>
            )}
            <button
                type="button"
                className={styles.button}
                onClick={toTop}
                onMouseEnter={() => setLabelOn(true)}
                onMouseLeave={() => setLabelOn(false)}
                onFocus={() => setLabelOn(true)}
                onBlur={() => setLabelOn(false)}
                tabIndex={shown ? 0 : -1}
                aria-hidden={shown ? undefined : 'true'}
                aria-label={`Back to top${chapter.name ? ` (now at: ${chapter.name})` : ''}`}
            >
                <svg viewBox="0 0 48 48" className={styles.svg} aria-hidden="true">
                    <defs>
                        <linearGradient id="bbProgressGrad" x1="0" y1="0" x2="1" y2="1">
                            <stop offset="0%" stopColor="#FF3325" />
                            <stop offset="35%" stopColor="#AE2A73" />
                            <stop offset="65%" stopColor="#00A3EA" />
                            <stop offset="100%" stopColor="#8FD73A" />
                        </linearGradient>
                    </defs>
                    <path d={HEX} className={styles.track} />
                    <path ref={ringRef} d={HEX} pathLength="1" className={styles.ring} />
                </svg>
                <ArrowUp size={17} strokeWidth={2.4} className={styles.arrow} />
            </button>
        </div>
    );
}
