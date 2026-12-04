'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import styles from './GlassStory.module.css';
import ThoughtStory from '../ThoughtStory/ThoughtStory';
import { gsap, ScrollTrigger, prefersReducedMotion, whenIntroDone } from '../Motion/gsap';

/*
 * "Glass Mind": the logo story in 3D glass, scrubbed by scroll (scene.js draws it).
 * Captions run on a paused GSAP timeline that follows the scene's eased story time, so
 * words and glass always move together. Visitors without WebGL2, or with reduced motion,
 * get the lighter SVG version (ThoughtStory).
 */

const T_END = 12;
const STEPS = [
    { at: 0, n: '01', name: 'The Thought', line: 'Every brand begins as one thought.', sub: 'Small, fragile, and full of potential.', pos: 'mid' },
    { at: 1.45, n: '02', name: 'Ideation', line: 'We let it multiply.', sub: 'Workshops, insight and a hundred what-ifs.', pos: 'high' },
    { at: 3.6, n: '03', name: 'Strategy', line: 'Then we give it shape.', sub: 'Positioning, audience and one big idea.', pos: 'low' },
    { at: 5.3, n: '04', name: 'Craft', line: 'We make it real.', sub: 'Ad films, design, social, packaging, influencers and events.', pos: 'mid', out: 6.85 },
    { at: 7.75, n: '05', name: 'The Brand', line: 'Until it has a mind of its own.', sub: 'Every piece in its place.', pos: 'high' },
    { at: 10.2, n: '06', name: 'Impact', line: 'From thoughts to impact.', sub: 'Your thought could be next.', pos: 'mid', cta: true, type: true },
];
// held frames the scroll settles on
const HOLDS = [0, 0.95, 3.3, 4.85, 6.75, 9.4, T_END];

// Speed ramps: between two held frames the story moves fast in the middle and slows almost
// to a stop near each hold, like slow motion. Holds stay where they are, so snapping still works.
const warp = (progress) => {
    const u = Math.max(0, Math.min(1, progress)) * T_END;
    for (let i = 0; i < HOLDS.length - 1; i++) {
        const a = HOLDS[i], b = HOLDS[i + 1];
        if (u <= b) {
            const x = (u - a) / (b - a);
            const e = x < 0.5 ? 2 * x * x : 1 - 2 * (1 - x) * (1 - x);
            return a + (b - a) * (x + 0.6 * (e - x));
        }
    }
    return T_END;
};

const hasWebGL2 = () => {
    try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; }
};

export default function GlassStory() {
    const [lite, setLite] = useState(false);
    const root = useRef(null);
    const canvas = useRef(null);

    useEffect(() => {
        if (prefersReducedMotion() || !hasWebGL2()) { setLite(true); return; }
        const el = root.current;
        let scene = null, dead = false, st = null, io = null, cancelCalib = null;
        // draw only while the story is on screen and its canvas hasn't faded out below
        let seen = false, gone = false;
        const syncActive = () => scene?.setActive(seen && !gone);
        const q = gsap.utils.selector(el);
        const bar = q(`.${styles.barFill}`)[0];

        // captions on a timeline measured in story time
        const tl = gsap.timeline({ paused: true });
        const steps = q(`.${styles.step}`);
        steps.forEach((s, i) => {
            const words = s.querySelectorAll(`.${styles.word}, .${styles.char}`);
            const bits = s.querySelectorAll(`.${styles.fade}`);
            const at = STEPS[i].at;
            gsap.set(s, { autoAlpha: i === 0 ? 1 : 0 });
            if (i > 0) {
                tl.set(s, { autoAlpha: 1 }, at);
                if (STEPS[i].type) // the end title types itself out
                    tl.fromTo(words, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.01, stagger: 0.028, ease: 'none' }, at);
                else
                    tl.fromTo(words, { yPercent: 110, rotate: 4 }, { yPercent: 0, rotate: 0, duration: 0.45, stagger: 0.04, ease: 'power3.out' }, at);
                tl.fromTo(bits, { autoAlpha: 0, y: 16 }, { autoAlpha: 1, y: 0, duration: 0.4, stagger: 0.06, ease: 'power2.out' }, at + 0.15);
            }
            const next = STEPS[i + 1];
            if (next) {
                const out = STEPS[i].out ?? next.at - 0.32; // a step can leave early, e.g. before the fly-through
                tl.to(words, { yPercent: -110, duration: 0.3, stagger: 0.02, ease: 'power2.in' }, out);
                tl.to(bits, { autoAlpha: 0, duration: 0.25 }, out);
                tl.set(s, { autoAlpha: 0 }, Math.max(out + 0.35, next.at));
            }
        });
        // widescreen bars slide in for the dive and the head build
        const bars = q(`.${styles.letterbox}`);
        gsap.set(bars, { scaleY: 0 });
        tl.to(bars, { scaleY: 1, duration: 0.55, ease: 'power2.inOut' }, 6.8);
        tl.to(bars, { scaleY: 0, duration: 0.6, ease: 'power2.inOut' }, 9.85);
        // a flash of light as the camera passes through the work screen, covering the cut to the head
        const flash = q(`.${styles.flash}`);
        gsap.set(flash, { autoAlpha: 0 });
        tl.to(flash, { autoAlpha: 0.9, duration: 0.12, ease: 'power2.in' }, 7.45);
        tl.to(flash, { autoAlpha: 0, duration: 0.4, ease: 'power2.out' }, 7.6);
        // 2. the last frame settles into the page's ink, so the next section follows without a seam
        const endFade = q(`.${styles.endFade}`);
        gsap.set(endFade, { autoAlpha: 0 });
        tl.to(endFade, { autoAlpha: 1, duration: 0.7, ease: 'none' }, 11.2);
        // 3. the progress bar steps back while the widescreen bars are in
        tl.to(q(`.${styles.bar}`), { autoAlpha: 0, duration: 0.3 }, 6.75);
        tl.to(q(`.${styles.bar}`), { autoAlpha: 1, duration: 0.3 }, 10.1);
        tl.to({}, { duration: 0.01 }, T_END);

        let cine = false;
        const setCine = (on) => {
            if (on === cine) return;
            cine = on;
            document.documentElement.classList.toggle('cinema', on);
        };
        const onFrame = (T) => {
            tl.time(T, false);
            setCine(T > 6.8 && T < 10.1 && !!st?.isActive);
            gsap.set(bar, { scaleX: T / T_END });
        };

        // the pin is created right away (in page order), so sections below measure it correctly;
        // the scene joins when its code has loaded
        st = ScrollTrigger.create({
            trigger: el,
            start: 'top top',
            end: () => `+=${window.innerHeight * (window.innerWidth < window.innerHeight ? 4.2 : 4.8)}`,
            pin: true,
            refreshPriority: 1,
            onUpdate: (self) => scene?.setTarget(warp(self.progress), self.getVelocity()),
            onRefresh: (self) => scene?.setTarget(warp(self.progress)),
            snap: {
                snapTo: HOLDS.map((h) => h / T_END),
                duration: { min: 0.35, max: 1.1 },
                delay: 0.18,
                ease: 'power2.inOut',
            },
        });

        const exit = gsap.timeline({
            scrollTrigger: {
                // the wrapper holds the pin's spacer, so its bottom reaching the screen's bottom
                // is the moment the pin lets go
                trigger: el.parentElement,
                start: 'bottom bottom',
                end: 'bottom 20%',
                scrub: 0.4,
                invalidateOnRefresh: true,
                onLeave: () => { gone = true; syncActive(); },
                onEnterBack: () => { gone = false; syncActive(); },
            },
        }).fromTo(canvas.current,
            // explicit start values: never record the canvas mid fade-in as its resting state
            { scale: 1, yPercent: 0, autoAlpha: 1 },
            { scale: 0.9, yPercent: -6, autoAlpha: 0, ease: 'power1.in', immediateRender: false }, 0);

        import('./scene').then(({ createScene }) => {
            if (dead) return;
            try {
                scene = createScene(canvas.current, { onFrame });
            } catch {
                st.kill();
                setLite(true);
                return;
            }
            el.classList.add(styles.ready);
            if (process.env.NODE_ENV !== 'production') window.__glassScene = scene; // for checking frames while developing
            scene.jump(warp(st.progress));
            // draw only while some of the story is on screen (the warm-up means no catch-up freeze)
            // (an edge merely touching the screen counts as "intersecting", so ask for real overlap)
            io = new IntersectionObserver(([en]) => { seen = en.intersectionRatio > 0; syncActive(); }, { threshold: [0, 0.01] });
            io.observe(el);
            // once the intro is over and the page is idle, find the right quality level
            cancelCalib = whenIntroDone(() => {
                const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 300));
                idle(() => { if (!dead) scene.calibrate(); }, { timeout: 2500 });
            });
        });

        const onResize = () => scene?.resize();
        window.addEventListener('resize', onResize);
        return () => {
            dead = true;
            window.removeEventListener('resize', onResize);
            io?.disconnect();
            cancelCalib?.();
            st?.kill();
            exit.scrollTrigger?.kill();
            exit.kill();
            tl.kill();
            document.documentElement.classList.remove('cinema');
            scene?.dispose();
        };
    }, []);

    if (lite) return <ThoughtStory />;

    return (
        <div className={styles.pinWrap}>
            <section ref={root} className={styles.story} data-chapter="Our Story" aria-labelledby="glass-story-h">
                <h2 id="glass-story-h" className={styles.srOnly}>How one thought becomes a brand</h2>
                <canvas ref={canvas} className={styles.canvas} aria-hidden="true" />
                <span className={`${styles.letterbox} ${styles.lbTop}`} aria-hidden="true" />
                <span className={`${styles.letterbox} ${styles.lbBottom}`} aria-hidden="true" />
                <span className={styles.flash} aria-hidden="true" />
                <span className={styles.endFade} aria-hidden="true" />

                <div className={styles.copy}>
                    {STEPS.map((s) => (
                        <div key={s.n} className={`${styles.step} ${styles[s.pos]}`}>
                            <div className={`${styles.meta} ${styles.fade}`}>
                                <span className={styles.num}>{s.n}</span>
                                <span className={styles.name}>{s.name}</span>
                            </div>
                            <p className={styles.line}>
                                {s.type
                                    ? <>
                                        <span className={styles.srOnly}>{s.line}</span>
                                        <span aria-hidden="true">{s.line.split('').map((ch, i) => <span key={i} className={styles.char}>{ch}</span>)}</span>
                                    </>
                                    : s.line.split(' ').map((w, i) => (
                                        <span key={i}><span className={styles.mask}><span className={styles.word}>{w}</span></span>{' '}</span>
                                    ))}
                            </p>
                            <p className={`${styles.sub} ${styles.fade}`}>{s.sub}</p>
                            {s.cta && (
                                <Link href="/contact-us" className={`${styles.cta} ${styles.fade}`}>
                                    Start your story <span aria-hidden="true">→</span>
                                </Link>
                            )}
                        </div>
                    ))}
                </div>

                <div className={styles.bar} aria-hidden="true">
                    <span className={styles.barFill} />
                    {STEPS.map((s) => (
                        <span key={s.n} className={styles.tick} style={{ left: `${(s.at / T_END) * 100}%` }} />
                    ))}
                </div>
            </section>
        </div>
    );
}
