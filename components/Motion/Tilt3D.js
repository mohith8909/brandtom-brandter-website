'use client';
import { useEffect, useRef } from 'react';
import { gsap, prefersReducedMotion } from './gsap';

/*
 * Layered glass tilt for the main buttons. The button tilts toward the pointer and its
 * layers move apart: a spectrum glow drifts behind it, the label and arrow float forward,
 * and a light reflection follows the pointer across the face. It is still pulled toward
 * the pointer (like Magnetic), presses in on click and springs back when left.
 * On touch screens it tilts gently as it scrolls into view and presses in on tap.
 *
 * Everything is CSS variables on the wrapper, so it costs no more than a transform:
 *   --tx / --ty  tilt in degrees     --px / --py  pointer, -1..1
 *   --gx / --gy  glare position, %   --h  hover 0..1     --press  0..1
 * Markup: the link gets "tilt-face" and holds <span className="tilt-glare" />, its text
 * "tilt-label" and its arrow "tilt-arrow" (styles in globals.css).
 */
export default function Tilt3D({ children, strength = 0.3, max = 12, className = '' }) {
    const ref = useRef(null);

    useEffect(() => {
        const el = ref.current;
        if (!el || prefersReducedMotion()) return;
        const fine = window.matchMedia('(pointer: fine)').matches;
        // the values live in a plain object and are written to the CSS variables each frame
        const v = { tx: 0, ty: 0, px: 0, py: 0, gx: 50, gy: 50, h: 0, press: 0 };
        const keys = Object.keys(v); // (GSAP adds its own bookkeeping to v, so not 'for in')
        const write = () => {
            for (const k of keys) el.style.setProperty('--' + k, v[k].toFixed(3));
        };
        const to = (prop, duration = 0.5) => gsap.quickTo(v, prop, { duration, ease: 'power3', onUpdate: write });
        const press = to('press', 0.18);
        const down = () => press(1);
        const up = () => press(0);
        el.addEventListener('pointerdown', down);
        el.addEventListener('pointerup', up);
        el.addEventListener('pointercancel', up);
        const off = () => {
            el.removeEventListener('pointerdown', down);
            el.removeEventListener('pointerup', up);
            el.removeEventListener('pointercancel', up);
            gsap.killTweensOf(v);
        };

        if (!fine) {
            // touch: settle from a tilt as it scrolls into view
            const tw = gsap.fromTo(v, { tx: max * 1.2 }, {
                tx: 0, ease: 'none', onUpdate: write,
                scrollTrigger: { trigger: el, start: 'top bottom', end: 'top 65%', scrub: 0.6 },
            });
            return () => { tw.scrollTrigger?.kill(); tw.kill(); off(); };
        }

        const x = gsap.quickTo(el, 'x', { duration: 0.6, ease: 'power3' });
        const y = gsap.quickTo(el, 'y', { duration: 0.6, ease: 'power3' });
        const tx = to('tx'), ty = to('ty'), px = to('px'), py = to('py');
        const gx = to('gx', 0.3), gy = to('gy', 0.3), h = to('h', 0.35);

        const move = (e) => {
            const r = el.getBoundingClientRect();
            const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
            const nx = Math.max(-1, Math.min(1, dx / (r.width / 2)));
            const ny = Math.max(-1, Math.min(1, dy / (r.height / 2)));
            x(dx * strength); y(dy * strength);
            tx(-ny * max * 0.7); ty(nx * max); // the side under the pointer tips away
            px(nx); py(ny);
            gx(50 + nx * 50); gy(50 + ny * 50);
            h(1);
        };
        const leave = () => {
            gsap.to(el, { x: 0, y: 0, duration: 1, ease: 'elastic.out(1, 0.35)' });
            tx(0); ty(0); px(0); py(0); h(0); press(0);
        };
        el.addEventListener('mousemove', move);
        el.addEventListener('mouseleave', leave);
        return () => {
            el.removeEventListener('mousemove', move);
            el.removeEventListener('mouseleave', leave);
            gsap.killTweensOf(el);
            off();
        };
    }, [strength, max]);

    return (
        <span ref={ref} className={`tilt3d ${className}`}>
            <span className="tilt-glow" aria-hidden="true" />
            {children}
        </span>
    );
}

