'use client';
import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { gsap, prefersReducedMotion } from './gsap';

/*
 * Scroll speed made physical. Elements marked data-velocity lean, skew or stretch a
 * little when you scroll fast, then spring back with a small overshoot when you stop.
 * Gentle scrolling barely moves them. The look of each kind lives in globals.css:
 *   data-velocity="skew"     pictures in the page flow skew with vertical speed
 *   data-velocity="lean"     big words and sideways-moving cards lean into the motion
 *   data-velocity="stretch"  giant background words stretch with speed
 * Only those elements get the values (--v, --va), so the rest of the page is untouched.
 */
export default function Velocity() {
    const pathname = usePathname();

    useEffect(() => {
        if (prefersReducedMotion()) return undefined;
        // native touch scrolling is jumpier; keep the effect smaller there
        const gain = window.matchMedia('(pointer: coarse)').matches ? 0.6 : 1;
        let els = [];
        const collect = () => { els = [...document.querySelectorAll('[data-velocity]')]; };
        collect();
        const late = setTimeout(collect, 1500);

        let x = 0, speed = 0, last = '';
        const tick = () => {
            const lenis = window.__lenis;
            const target = gsap.utils.clamp(-1, 1, ((lenis?.velocity || 0) / 55) * gain);
            // a light spring: follows the scroll speed, overshoots a touch when it stops
            speed = (speed + (target - x) * 0.14) * 0.76;
            x = gsap.utils.clamp(-1.1, 1.1, x + speed);
            if (Math.abs(x) < 0.0005 && Math.abs(speed) < 0.0005 && target === 0) { x = 0; speed = 0; }
            const v = x.toFixed(3);
            if (v === last) return;
            last = v;
            const va = Math.abs(x).toFixed(3);
            for (const el of els) {
                el.style.setProperty('--v', v);
                el.style.setProperty('--va', va);
            }
        };
        gsap.ticker.add(tick);
        return () => {
            gsap.ticker.remove(tick);
            clearTimeout(late);
            for (const el of els) { el.style.removeProperty('--v'); el.style.removeProperty('--va'); }
        };
    }, [pathname]);

    return null;
}
