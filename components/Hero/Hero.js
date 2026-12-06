'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import styles from './Hero.module.css';
import KineticWords from './KineticWords';
import HeroGlass from './HeroGlass';
import Tilt3D from '../Motion/Tilt3D';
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
            el.style.setProperty('--ink', layers.length ? layers.join(',') : 'none');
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
    // the copy is drawn by CSS (::after) from data-text, so the heading's text is not doubled for search engines
    return <span ref={ref} className={styles.ink} data-text={text} aria-hidden="true" />;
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
        let buildSeed = () => {};
        const cancel = whenIntroDone(() => {
            gsap.timeline()
                .to(lines, { y: 0, yPercent: 0, duration: 1.4, stagger: 0.12, ease: 'expo.out' })
                .to(fades, { autoAlpha: 1, y: 0, duration: 1, stagger: 0.08, ease: 'power3.out' }, 0.35)
                .call(() => buildSeed()); // the headline has settled: now the full stop can be measured
        });

        // Hero exit: as the hero scrolls away the two headline lines split apart and lift,
        // the words sink, and the water darkens and blurs as if going under the next section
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
            // (no blur here: blurring the full-screen water every frame made scrolling stutter)
            .to(q(`.${styles.glass}`), { scale: 1.12 }, 0)
            .fromTo(q(`.${styles.sink}`), { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.55 }, 0);

        // Hand-off to the story below: the full stop of "to Impact." lights up, turns into a
        // coral hexagon and drifts to where the story's first thought will drop in
        const seed = q(`.${styles.seed}`)[0];
        let seedTl = null;
        buildSeed = () => {
            const stop = q(`.${styles.stop}`)[0];
            const base = q(`.${styles.baseMark}`)[0];
            if (!seed || !stop || !base) return;
            const SIZE = 90; // the seed's drawn width at scale 1, in px
            const period = () => {
                const r = stop.getBoundingClientRect(), b = base.getBoundingClientRect(), h = root.current.getBoundingClientRect();
                // the full stop's dot sits on the baseline and is about half the glyph's advance wide
                const d = r.width * 0.5;
                return { x: r.left - h.left + r.width * 0.46, y: b.top - h.top - d / 2, d };
            };
            const wide = () => window.innerWidth >= window.innerHeight;
            seedTl = gsap.timeline({
                defaults: { ease: 'none' },
                scrollTrigger: { trigger: root.current, start: 'top top', end: 'bottom top', scrub: 0.5, invalidateOnRefresh: true },
            })
                .fromTo(seed, {
                    x: () => period().x, y: () => period().y, scale: () => period().d / SIZE, rotate: 0, autoAlpha: 0,
                }, { autoAlpha: 1, duration: 0.08 }, 0)
                .to(stop, { autoAlpha: 0, duration: 0.02 }, 0.06) // the real full stop steps aside
                // keep pace with the second headline line, which slides right by 16% of its width
                .to(seed, { x: () => period().x + lineB.offsetWidth * 0.016, duration: 0.1 }, 0)
                .to(seed, { scale: () => (wide() ? 1 : 0.8), rotate: 0, duration: 0.42, ease: 'power2.inOut' }, 0.1)
                .to(seed, { x: () => window.innerWidth * (wide() ? 0.69 : 0.5), duration: 0.8, ease: 'power1.inOut' }, 0.1)
                .fromTo(q(`.${styles.seedHex}`), { scale: 0, rotate: -60 }, { scale: 1, rotate: 0, duration: 0.3, ease: 'back.out(1.6)' }, 0.18)
                .to(q(`.${styles.seedDot}`), { autoAlpha: 0, duration: 0.15 }, 0.3)
                // rise with the headline, which lifts by 22% of the text block over the first 0.7
                .to(seed, { y: () => period().y - q(`.${styles.content}`)[0].offsetHeight * 0.22, duration: 0.7 }, 0);
        };

        return () => { cancel(); seedTl?.scrollTrigger?.kill(); seedTl?.kill(); };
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

            {/* the full stop that becomes the story's first thought */}
            <span className={styles.seed} aria-hidden="true">
                <span className={styles.seedDot} />
                <span className={styles.seedHex} />
            </span>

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
                                {l.spectrum ? (
                                    <>
                                        {l.text.slice(0, -1)}
                                        {/* the full stop is its own element so it can hand over to the seed;
                                            the empty mark below sits exactly on the text baseline */}
                                        <span className={styles.stop}>.<span className={styles.baseMark} /></span>
                                        <RippleInk text={l.text} />
                                    </>
                                ) : l.text}
                            </span>
                            {/* the lines are blocks visually; this space keeps "Thoughts to" as two words for search engines and screen readers */}
                            {i < LINES.length - 1 && ' '}
                        </span>
                    ))}
                </h1>

                {/* the falling words pile up below this row (KineticWords measures it) */}
                <div className={styles.row} data-pile-ceiling>
                    <p className={`${styles.subtitle} ${styles.fadeUp}`}>
                        A full-spectrum marketing agency from Chennai. Strategy, stories and campaigns,
                        built to collide with culture and leave a mark.
                    </p>

                    <div className={`${styles.ctas} ${styles.fadeUp}`}>
                        <Tilt3D strength={0.3}>
                            <Link href={BRIEF_HREF} className={`${styles.ctaPrimary} tilt-face`}>
                                <span className="tilt-glare" aria-hidden="true" />
                                <span className="roll tilt-label"><span>Start a project</span><span aria-hidden="true">Start a project</span></span>
                                <span className={`${styles.ctaArrow} tilt-arrow`} aria-hidden="true">→</span>
                            </Link>
                        </Tilt3D>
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
