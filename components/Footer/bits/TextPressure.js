'use client';
import { useEffect, useRef } from 'react';
import styles from './TextPressure.module.css';

/*
 * Text Pressure (adapted from React Bits, MIT + Commons Clause).
 * Each letter gets heavier and takes its colour as the cursor comes near, using DM Sans'
 * weight axis (the site's own font, so nothing extra is downloaded).
 * Decorative only: hidden from screen readers. Touch screens and reduced motion get the
 * plain, still wordmark.
 */
const COLORS = ['var(--c-coral)', 'var(--c-magenta)', 'var(--c-plum)', 'var(--c-blue)', 'var(--c-royal)', 'var(--c-lime)'];

export default function TextPressure({ text, className = '', minWeight = 300, maxWeight = 1000, radius = 0.32 }) {
    const root = useRef(null);

    useEffect(() => {
        const el = root.current;
        if (!el) return undefined;
        const fine = window.matchMedia('(hover: hover) and (pointer: fine)');
        const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
        if (!fine.matches || reduce.matches) return undefined;

        const chars = [...el.querySelectorAll('[data-ch]')];
        const level = chars.map(() => 0);
        const mouse = { x: -1e4, y: -1e4 };
        const eased = { x: -1e4, y: -1e4 };
        let centres = [];
        let raf = 0;
        let visible = false;

        const measure = () => {
            centres = chars.map((c) => {
                const r = c.getBoundingClientRect();
                return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
            });
        };

        const frame = () => {
            raf = 0;
            // the measured centres are in viewport space, so re-read them each frame
            // (the page scrolls under a still cursor)
            measure();
            const reach = Math.max(120, el.clientWidth * radius);
            eased.x += (mouse.x - eased.x) * 0.18;
            eased.y += (mouse.y - eased.y) * 0.18;
            let moving = Math.abs(mouse.x - eased.x) > 0.5 || Math.abs(mouse.y - eased.y) > 0.5;
            chars.forEach((c, i) => {
                const d = Math.hypot(eased.x - centres[i].x, eased.y - centres[i].y);
                const t = Math.max(0, 1 - d / reach);
                const k = t * t * (3 - 2 * t);
                if (Math.abs(k - level[i]) < 0.002) return;
                level[i] = k;
                moving = true;
                c.style.fontWeight = String(Math.round(minWeight + (maxWeight - minWeight) * k));
                c.style.setProperty('--k', `${(k * 100).toFixed(1)}%`);
            });
            if (moving && visible) raf = requestAnimationFrame(frame);
        };
        const wake = () => { if (!raf && visible) raf = requestAnimationFrame(frame); };

        const onMove = (e) => {
            mouse.x = e.clientX;
            mouse.y = e.clientY;
            if (eased.x < -9e3) { eased.x = mouse.x; eased.y = mouse.y; }
            wake();
        };
        const onLeave = (e) => {
            if (e.relatedTarget) return;
            mouse.x = -1e4;
            mouse.y = -1e4;
            wake();
        };
        const onScroll = () => wake();

        const io = new IntersectionObserver(([entry]) => {
            visible = entry.isIntersecting;
            if (visible) wake();
        });
        io.observe(el);
        el.classList.add(styles.live);
        window.addEventListener('pointermove', onMove, { passive: true });
        window.addEventListener('scroll', onScroll, { passive: true });
        document.addEventListener('pointerout', onLeave);
        return () => {
            cancelAnimationFrame(raf);
            io.disconnect();
            el.classList.remove(styles.live);
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('scroll', onScroll);
            document.removeEventListener('pointerout', onLeave);
            chars.forEach((c) => { c.style.fontWeight = ''; c.style.removeProperty('--k'); });
        };
    }, [minWeight, maxWeight, radius]);

    return (
        <div ref={root} className={`${styles.pressure} ${className}`} style={{ '--w0': minWeight }} aria-hidden="true">
            {text.split('').map((c, i) => (
                <span key={i} data-ch className={c === ' ' ? styles.space : styles.ch} style={{ '--c': COLORS[i % COLORS.length] }}>
                    {c === ' ' ? ' ' : c}
                </span>
            ))}
        </div>
    );
}
