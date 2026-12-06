'use client';
import { useRef } from 'react';
import Link from 'next/link';
import styles from './LetsTalk.module.css';
import Magnetic from '../Motion/Magnetic';
import Tilt3D from '../Motion/Tilt3D';
import { gsap, useGSAP, prefersReducedMotion } from '../Motion/gsap';
import { BRIEF_HREF, CONTACT } from '../site';

/*
 * Footer finale: a giant "LET'S TALK", masked (Masked Heading, adapted from React Bits,
 * MIT + Commons Clause): the logo spectrum shows through the letters, drifting slowly
 * and leaning toward the cursor. Letters rise into view, then lift as the cursor passes.
 * Each letter's slice of the spectrum is lined up with the others, so the colour runs
 * across the whole word. Reduced motion: still letters, still colour.
 */
const WORD = "LET'S TALK";

export default function LetsTalk() {
    const root = useRef(null);

    useGSAP(() => {
        const q = gsap.utils.selector(root);
        const word = q(`.${styles.word}`)[0];
        const letters = q(`.${styles.ch}`);
        const reduce = prefersReducedMotion();

        // line every letter's slice of the spectrum up with the word
        const measure = () => {
            word.style.setProperty('--mh-w', `${word.offsetWidth}px`);
            word.style.setProperty('--mh-h', `${word.offsetHeight}px`);
            // (the heading is position: relative, so offsets are measured from it)
            letters.forEach((l) => {
                l.style.setProperty('--mh-l', `${l.offsetLeft}px`);
                l.style.setProperty('--mh-t', `${l.offsetTop}px`);
            });
        };
        measure();
        const ro = new ResizeObserver(measure);
        ro.observe(word);
        document.fonts?.ready.then(measure).catch(() => {});

        if (reduce) {
            gsap.set(letters, { yPercent: 0 });
            return () => ro.disconnect();
        }

        gsap.to(letters, {
            yPercent: 0, y: 0, duration: 1.3, stagger: 0.045, ease: 'expo.out',
            scrollTrigger: { trigger: word, start: 'top 85%', once: true },
        });
        gsap.from(q(`.${styles.fade}`), {
            y: 30, autoAlpha: 0, duration: 1, stagger: 0.1, ease: 'power3.out',
            scrollTrigger: { trigger: q(`.${styles.actions}`)[0], start: 'top 92%', once: true },
        });

        // the colour inside the letters: a slow drift, plus a lean toward the cursor
        const fine = window.matchMedia('(pointer: fine)').matches;
        const lean = { x: 0, y: 0, tx: 0, ty: 0 };
        let clock = 0, last = 0, raf = 0, visible = false;
        const frame = (now) => {
            raf = 0;
            const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
            last = now;
            clock += dt;
            const e = 1 - Math.exp(-dt / 0.25);
            lean.x += (lean.tx - lean.x) * e;
            lean.y += (lean.ty - lean.y) * e;
            const w = word.offsetWidth, h = word.offsetHeight;
            const mx = (-0.2 + 0.12 * Math.sin(clock * 0.23) + lean.x * 0.08) * w;
            const my = (-0.3 + 0.12 * Math.cos(clock * 0.31) + lean.y * 0.1) * h;
            word.style.setProperty('--mh-mx', `${mx.toFixed(1)}px`);
            word.style.setProperty('--mh-my', `${my.toFixed(1)}px`);
            if (visible) raf = requestAnimationFrame(frame);
        };
        const io = new IntersectionObserver(([entry]) => {
            visible = entry.isIntersecting;
            if (visible && !raf) { last = 0; raf = requestAnimationFrame(frame); }
        });
        io.observe(word);

        const el = root.current;
        const cleanups = [() => { cancelAnimationFrame(raf); io.disconnect(); ro.disconnect(); }];
        if (fine) {
            const lifts = letters.map((l) => gsap.quickTo(l, 'y', { duration: 0.5, ease: 'power3' }));
            const onMove = (ev) => {
                const r = word.getBoundingClientRect();
                lean.tx = gsap.utils.clamp(-1, 1, ((ev.clientX - r.left) / r.width) * 2 - 1);
                lean.ty = gsap.utils.clamp(-1, 1, ((ev.clientY - r.top) / r.height) * 2 - 1);
                letters.forEach((l, i) => {
                    const b = l.getBoundingClientRect();
                    const d = Math.hypot(ev.clientX - (b.left + b.width / 2), ev.clientY - (b.top + b.height / 2));
                    lifts[i](-Math.max(0, 1 - d / 260) * b.height * 0.14);
                });
            };
            const onLeave = () => {
                lean.tx = 0;
                lean.ty = 0;
                letters.forEach((l, i) => lifts[i](0));
            };
            el.addEventListener('mousemove', onMove);
            el.addEventListener('mouseleave', onLeave);
            cleanups.push(() => {
                el.removeEventListener('mousemove', onMove);
                el.removeEventListener('mouseleave', onLeave);
            });
        }
        return () => cleanups.forEach((f) => f());
    }, { scope: root });

    return (
        <section ref={root} id="lets-talk" className={styles.finale} data-chapter="Let’s talk">
            <div className={styles.blobs} aria-hidden="true"><span /><span /><span /></div>

            <span className={styles.label}>Got an idea worth building?</span>

            <h2 className={styles.word} aria-label="Let's talk">
                {WORD.split('').map((c, i) => (
                    <span key={i} className={styles.mask} aria-hidden="true">
                        <span className={styles.ch}>{c === ' ' ? ' ' : c}</span>
                    </span>
                ))}
            </h2>

            <div className={styles.actions}>
                <Magnetic strength={0.2} className={styles.fade}>
                    <a href={`mailto:${CONTACT.email}`} className={styles.email}>{CONTACT.email}</a>
                </Magnetic>
                <div className={`${styles.buttons} ${styles.fade}`}>
                    <Tilt3D strength={0.3}>
                        <Link href={BRIEF_HREF} className={`${styles.primary} tilt-face`}>
                            <span className="tilt-glare" aria-hidden="true" />
                            <span className="roll tilt-label"><span>Start a project</span><span aria-hidden="true">Start a project</span></span>
                            <span className="tilt-arrow" aria-hidden="true">→</span>
                        </Link>
                    </Tilt3D>
                    <a href={CONTACT.whatsapp} target="_blank" rel="noopener noreferrer" className={styles.whatsapp}>
                        <span className={styles.waDot} aria-hidden="true" />
                        <span className="roll"><span>WhatsApp us</span><span aria-hidden="true">WhatsApp us</span></span>
                    </a>
                    <a href={CONTACT.tel} className={styles.phone}>{CONTACT.phone}</a>
                </div>
            </div>
        </section>
    );
}
