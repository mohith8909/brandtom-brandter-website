'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import styles from './GlassStory.module.css';
import ThoughtStory from '../ThoughtStory/ThoughtStory';
import { createStepper } from './stepper';
import { gsap, ScrollTrigger, prefersReducedMotion, whenIntroDone } from '../Motion/gsap';

/*
 * "Glass Mind": the logo story in 3D glass, scrubbed by scroll (scene.js draws it).
 * Captions run on a paused GSAP timeline that follows the scene's eased story time, so
 * words and glass always move together. Visitors without WebGL2, or with reduced motion,
 * get the lighter SVG version (ThoughtStory).
 */

// Which version of the story plays: the filmed one (a scroll-driven film, filmPlayer.js)
// or the live 3D glass (scene.js). Both take the same calls and share the captions below.
const FILM = true;

const T_END = 12;
const STEPS = [
    { at: 0, n: '01', name: 'The Spark', line: 'Every idea starts with a SPARK.', sub: 'Bring us yours, however small it looks.', pos: 'mid' },
    { at: 1.45, n: '02', name: 'Ideas', line: 'We test it a hundred ways.', sub: 'Research, workshops and every what-if worth asking.', pos: 'high' },
    { at: 3.6, n: '03', name: 'Strategy', line: 'Then find the one that wins.', sub: 'One clear position. One audience. One big idea.', pos: 'low' },
    { at: 5.3, n: '04', name: 'Craft', line: 'And make it impossible to ignore.', sub: 'Films, design, content and campaigns that stop the scroll.', pos: 'mid', out: 6.85 },
    { at: 7.75, n: '05', name: 'Recall', line: 'Until it lives in people’s minds.', sub: 'Seen once. Remembered everywhere.', pos: 'high' },
    { at: 10.2, n: '06', name: 'Impact', line: 'From thoughts to impact.', sub: 'Recall, reach and real growth. Your SPARK could be next.', pos: 'mid', cta: true, type: true },
];
// the resting frame of each part: its caption fully in and its scene settled
const STOPS = [0.95, 2.9, 4.75, 6.45, 9.4, 11.0];
// held frames the scroll slows down at (the parts, plus the start and the end)
const HOLDS = [0, ...STOPS, T_END];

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
    const skipRef = useRef(null);

    useEffect(() => {
        if (prefersReducedMotion() || (!FILM && !hasWebGL2())) { setLite(true); return; } // (the film needs no 3D support)
        const el = root.current;
        let scene = null, dead = false, st = null, vis = null, near = null, cancelCalib = null;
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
                // a step can leave early, e.g. before the fly-through; otherwise it is gone just
                // as the next one arrives, so two captions never show at once
                const out = STEPS[i].out ?? next.at - 0.45;
                tl.to(words, { yPercent: -110, duration: 0.3, stagger: 0.02, ease: 'power2.in' }, out);
                tl.to(bits, { autoAlpha: 0, duration: 0.25 }, out);
                tl.set(s, { autoAlpha: 0 }, Math.max(out + 0.35, next.at));
            }
        });
        // widescreen bars slide in for the dive and the head build
        // (the 3D version's own effects: the film has its cuts and light built in)
        const bars = q(`.${styles.letterbox}`);
        gsap.set(bars, { scaleY: 0 });
        if (!FILM) {
            tl.to(bars, { scaleY: 1, duration: 0.55, ease: 'power2.inOut' }, 6.8);
            tl.to(bars, { scaleY: 0, duration: 0.6, ease: 'power2.inOut' }, 9.85);
        }
        // a flash of light as the camera passes through the work screen, covering the cut to the head
        const flash = q(`.${styles.flash}`);
        gsap.set(flash, { autoAlpha: 0 });
        if (!FILM) {
            tl.to(flash, { autoAlpha: 0.9, duration: 0.12, ease: 'power2.in' }, 7.45);
            tl.to(flash, { autoAlpha: 0, duration: 0.4, ease: 'power2.out' }, 7.6);
        }
        // 2. the last frame settles into the page's ink, so the next section follows without a seam
        const endFade = q(`.${styles.endFade}`);
        gsap.set(endFade, { autoAlpha: 0 });
        tl.to(endFade, { autoAlpha: 1, duration: 0.7, ease: 'none' }, 11.2);
        // 3. the progress bar steps back (but stays usable) while the widescreen bars are in
        if (!FILM) {
            tl.to(q(`.${styles.bar}`), { opacity: 0.4, duration: 0.3 }, 6.75);
            tl.to(q(`.${styles.bar}`), { opacity: 1, duration: 0.3 }, 10.1);
        }
        tl.to({}, { duration: 0.01 }, T_END);

        let cine = false;
        const setCine = (on) => {
            if (on === cine) return;
            cine = on;
            document.documentElement.classList.toggle('cinema', on);
        };
        // the dot of the part on screen lights up
        const dots = q(`.${styles.dot}`);
        let lit = -1;
        const light = (T) => {
            let i = -1;
            STOPS.forEach((t, k) => { if (T >= t - 0.6) i = k; });
            if (i === lit) return;
            lit = i;
            dots.forEach((d, k) => { d.classList.toggle(styles.dotOn, k <= i); d.toggleAttribute('aria-current', k === i); });
        };
        const onFrame = (T) => {
            tl.time(T, false);
            light(T);
            setCine(!FILM && T > 6.8 && T < 10.1 && !!st?.isActive);
            gsap.set(bar, { scaleX: T / T_END });
        };

        // the pin is created right away (in page order), so sections below measure it correctly;
        // the scene joins when its code has loaded
        st = ScrollTrigger.create({
            trigger: el,
            start: 'top top',
            // (the film is scrubbed freely, so it gets a longer run of scroll than the 3D story)
            end: () => `+=${window.innerHeight * (FILM ? 6 : (window.innerWidth < window.innerHeight ? 4.2 : 4.8))}`,
            pin: true,
            refreshPriority: 1,
            // while the story holds the screen, the floating buttons step aside (see their CSS)
            onToggle: (self) => document.documentElement.classList.toggle('story-pinned', self.isActive),
            onUpdate: (self) => scene?.setTarget(warp(self.progress), self.getVelocity()),
            onRefresh: (self) => scene?.setTarget(warp(self.progress)),
        });
        // A resize (or turning a phone) changes the story's length in pixels: keep the visitor
        // at the same point of the story rather than at the same pixel
        let kept = null;
        const onRefreshInit = () => { kept = st?.isActive ? st.progress : null; };
        const onRefreshed = () => {
            if (kept == null || !st) return;
            const y = st.start + kept * (st.end - st.start);
            kept = null;
            const lenis = window.__lenis;
            if (lenis) lenis.scrollTo(y, { immediate: true, force: true });
            else window.scrollTo(0, y);
        };
        ScrollTrigger.addEventListener('refreshInit', onRefreshInit);
        ScrollTrigger.addEventListener('refresh', onRefreshed);
        // 3D: one scroll moves one part. Film: the scroll scrubs it freely (slowing at each
        // part), and the dots glide to a part's resting frame.
        const stepper = FILM ? null : createStepper({ st, stops: STOPS, tEnd: T_END });
        const goTo = (i) => {
            if (stepper) { stepper.go(i); return; }
            const y = st.start + (STOPS[i] / T_END) * (st.end - st.start);
            const lenis = window.__lenis;
            if (lenis) lenis.scrollTo(y, { duration: 1.6 });
            else window.scrollTo({ top: y, behavior: 'smooth' });
        };
        const onDot = (e) => {
            const b = e.target.closest(`.${styles.dot}`);
            if (b) goTo(Number(b.dataset.i));
        };
        el.addEventListener('click', onDot);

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

        // "Skip story": straight to the section after it, with the scene at its last frame
        // (so nothing replays on the way), and keyboard focus moves there too
        skipRef.current = () => {
            const wrap = el.parentElement.parentElement; // pinWrap > pin spacer > section
            const next = wrap.nextElementSibling;
            const lenis = window.__lenis;
            scene?.jump(T_END);
            const y = wrap.getBoundingClientRect().bottom + (lenis?.scroll ?? window.scrollY);
            if (lenis) lenis.scrollTo(y, { immediate: true, force: true });
            else window.scrollTo(0, y);
            if (next) {
                if (!next.hasAttribute('tabindex')) next.setAttribute('tabindex', '-1');
                next.focus({ preventScroll: true });
            }
        };

        // Phones can take the 3D drawing away (switching apps, low memory). Rather than leave
        // a frozen black panel, swap in the light 2D version of the story, keeping the visitor
        // where they were on the page.
        const fallBack = () => {
            if (dead) return;
            const wasPinned = st?.isActive;
            teardown();
            setLite(true);
            requestAnimationFrame(() => {
                ScrollTrigger.refresh();
                if (wasPinned) document.getElementById('story')?.scrollIntoView({ block: 'start' });
            });
        };
        const onLost = (e) => { e.preventDefault(); fallBack(); };
        canvas.current.addEventListener('webglcontextlost', onLost);

        (FILM ? import('./filmPlayer') : import('./scene')).then((mod) => {
            if (dead) return;
            try {
                // the film draws on GSAP's ticker, right after the smooth scroll moves the page
                scene = FILM ? mod.createFilmPlayer(canvas.current, { onFrame, ticker: gsap.ticker }) : mod.createScene(canvas.current, { onFrame });
            } catch {
                fallBack();
                return;
            }
            el.classList.add(styles.ready);
            // for checking frames while developing (or on a build, with localStorage storyDebug = 1)
            let debug = process.env.NODE_ENV !== 'production';
            try { debug ||= localStorage.getItem('storyDebug') === '1'; } catch {}
            if (debug) window.__glassScene = scene;
            scene.jump(warp(st.progress));
            // draw only while some of the story is on screen. Worked out from the scroll position,
            // like the story itself (the browser's own visibility reports could arrive stale and
            // leave the story frozen on its first frame)
            vis = ScrollTrigger.create({
                trigger: el.parentElement,
                start: 'top bottom',
                end: 'bottom top',
                onToggle: (self) => { seen = self.isActive; syncActive(); },
                // where the story's top edge is on screen (the film fades it into the section above)
                onUpdate: (self) => scene?.setEdge?.(st.start - self.scroll()),
                onRefresh: (self) => scene?.setEdge?.(st.start - self.scroll()),
            });
            scene.setEdge?.(st.start - vis.scroll());
            seen = vis.isActive;
            syncActive();
            if (FILM) {
                // the film's frames load once the intro is over and the page is idle, so they are
                // in by the time the visitor reaches the story (the live host is slow to answer
                // each request); at the latest they start when the visitor heads for the story
                cancelCalib = whenIntroDone(() => {
                    const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 300));
                    idle(() => { if (!dead) scene.calibrate(); }, { timeout: 2500 });
                });
                near = ScrollTrigger.create({
                    trigger: el.parentElement,
                    start: 'top 85%',
                    end: 'bottom top',
                    onToggle: (self) => { if (self.isActive) scene.calibrate(); },
                });
                if (near.isActive) scene.calibrate();
            } else {
                // once the intro is over and the page is idle, find the right quality level
                cancelCalib = whenIntroDone(() => {
                    const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 300));
                    idle(() => { if (!dead) scene.calibrate(); }, { timeout: 2500 });
                });
            }
        });

        const onResize = () => scene?.resize();
        window.addEventListener('resize', onResize);
        const cv = canvas.current;
        function teardown() {
            if (dead) return;
            dead = true;
            skipRef.current = null;
            cv.removeEventListener('webglcontextlost', onLost);
            document.documentElement.classList.remove('story-pinned');
            window.removeEventListener('resize', onResize);
            vis?.kill();
            near?.kill();
            cancelCalib?.();
            el.removeEventListener('click', onDot);
            stepper?.destroy();
            ScrollTrigger.removeEventListener('refreshInit', onRefreshInit);
            ScrollTrigger.removeEventListener('refresh', onRefreshed);
            st?.kill();
            exit.scrollTrigger?.kill();
            exit.kill();
            tl.kill();
            document.documentElement.classList.remove('cinema');
            scene?.dispose();
        }
        return teardown;
    }, []);

    if (lite) return <ThoughtStory />;

    return (
        <div className={styles.pinWrap}>
            <section ref={root} className={styles.story} id="story" data-chapter="Our Story" aria-labelledby="glass-story-h">
                <h2 id="glass-story-h" className={styles.srOnly}>How one idea becomes a brand</h2>
                <canvas ref={canvas} className={`${styles.canvas} ${FILM ? styles.filmCanvas : ''}`} aria-hidden="true" />
                {FILM && <span className={styles.scrim} aria-hidden="true" />}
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

                <nav className={styles.bar} aria-label="Story parts">
                    <span className={styles.barFill} aria-hidden="true" />
                    {STEPS.map((s, i) => (
                        <button key={s.n} type="button" data-i={i} className={styles.dot}
                            style={{ left: `${(STOPS[i] / T_END) * 100}%` }} aria-label={`Part ${s.n}: ${s.name}`}>
                            <span className={styles.dotLabel} aria-hidden="true">{s.name}</span>
                        </button>
                    ))}
                </nav>
                <button type="button" className={styles.skip} onClick={() => skipRef.current?.()}>
                    Skip story <span aria-hidden="true">↓</span>
                </button>
            </section>
        </div>
    );
}
