'use client';
import { useEffect, useRef } from 'react';
import styles from './SpotlightCard.module.css';

/*
 * Spotlight Card (adapted from React Bits, MIT + Commons Clause).
 * A soft light in the card's own colour follows the cursor across the card and lights
 * the border near it. Keyboard focus inside the card draws the light to the focused
 * link; on touch screens a press lights it. Reduced motion: the light jumps, no easing.
 */
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

// a smooth fall-off for the radial light, as colour-mix stops
const falloff = (color, softness) => {
    const core = (1 - softness) ** 1.5 * 0.85;
    const stop = (a, at) => `color-mix(in srgb, ${color} ${(a * 100).toFixed(1)}%, transparent) ${(at * 100).toFixed(1)}%`;
    const list = [stop(1, 0)];
    for (let i = 0; i <= 10; i++) {
        const t = core + ((1 - core) * i) / 10;
        const g = (t - core) / (1 - core);
        const smooth = 1 - g * g * (3 - 2 * g);
        const glow = Math.exp(-4.6 * g * g) * (1 - g ** 6);
        list.push(stop(smooth + (glow - smooth) * softness, t));
    }
    return list.join(', ');
};

export default function SpotlightCard({ children, color = 'var(--c-coral)', size = 260, intensity = 0.16, edgeGlow = 0.75, proximity = 70, className = '', ...rest }) {
    const root = useRef(null);
    const light = useRef(null);
    const edge = useRef(null);

    useEffect(() => {
        const el = root.current;
        // held here, not read from the refs each frame: React clears refs on unmount before this cleanup runs
        const lightEl = light.current, edgeEl = edge.current;
        if (!el || !lightEl || !edgeEl) return undefined;
        const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const fill = falloff(color, 0.7);
        const rim = falloff(color, 1);
        const state = { x: 0, y: 0, presence: 0, pressed: 0 };
        const pointer = { x: 0, y: 0, active: false };
        let focus = null;
        let raf = 0;
        let last = 0;

        const paint = () => {
            const s = size * (1 + 0.15 * state.pressed);
            lightEl.style.background = `radial-gradient(circle ${s.toFixed(0)}px at ${state.x.toFixed(1)}px ${state.y.toFixed(1)}px, ${fill})`;
            edgeEl.style.background = `radial-gradient(circle ${(s * 0.6).toFixed(0)}px at ${state.x.toFixed(1)}px ${state.y.toFixed(1)}px, ${rim})`;
            lightEl.style.opacity = String(Math.min(1, state.presence * intensity * (1 + 0.6 * state.pressed)));
            edgeEl.style.opacity = String(Math.min(1, state.presence * edgeGlow));
        };

        const tick = (now) => {
            raf = 0;
            const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
            last = now;
            const rect = el.getBoundingClientRect();
            let tx = state.x;
            let ty = state.y;
            let target = 0;
            if (focus && el.contains(focus)) {
                const b = focus.getBoundingClientRect();
                tx = b.left + b.width / 2 - rect.left;
                ty = b.top + b.height / 2 - rect.top;
                target = 1;
            } else if (pointer.active) {
                tx = pointer.x - rect.left;
                ty = pointer.y - rect.top;
                const gap = Math.hypot(Math.max(0, -tx, tx - rect.width), Math.max(0, -ty, ty - rect.height));
                target = gap === 0 ? 1 : Math.max(0, 1 - gap / proximity) ** 2;
            }
            if (state.presence < 0.02 && target > 0) { state.x = tx; state.y = ty; }
            const follow = reduce ? 1 : 1 - Math.exp(-dt / 0.08);
            state.x += (tx - state.x) * follow;
            state.y += (ty - state.y) * follow;
            const fade = reduce ? 1 : 1 - Math.exp(-dt / (target > state.presence ? 0.1 : 0.32));
            state.presence += (target - state.presence) * fade;
            if (Math.abs(target - state.presence) < 0.002) state.presence = target;
            paint();
            const moving = Math.abs(tx - state.x) > 0.1 || Math.abs(ty - state.y) > 0.1;
            if (moving || state.presence !== target) raf = requestAnimationFrame(tick);
        };
        const wake = () => {
            if (raf) return;
            last = performance.now();
            raf = requestAnimationFrame(tick);
        };

        const onMove = (e) => {
            pointer.x = e.clientX;
            pointer.y = e.clientY;
            pointer.active = true;
            if (state.presence > 0 || el.contains(e.target)) wake();
            else {
                const r = el.getBoundingClientRect();
                if (e.clientX > r.left - proximity && e.clientX < r.right + proximity && e.clientY > r.top - proximity && e.clientY < r.bottom + proximity) wake();
            }
        };
        const onOut = (e) => { if (!e.relatedTarget) { pointer.active = false; wake(); } };
        const onDown = (e) => {
            pointer.x = e.clientX;
            pointer.y = e.clientY;
            pointer.active = true;
            state.pressed = reduce ? 0 : 1;
            wake();
        };
        const onUp = (e) => {
            if (e.pointerType !== 'mouse') pointer.active = false;
            state.pressed = 0;
            wake();
        };
        const onFocusIn = (e) => {
            if (!(e.target instanceof Element) || !e.target.matches(':focus-visible')) return;
            focus = e.target;
            wake();
        };
        const onFocusOut = (e) => {
            if (el.contains(e.relatedTarget)) return;
            focus = null;
            wake();
        };
        const onScroll = () => { if (pointer.active || state.presence > 0) wake(); };

        window.addEventListener('pointermove', onMove, { passive: true });
        window.addEventListener('pointerup', onUp);
        window.addEventListener('pointercancel', onUp);
        window.addEventListener('scroll', onScroll, { passive: true });
        document.addEventListener('pointerout', onOut);
        el.addEventListener('pointerdown', onDown);
        el.addEventListener('focusin', onFocusIn);
        el.addEventListener('focusout', onFocusOut);
        return () => {
            cancelAnimationFrame(raf);
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
            window.removeEventListener('pointercancel', onUp);
            window.removeEventListener('scroll', onScroll);
            document.removeEventListener('pointerout', onOut);
            el.removeEventListener('pointerdown', onDown);
            el.removeEventListener('focusin', onFocusIn);
            el.removeEventListener('focusout', onFocusOut);
        };
    }, [color, size, intensity, edgeGlow, proximity]);

    return (
        <div ref={root} className={`${styles.card} ${className}`} style={{ '--spot': color }} {...rest}>
            <span ref={light} className={styles.light} aria-hidden="true" />
            {children}
            <span className={styles.border} aria-hidden="true" />
            <span ref={edge} className={styles.edge} aria-hidden="true" />
        </div>
    );
}
