'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import styles from './Hero.module.css';
import KineticWords from './KineticWords';
import HeroGlass from './HeroGlass';
import Magnetic from '../Motion/Magnetic';
import { gsap, useGSAP, prefersReducedMotion, whenIntroDone } from '../Motion/gsap';
import { BRIEF_HREF } from '../site';

const LINES = [
    { text: 'From Thoughts' },
    { text: 'to Impact.', spectrum: true },
];

function ChennaiClock() {
    const [time, setTime] = useState('');
    useEffect(() => {
        const fmt = new Intl.DateTimeFormat('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' });
        const tick = () => setTime(fmt.format(new Date()));
        tick();
        const id = setInterval(tick, 15000);
        return () => clearInterval(id);
    }, []);
    return <span suppressHydrationWarning>Chennai {time || '--:--'} IST</span>;
}

/*
 * "to Impact." changes colour where the water's ripples pass under it.
 * HeroGlass announces each ripple (where it started, how fast it spreads); this draws
 * the same ring as a band of colour clipped to the letters, on a copy of the text laid
 * exactly over the original, so the real heading stays plain text.
 */
function RippleInk({ text }) {
    const ref = useRef(null);
    useEffect(() => {
        const el = ref.current;
        if (!el) return undefined;
        let rings = [], raf = 0;
        const paint = () => {
            raf = 0;
            const now = performance.now();
            const box = el.getBoundingClientRect();
            const top = box.top + window.scrollY;
            const far = Math.hypot(box.width, box.height);
            const layers = [];
            rings = rings.filter((r) => {
                const age = (now - r.at) / 1000;
                const R = r.r0 + r.speed * age;
                const a = Math.min(1, r.strength) * Math.exp(-age / 1.3);
                const x = r.x - box.left, y = r.y - top;
                // gone once it fades, or once the ring is wider than the whole word away
                const d = Math.hypot(Math.max(0, Math.abs(x - box.width / 2) - box.width / 2), Math.max(0, Math.abs(y - box.height / 2) - box.height / 2));
                if (a < 0.03 || R - 6 * 40 > d + far) return false;
                if (R + 40 < d) return true;   // still on its way
                const w = 7 + r.r0 * 0.12 + age * 16;
                const c = (rgb, k) => `rgba(${rgb},${(a * k).toFixed(3)})`;
                const px = (v) => `${v.toFixed(1)}px`;
                // crest: a narrow band of the spectrum with a bright centre; a fainter second ring trails it
                layers.push(`radial-gradient(circle at ${px(x)} ${px(y)}, transparent ${px(R - 5.5 * w)}, ${c('174,42,115', 0.45)} ${px(R - 4.3 * w)}, transparent ${px(R - 3 * w)}, ${c('0,163,234', 0.9)} ${px(R - 1.4 * w)}, ${c('255,255,255', 0.95)} ${px(R - 0.3 * w)}, ${c('143,215,58', 0.95)} ${px(R + 0.5 * w)}, ${c('255,51,37', 0.8)} ${px(R + 1.3 * w)}, transparent ${px(R + 2 * w)})`);
                return true;
            });
            el.style.backgroundImage = layers.length ? layers.join(',') : 'none';
            if (rings.length) raf = requestAnimationFrame(paint);
        };
        const onRipple = (e) => {
            if (rings.length >= 10) rings.shift();
            rings.push(e.detail);
            if (!raf) raf = requestAnimationFrame(paint);
        };
        window.addEventListener('bb:ripple', onRipple);
        return () => { window.removeEventListener('bb:ripple', onRipple); cancelAnimationFrame(raf); };
    }, []);
    return <span ref={ref} className={styles.ink} aria-hidden="true">{text}</span>;
}

export default function Hero() {
    const root = useRef(null);

    useGSAP(() => {
        const q = gsap.utils.selector(root);
        const lines = q(`.${styles.lineInner}`);
        const fades = q(`.${styles.fadeUp}`);

        if (prefersReducedMotion()) {
            gsap.set(lines, { y: 0, yPercent: 0 });
            return;
        }

        gsap.set(fades, { autoAlpha: 0, y: 24 });
        const cancel = whenIntroDone(() => {
            gsap.timeline()
                .to(lines, { y: 0, yPercent: 0, duration: 1.4, stagger: 0.12, ease: 'expo.out' })
                .to(fades, { autoAlpha: 1, y: 0, duration: 1, stagger: 0.08, ease: 'power3.out' }, 0.35);
        });

        // Hero exit: as the hero scrolls away the two headline lines split apart and lift,
        // the words sink, and the water darkens and blurs as if going under the next section
        const roomy = window.matchMedia('(min-width: 900px) and (pointer: fine)').matches;
        const [lineA, lineB] = q(`.${styles.titleLine}`);
        gsap.timeline({
            // timeline runs 0 -> 1 over the hero's height
            defaults: { ease: 'none', duration: 1 },
            scrollTrigger: { trigger: root.current, start: 'top top', end: 'bottom top', scrub: 0.5 },
        })
            .to(lineA, { xPercent: -16 }, 0)
            .to(lineB, { xPercent: 16 }, 0)
            .to(q(`.${styles.content}`), { yPercent: -22, duration: 0.7 }, 0)
            .to(q(`.${styles.content}`), { autoAlpha: 0, duration: 0.4 }, 0.25)
            .to(q(`.${styles.stageWrap}`), { yPercent: 14, autoAlpha: 0.15, duration: 0.8 }, 0)
            .to(q(`.${styles.glass}`), { scale: 1.12, ...(roomy ? { filter: 'blur(6px)' } : {}) }, 0)
            .fromTo(q(`.${styles.sink}`), { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.55 }, 0);

        return cancel;
    }, { scope: root });

    return (
        <section ref={root} className={styles.hero} id="home" data-chapter="Home">
            <div className={styles.glow} aria-hidden="true" />
            {/* liquid glass over the lights; follows the cursor and ripples */}
            <HeroGlass className={styles.glass} />

            {/* The physical word pile sits behind the text and fills the hero */}
            <div className={styles.stageWrap}>
                <KineticWords scrollTarget={root} />
            </div>

            {/* darkens over the water as the hero scrolls away */}
            <div className={styles.sink} aria-hidden="true" />

            <div className={styles.content}>
                <div className={`${styles.chips} ${styles.fadeUp}`}>
                    <span className={styles.chip}><span className={styles.chipHex} />DPIIT Recognised Startup</span>
                    <span className={styles.chip}><ChennaiClock /></span>
                    <span className={`${styles.chip} ${styles.chipLive}`}><span className={styles.liveDot} />Open for projects</span>
                </div>

                <h1 className={styles.title}>
                    {LINES.map((l, i) => (
                        <span key={l.text} className={styles.titleLine}>
                            <span className={`${styles.lineInner} ${l.spectrum ? styles.spectrum : ''}`}>
                                {l.text}
                                {l.spectrum && <RippleInk text={l.text} />}
                            </span>
                            {/* the lines are blocks visually; this space keeps "Thoughts to" as two words for search engines and screen readers */}
                            {i < LINES.length - 1 && ' '}
                        </span>
                    ))}
                </h1>

                <div className={styles.row}>
                    <p className={`${styles.subtitle} ${styles.fadeUp}`}>
                        A full-spectrum marketing agency from Chennai. Strategy, stories and campaigns,
                        built to collide with culture and leave a mark.
                    </p>

                    <div className={`${styles.ctas} ${styles.fadeUp}`}>
                        <Magnetic strength={0.3}>
                            <Link href={BRIEF_HREF} className={styles.ctaPrimary}>
                                <span className="roll"><span>Start a project</span><span aria-hidden="true">Start a project</span></span>
                                <span className={styles.ctaArrow} aria-hidden="true">→</span>
                            </Link>
                        </Magnetic>
                        <Link href="/services" className={styles.ctaGhost}>
                            <span className="roll"><span>Explore services</span><span aria-hidden="true">Explore services</span></span>
                        </Link>
                        <span className={styles.hint} aria-hidden="true">↓ Grab a word and throw it</span>
                    </div>
                </div>
            </div>

        </section>
    );
}
