'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import styles from './GlassStory.module.css';
import { createStepper } from './stepper';
import { gsap, ScrollTrigger, prefersReducedMotion, whenIntroDone } from '../Motion/gsap';
import { SERVICES, serviceHref } from '../site';

/*
 * The homepage story, scrubbed by scroll. Now drawn as flat motion graphics (morphScene.js):
 * one hexagon that keeps changing shape, from a spark to the logo. The earlier live 3D glass
 * version (scene.js) takes the same calls.
 * Captions run on a paused GSAP timeline that follows the scene's eased story time, so
 * words and glass always move together. Visitors without WebGL2, or with reduced motion,
 * get the same story as six still frames (StillStory, below).
 */

// Which version of the story plays: 'morph' (flat motion graphics, morphScene.js) or '3d'
// (live 3D glass, scene.js). Both take the same calls and share the captions below.
const MODE = 'morph';
const THREE = MODE === '3d';
const MORPH = MODE === 'morph';

// Craft's six panels and the cell in the middle are the real services, linked to their cards on
// the Services page (in the panels' order: phone, billboard, film, chat, video, poster, middle)
const CRAFT = [
    ['digital-marketing', 'Digital'], ['creative-campaigns', 'Campaigns'], ['content-production', 'Films'],
    ['content-copywriting', 'Content'], ['influencer-marketing', 'Influencers'], ['graphic-design', 'Design'],
    ['brand-strategy', 'Strategy'],
].map(([slug, short], k) => {
    const svc = SERVICES.find((x) => x.slug === slug) || {};
    return { slug, short, k, name: svc.name || short, blurb: svc.blurb, includes: svc.includes || [], color: svc.color };
});

// each panel's colour as drawn (morphScene's PETAL_COLORS, then the middle cell), for its tag
const PANEL_COLORS = ['#ae2a73', '#00a3ea', '#792784', '#8fd73a', '#3169c9', '#00a3ea', '#ff3325'];

const T_END = 12;
const STEPS = [
    { at: 0, n: '01', name: 'Spark', line: 'Every brand starts with one idea.', sub: 'Bring us yours, however small it looks.', pos: 'mid' },
    { at: 1.45, n: '02', name: 'Ideas', line: 'We look at it from every side.', sub: 'Research, workshops and every what-if worth asking.', pos: 'mid' },
    { at: 3.6, n: '03', name: 'Strategy', line: 'Then pick the one that wins.', sub: 'One clear position. One audience. One big idea.', pos: 'mid' },
    { at: 5.3, n: '04', name: 'Craft', line: 'And make it in every form.', sub: 'Each panel is a service we run end to end. Pick one to see it.', pos: 'mid', services: true },
    { at: 7.75, n: '05', name: 'Recall', line: 'Until people remember it.', sub: 'Seen once. Remembered everywhere.', pos: 'mid' },
    { at: 10.2, n: '06', name: 'Impact', line: 'From thoughts to impact.', sub: 'Recall, reach and real growth. Your idea could be next.', pos: 'mid', cta: true, type: true },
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
        if (prefersReducedMotion() || (THREE && !hasWebGL2())) { setLite(true); return; } // (only the 3D version needs WebGL)
        const el = root.current;
        let scene = null, dead = false, st = null, vis = null, cancelCalib = null, measureRef = null;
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
        const bars = q(`.${styles.letterbox}`);
        gsap.set(bars, { scaleY: 0 });
        if (THREE) {
            tl.to(bars, { scaleY: 1, duration: 0.55, ease: 'power2.inOut' }, 6.8);
            tl.to(bars, { scaleY: 0, duration: 0.6, ease: 'power2.inOut' }, 9.85);
        }
        // a flash of light as the camera passes through the work screen, covering the cut to the head
        const flash = q(`.${styles.flash}`);
        gsap.set(flash, { autoAlpha: 0 });
        if (THREE) {
            tl.to(flash, { autoAlpha: 0.9, duration: 0.12, ease: 'power2.in' }, 7.45);
            tl.to(flash, { autoAlpha: 0, duration: 0.4, ease: 'power2.out' }, 7.6);
        }
        // 2. the last frame settles into the page's ink, so the next section follows without a seam
        const endFade = q(`.${styles.endFade}`);
        gsap.set(endFade, { autoAlpha: 0 });
        if (!MORPH) tl.to(endFade, { autoAlpha: 1, duration: 0.7, ease: 'none' }, 11.2);
        // (motion graphics: ink floods back over the page colour at the end, so the words turn light)
        if (MORPH) tl.fromTo(el, { color: '#0A0A0F', '--story-bg': '#F4F1EC' }, { color: '#F4F1EC', '--story-bg': '#0A0A0F', duration: 0.4, ease: 'none' }, 11.4);
        // 3. the progress bar steps back (but stays usable) while the widescreen bars are in
        if (THREE) {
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
            // at the last part there is nothing left to skip (its own button leads on)
            skipEl?.classList.toggle(styles.skipGone, i === STEPS.length - 1);
        };
        const skipEl = q(`.${styles.skip}`)[0];
        // the service links follow Craft's panels (written only when something changed)
        const panelsEl = q(`.${styles.panels}`)[0];
        const panelLinks = q(`.${styles.panel}`);
        let lastShow = -1, lastSize = '';
        const placePanels = () => {
            if (!panelsEl || !scene?.panels) return;
            const { show, items } = scene.panels();
            const size = `${window.innerWidth}x${window.innerHeight}`;
            if (Math.abs(show - lastShow) < 0.005 && size === lastSize) return;
            lastShow = show; lastSize = size;
            panelsEl.style.visibility = show > 0.02 ? 'visible' : 'hidden';
            panelsEl.style.opacity = show;
            panelsEl.classList.toggle(styles.panelsOn, show > 0.6);
            panelLinks.forEach((a, k) => {
                const it = items[k];
                a.style.setProperty('--r', `${it.r}px`);
                a.style.width = `${it.r * 1.732}px`;
                a.style.height = `${it.r * 2}px`;
                a.style.transform = `translate(${it.x - it.r * 0.866}px, ${it.y - it.r}px)`;
            });
        };
        const panelOf = (e) => { const a = e.target.closest?.(`.${styles.panel}`); return a ? Number(a.dataset.k) : -1; };
        // hovering a panel lights it up and shows that service's details under the words
        const cards = q(`.${styles.svcCard}`);
        const showCard = (k) => cards.forEach((c) => c.classList.toggle(styles.svcOn, Number(c.dataset.k) === k));
        const onPanelOver = (e) => { if (e.pointerType === 'touch' || picked >= 0) return; const k = panelOf(e); scene?.setHover?.(k); showCard(k); };
        const onPanelOut = (e) => { if (e.pointerType === 'touch' || picked >= 0) return; if (!panelsEl?.contains(e.relatedTarget)) { scene?.setHover?.(-1); showCard(-1); } };
        // Touch screens have no hover: the first tap on a panel (or its tag) picks that service,
        // lighting its panel and showing it under the words; a second tap opens its page
        const chips = q(`.${styles.svcChip}`);
        const infos = q(`.${styles.svcInfoLine}`);
        const touchUI = window.matchMedia('(hover: none), (max-aspect-ratio: 1/1)');
        let picked = -1;
        const pick = (k) => {
            if (k === picked) return;
            picked = k;
            scene?.setHover?.(k);
            chips.forEach((c) => c.classList.toggle(styles.svcChipOn, Number(c.dataset.k) === k));
            infos.forEach((p) => p.classList.toggle(styles.svcInfoOn, Number(p.dataset.k) === k));
        };
        const onPanelTap = (e) => {
            if (!touchUI.matches) return;
            const k = panelOf(e);
            if (k >= 0 && k !== picked) { e.preventDefault(); pick(k); }
        };
        const onChipTap = (e) => {
            const c = e.target.closest?.(`.${styles.svcChip}`);
            if (!c) return;
            const k = Number(c.dataset.k);
            if (k === picked) panelLinks.find((a) => Number(a.dataset.k) === k)?.click();
            else pick(k);
        };
        const chipsEl = q(`.${styles.svcChips}`)[0];
        panelsEl?.addEventListener('click', onPanelTap);
        chipsEl?.addEventListener('click', onChipTap);
        panelsEl?.addEventListener('pointerover', onPanelOver);
        panelsEl?.addEventListener('pointerout', onPanelOut);
        panelsEl?.addEventListener('focusin', onPanelOver);
        panelsEl?.addEventListener('focusout', onPanelOut);

        const onFrame = (T) => {
            tl.time(T, false);
            if (MORPH) placePanels();
            if (picked >= 0 && (T < 5.6 || T > 7.0)) pick(-1);   // a pick lasts while Craft is on screen
            light(T);
            setCine(THREE && T > 6.8 && T < 10.1 && !!st?.isActive);
            gsap.set(bar, { scaleX: T / T_END });
        };

        // the pin is created right away (in page order), so sections below measure it correctly;
        // the scene joins when its code has loaded
        st = ScrollTrigger.create({
            trigger: el,
            start: 'top top',
            // (the motion graphics are scrubbed freely, so they get a longer run of scroll than the 3D story)
            end: () => `+=${window.innerHeight * (!THREE ? 5 : (window.innerWidth < window.innerHeight ? 4.2 : 4.8))}`,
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
        const stepper = THREE ? createStepper({ st, stops: STOPS, tEnd: T_END }) : null;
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

        (MORPH ? import('./morphScene') : import('./scene')).then((mod) => {
            if (dead) return;
            try {
                scene = MORPH ? mod.createMorphScene(canvas.current, { onFrame }) : mod.createScene(canvas.current, { onFrame });
            } catch {
                fallBack();
                return;
            }
            el.classList.add(styles.ready);
            // where each caption's numbered hexagon sits, for the line from the words to the shapes
            const measure = () => {
                if (dead || !scene?.setAnchors) return;
                const box = el.getBoundingClientRect();
                scene.setAnchors(q(`.${styles.name}`).map((n) => {   // (after the part's name)
                    const r = n.getBoundingClientRect();
                    return { x: r.right - box.left + 16, y: r.top + r.height / 2 - box.top };
                }));
                // On phones the shapes go in the free band between the header and the words.
                // (Measured as if the address bar were hidden, so the shapes stay put when it slides.)
                const head = document.querySelector('header')?.getBoundingClientRect().bottom || 0;
                el.style.setProperty('--head', `${Math.round(head)}px`);
                const H = el.clientHeight, W = el.clientWidth;
                const lift = Math.max(0, H - window.innerHeight);
                const copyEl = q(`.${styles.copy}`)[0], barEl = q(`.${styles.bar}`)[0];
                let bottom = 0, craft = 0;
                if (W < H && copyEl) {
                    // Craft's words (with its tags) and Impact's (with its button) run higher, but
                    // their pictures are smaller: Impact's logo shrinks, and Craft's cluster rises
                    const topOf = (i) => copyEl.offsetTop + q(`.${styles.step}`)[i].offsetTop + lift;
                    const tops = STEPS.map((s, i) => (s.services || s.cta ? Infinity : topOf(i)));
                    bottom = Math.min(...tops) - 22;
                    const ci = STEPS.findIndex((s) => s.services);
                    if (ci >= 0) craft = topOf(ci) - 18;
                } else if (H < 520 && barEl) {
                    bottom = barEl.offsetTop + lift - 14;
                }
                scene.setBand?.(bottom ? { top: head + 10, bottom, craft } : null);
            };
            measureRef = measure;
            measure();
            document.fonts?.ready.then(measure);
            // for checking frames while developing (or on a build, with localStorage storyDebug = 1)
            let debug = process.env.NODE_ENV !== 'production';
            try { debug ||= localStorage.getItem('storyDebug') === '1'; } catch {}
            if (debug) window.__glassScene = scene;
            scene.jump(warp(st.progress));
            // motion graphics: the words wait until the page colour has flooded in behind them
            const copy = q(`.${styles.copy}`)[0];
            const setEdge = (px) => {
                scene?.setEdge?.(px);
                if (MORPH && copy) copy.style.opacity = Math.max(0, Math.min(1, (0.5 - px / window.innerHeight) / 0.3));
            };
            // draw only while some of the story is on screen. Worked out from the scroll position,
            // like the story itself (the browser's own visibility reports could arrive stale and
            // leave the story frozen on its first frame)
            vis = ScrollTrigger.create({
                trigger: el.parentElement,
                start: 'top bottom',
                end: 'bottom top',
                onToggle: (self) => { seen = self.isActive; syncActive(); },
                // where the story's top edge is on screen (the page colour floods in as it arrives)
                onUpdate: (self) => setEdge(st.start - self.scroll()),
                onRefresh: (self) => setEdge(st.start - self.scroll()),
            });
            setEdge(st.start - vis.scroll());
            seen = vis.isActive;
            syncActive();
            if (THREE) {
                // once the intro is over and the page is idle, find the right quality level
                cancelCalib = whenIntroDone(() => {
                    const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 300));
                    idle(() => { if (!dead) scene.calibrate(); }, { timeout: 2500 });
                });
            }
        });

        const onResize = () => { scene?.resize(); measureRef?.(); };
        const onRefreshDone = () => measureRef?.();
        ScrollTrigger.addEventListener('refresh', onRefreshDone);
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
            cancelCalib?.();
            el.removeEventListener('click', onDot);
            panelsEl?.removeEventListener('pointerover', onPanelOver);
            panelsEl?.removeEventListener('pointerout', onPanelOut);
            panelsEl?.removeEventListener('focusin', onPanelOver);
            panelsEl?.removeEventListener('focusout', onPanelOut);
            panelsEl?.removeEventListener('click', onPanelTap);
            chipsEl?.removeEventListener('click', onChipTap);
            stepper?.destroy();
            ScrollTrigger.removeEventListener('refreshInit', onRefreshInit);
            ScrollTrigger.removeEventListener('refresh', onRefreshed);
            ScrollTrigger.removeEventListener('refresh', onRefreshDone);
            st?.kill();
            exit.scrollTrigger?.kill();
            exit.kill();
            tl.kill();
            document.documentElement.classList.remove('cinema');
            scene?.dispose();
        }
        return teardown;
    }, []);

    if (lite) return <StillStory />;

    return (
        <div className={styles.pinWrap}>
            <section ref={root} className={`${styles.story} ${MORPH ? styles.morph : ''}`} id="story" data-chapter="Our Story" aria-labelledby="glass-story-h">
                <h2 id="glass-story-h" className={styles.srOnly}>How one idea becomes a brand</h2>
                {/* the whole story for screen readers (the captions on screen show one part at a time) */}
                <ol className={styles.srOnly}>
                    {STEPS.map((s) => (
                        <li key={s.n}>
                            {s.name}: {s.line} {s.sub}
                            {s.services && ` Our services: ${CRAFT.map((c) => c.name).join(', ')}.`}
                        </li>
                    ))}
                </ol>
                <canvas ref={canvas} className={styles.canvas} aria-hidden="true" />
                {MORPH && (
                    <nav className={styles.panels} aria-label="Our services">
                        {CRAFT.map((c) => (
                            <Link key={c.slug} href={serviceHref(c.slug)} data-k={c.k} aria-label={c.name} data-cursor-small
                                className={`${styles.panel} ${c.k === 6 ? styles.panelCore : ''} ${c.k === 3 ? styles.panelDark : ''}`}>
                                <span className={styles.panelLabel}>{c.short}</span>
                            </Link>
                        ))}
                    </nav>
                )}
                <span className={`${styles.letterbox} ${styles.lbTop}`} aria-hidden="true" />
                <span className={`${styles.letterbox} ${styles.lbBottom}`} aria-hidden="true" />
                <span className={styles.flash} aria-hidden="true" />
                <span className={styles.endFade} aria-hidden="true" />

                <div className={styles.copy}>
                    {STEPS.map((s) => (
                        <div key={s.n} className={`${styles.step} ${styles[s.pos]}`}>
                            <div className={`${styles.meta} ${styles.fade}`} aria-hidden="true">
                                <span className={styles.num}>{s.n}</span>
                                <span className={styles.name}>{s.name}</span>
                            </div>
                            <p className={styles.line} aria-hidden="true">
                                {s.type
                                    ? <>
                                        <span className={styles.srOnly}>{s.line}</span>
                                        <span aria-hidden="true">{s.line.split('').map((ch, i) => <span key={i} className={styles.char}>{ch}</span>)}</span>
                                    </>
                                    : s.line.split(' ').map((w, i) => (
                                        <span key={i}><span className={styles.mask}><span className={styles.word}>{w}</span></span>{' '}</span>
                                    ))}
                            </p>
                            <p className={`${styles.sub} ${styles.fade} ${s.services && MORPH ? styles.subCraft : ''}`} aria-hidden="true">{s.sub}</p>
                            {s.services && MORPH && (
                                // touch screens: the services as tags; the first tap shows one, the second opens it
                                <div className={`${styles.svcTap} ${styles.fade}`}>
                                    <div className={styles.svcChips}>
                                        {CRAFT.map((c) => (
                                            <button key={c.slug} type="button" className={styles.svcChip} data-k={c.k}
                                                style={{ '--svc': PANEL_COLORS[c.k] }} tabIndex={-1} aria-hidden="true">{c.short}</button>
                                        ))}
                                    </div>
                                    <div className={styles.svcInfo} aria-hidden="true">
                                        <p className={`${styles.svcInfoLine} ${styles.svcInfoOn}`} data-k="-1">Tap a service, or its panel, to see it.</p>
                                        {CRAFT.map((c) => (
                                            <p key={c.slug} className={styles.svcInfoLine} data-k={c.k}>
                                                <strong>{c.name}</strong>{c.blurb ? `. ${c.blurb}.` : ''}{' '}
                                                <Link href={serviceHref(c.slug)} tabIndex={-1}>Open <span>→</span></Link>
                                            </p>
                                        ))}
                                    </div>
                                </div>
                            )}
                            {s.services && MORPH && (
                                <div className={styles.svcCards} aria-hidden="true">
                                    {CRAFT.map((c) => (
                                        <div key={c.slug} className={styles.svcCard} data-k={c.k} style={{ '--svc': c.color }}>
                                            <p className={styles.svcName}><span className={styles.svcHex} />{c.name}</p>
                                            {c.blurb && <p className={styles.svcBlurb}>{c.blurb}</p>}
                                            <ul className={styles.svcList}>{c.includes.map((x) => <li key={x}>{x}</li>)}</ul>
                                            <p className={styles.svcOpen}>Click the panel to open it <span>→</span></p>
                                        </div>
                                    ))}
                                </div>
                            )}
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

// For visitors who ask for less motion: the same six parts as still frames, drawn once by the
// same scene at each part's resting moment, one after another down the page, with the same words.
const STILL_T = [0.95, 2.9, 4.75, 6.45, 9.4, 11.0];

function StillStory() {
    const root = useRef(null);
    useEffect(() => {
        let dead = false;
        const scenes = [];
        // the page below moved (the still frames are taller than the pinned story): the
        // sections pinned further down measure again
        const id = requestAnimationFrame(() => ScrollTrigger.refresh());
        import('./morphScene').then(({ createMorphScene }) => {
            if (dead || !root.current) return;
            root.current.querySelectorAll('canvas').forEach((cv, i) => {
                const scene = createMorphScene(cv);
                scene.jump(STILL_T[i]);
                scenes.push(scene);
            });
        });
        return () => { dead = true; cancelAnimationFrame(id); scenes.forEach((x) => x.dispose()); };
    }, []);

    return (
        <section ref={root} className={styles.still} id="story" data-chapter="Our Story" aria-labelledby="still-story-h">
            <h2 id="still-story-h" className={styles.srOnly}>How one idea becomes a brand</h2>
            {STEPS.map((s) => (
                <div key={s.n} className={`${styles.story} ${styles.morph} ${styles.stillPart}`}>
                    <canvas className={`${styles.canvas} ${styles.stillCanvas}`} aria-hidden="true" />
                    <div className={styles.copy}>
                        <div className={`${styles.step} ${styles.mid} ${styles.stillStep}`}>
                            <div className={styles.meta}>
                                <span className={styles.num}>{s.n}</span>
                                <span className={styles.name}>{s.name}</span>
                            </div>
                            <h3 className={styles.line}>{s.line}</h3>
                            <p className={styles.sub}>{s.sub}</p>
                            {s.services && (
                                <ul className={styles.stillServices}>
                                    {CRAFT.map((c) => (
                                        <li key={c.slug}><Link href={serviceHref(c.slug)}>{c.name}</Link></li>
                                    ))}
                                </ul>
                            )}
                            {s.cta && (
                                <Link href="/contact-us" className={styles.cta}>
                                    Start your story <span aria-hidden="true">→</span>
                                </Link>
                            )}
                        </div>
                    </div>
                </div>
            ))}
        </section>
    );
}
