'use client';
import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import styles from './KineticWords.module.css';
import { prefersReducedMotion, whenIntroDone } from '../Motion/gsap';

/*
 * Service words as physical objects.
 * After the intro they drop into the hero, bounce and pile up.
 * Mouse: grab and throw them; hovering a word only lights it (it stays put, so it can be read and clicked).
 * Click (without dragging) opens the services page.
 * Scroll down: the floor opens and the pile falls into the next section;
 * scroll back to the top and the words drop in again.
 * Phones: no dragging (so the page still scrolls); tilting the phone rolls the pile where supported.
 * The words render as real DOM links, so they stay crisp and accessible.
 */

// the eight services, each opening its card on the Services page
// (ATL / BTL Promotions has no card of its own: it opens Creative Campaigns, where promotions live)
const WORDS = [
    { label: 'Creative Campaigns', slug: 'creative-campaigns', tone: 'coral' },
    { label: 'Brand Strategy', slug: 'brand-strategy', tone: 'blue' },
    { label: 'Content & Copywriting', slug: 'content-copywriting', tone: 'magenta' },
    { label: 'Brand Communication', slug: 'brand-communication', tone: 'royal' },
    { label: 'Digital Marketing', slug: 'digital-marketing', tone: 'lime' },
    { label: 'Graphic Designing', slug: 'graphic-design', tone: 'plum' },
    { label: 'Content Production', slug: 'content-production', tone: 'white' },
    { label: 'ATL / BTL Promotions', slug: 'creative-campaigns', tone: 'outline' },
];
const TOKENS = ['coral', 'blue', 'lime', 'magenta'];

export default function KineticWords({ scrollTarget, className = '' }) {
    const stage = useRef(null);
    const router = useRouter();
    // A real click on a word goes through the hex page transition (components/Motion/PageTransition.js);
    // the transition itself ignores clicks inside this stage so a throw never navigates
    const navigate = (href, x, y) => {
        if (window.__bbTransition) window.dispatchEvent(new CustomEvent('bb:navigate', { detail: { href, x, y } }));
        else router.push(href);
    };

    useEffect(() => {
        const el = stage.current;
        if (!el || prefersReducedMotion()) return undefined;   // static pile stays

        // Matter.js is loaded on its own rather than in the page's first download;
        // it arrives while the intro plays, before the words drop.
        let stop = null, cancelled = false;
        import('matter-js')
            .then(({ default: Matter }) => { if (!cancelled) stop = run(Matter); })
            .catch(() => {});   // no physics: the static pile stays
        return () => { cancelled = true; stop?.(); };

        function run(Matter) {
            const { Engine, Bodies, Body, Composite, Mouse, MouseConstraint, Events } = Matter;
            const fine = window.matchMedia('(pointer: fine)').matches;
            const engine = Engine.create({ gravity: { x: 0, y: 1.15 } });
            const world = engine.world;
            let W = el.clientWidth, H = el.clientHeight;
            let disposed = false, raf = 0, visible = true, dropped = false, falling = false;

            // Switch from the static first-paint layout to free physics positioning. Live, every
            // word is measured; how many of them fall is decided at each drop (see pick()).
            el.classList.add(styles.live);
            const items = [...el.querySelectorAll('[data-body]')].filter((n) => n.offsetWidth > 0);
            const sizes = items.map((n) => ({ w: n.offsetWidth, h: n.offsetHeight }));

            // Walls
            const T = 400;
            const wallOpts = { isStatic: true, friction: 0.4, restitution: 0.2 };
            let floor, left, right;
            // the floor sits at the bottom of the first screen, not of the (taller) hero, so the pile is in full view
            // (phones: higher, so the pile sits above the floating WhatsApp button)
            // but never so high that the pile would cover the buttons: on a short screen it runs below the fold instead
            let FY = H, minFloor = 0;
            const buildWalls = () => {
                if (floor) Composite.remove(world, [floor, left, right]);
                const visible = window.innerHeight - (el.getBoundingClientRect().top + window.scrollY) - (W <= 600 ? 88 : 16);
                FY = Math.min(H, Math.max(visible, minFloor));
                floor = Bodies.rectangle(W / 2, FY + T / 2, W * 3, T, wallOpts);
                // walls a little in from the edges, so the outer words are never clipped
                left = Bodies.rectangle(12 - T / 2, H / 2 - 2000, T, H * 2 + 4000, wallOpts);
                right = Bodies.rectangle(W - 12 + T / 2, H / 2 - 2000, T, H * 2 + 4000, wallOpts);
                Composite.add(world, falling ? [left, right] : [floor, left, right]);
            };
            buildWalls();

            // One body per word / token
            const bodies = items.map((node, i) => {
                const { w, h } = sizes[i];
                const opts = { restitution: 0.35, friction: 0.25, frictionAir: 0.012, density: 0.0016, angle: (Math.random() - 0.5) * 0.6 };
                const b = node.dataset.body === 'hex'
                    ? Bodies.polygon(-999, -999, 6, h / 2, opts)   // pointy-top, matches the CSS hexagon
                    : Bodies.rectangle(-999, -999, w, h, { ...opts, chamfer: { radius: h / 2 - 1 } });
                b.node = node;
                b.w = w; b.h = h;
                return b;
            });

            // Park everything off-stage until the drop
            bodies.forEach((b) => { b.node.style.transform = 'translate3d(-9999px, -9999px, 0)'; });

            const placeAbove = (b, slotX) => {
                Matter.Sleeping.set(b, false);
                const x = Math.min(W - b.w / 2 - 20, Math.max(b.w / 2 + 20, slotX ?? b.w / 2 + 20 + Math.random() * Math.max(1, W - b.w - 40)));
                Body.setPosition(b, { x, y: -b.h - 60 });
                Body.setVelocity(b, { x: (Math.random() - 0.5) * 4, y: 0 });
                const word = b.node.dataset.body !== 'hex';   // words fall nearly level; hexagons spin
                Body.setAngle(b, (Math.random() - 0.5) * (word ? 0.12 : 0.8));
                Body.setAngularVelocity(b, (Math.random() - 0.5) * (word ? 0.01 : 0.08));
            };

            // Every service falls, then three hexagons as accents
            const pick = () => {
                let hexes = 0;
                bodies.forEach((b) => { b.off = b.node.dataset.body === 'hex' && ++hexes > 3; });
                return bodies.filter((b) => !b.off);
            };

            let timers = [];
            const drop = () => {
                // a drop still in progress (scrolled away and back quickly) must not add words twice
                timers.forEach(clearTimeout);
                timers = [];
                dropped = true;
                wake();
                const on = pick();
                // room the pile needs below the hero's buttons (a tumbled pile fills about 60% of its band)
                const ceiling = document.querySelector('[data-pile-ceiling]');
                const area = on.reduce((sum, b) => sum + b.w * b.h, 0);
                minFloor = ceiling ? ceiling.getBoundingClientRect().bottom - el.getBoundingClientRect().top + 24 + area / (W * 0.6) : 0;
                falling = false;
                buildWalls();   // closes the floor again, at the right height
                bodies.forEach((b) => {
                    if (!b.off) return;
                    if (Composite.get(world, b.id, 'body')) Composite.remove(world, b);
                    b.node.style.visibility = 'hidden';
                });
                // Choreography: the services fall one beat apart from evenly spread spots, the middle
                // ones first and then outwards, so the pile builds from the centre; the hexagons
                // follow as accents and settle into the gaps
                const words = on.filter((b) => b.node.dataset.body !== 'hex');
                const hexes = on.filter((b) => b.node.dataset.body === 'hex');
                const n = words.length;
                const edge = W * 0.08;   // clear of the side walls, so the outer words land flat instead of leaning
                const seq = words.map((b, i) => ({ b, x: edge + ((W - 2 * edge) * (i + 0.5)) / n + (Math.random() - 0.5) * 30, d: Math.abs(i - (n - 1) / 2) }))
                    .sort((a, b) => a.d - b.d)
                    .concat(hexes.map((b) => ({ b, x: null })));
                seq.forEach(({ b, x }, i) => {
                    b.landed = false;
                    b.node.style.visibility = '';
                    if (Composite.get(world, b.id, 'body')) Composite.remove(world, b);
                    Body.setPosition(b, { x: -999, y: -999 });   // parked until its beat
                    b.shown = '';
                    timers.push(setTimeout(() => {
                        if (disposed || b.off) return;
                        placeAbove(b, x);
                        Composite.add(world, b);
                        wake();
                    }, i < n ? i * 150 : n * 150 + (i - n) * 70));
                });
            };

            // Words always read: they may tilt about 14° each way, never tumble onto their side or upside down
            const TILT = 0.25;
            Events.on(engine, 'afterUpdate', () => {
                for (const b of bodies) {
                    if (b.node.dataset.body === 'hex' || b.isSleeping) continue;
                    if (Math.abs(b.angle) > TILT) { Body.setAngle(b, Math.sign(b.angle) * TILT); Body.setAngularVelocity(b, 0); }
                }
            });

            // A word that lands hard splashes the water behind it (HeroGlass listens for bb:splash).
            // Only real impacts count, so a resting pile does not fizz.
            const splashAt = new Map();
            let splashBudget = 0, splashClock = performance.now();
            Events.on(engine, 'collisionStart', ({ pairs }) => {
                const now = performance.now();
                splashBudget = Math.min(14, splashBudget + ((now - splashClock) / 1000) * 14);   // at most ~14 a second
                splashClock = now;
                for (const { bodyA, bodyB, collision } of pairs) {
                    // touch screens have no hover: each word shows its colour as it first lands
                    if (!fine) for (const b of [bodyA, bodyB]) if (b.node && b.node.dataset.body !== 'hex' && !b.landed) light(b.node);
                    const rel = { x: bodyA.velocity.x - bodyB.velocity.x, y: bodyA.velocity.y - bodyB.velocity.y };
                    const speed = Math.abs(rel.x * collision.normal.x + rel.y * collision.normal.y);
                    if (speed < 3.5 || splashBudget < 1) continue;
                    const body = bodyA.node ? bodyA : bodyB;
                    if (!body.node || now - (splashAt.get(body.id) || 0) < 180) continue;
                    splashAt.set(body.id, now);
                    splashBudget -= 1;
                    const p = collision.supports?.[0] || body.position;
                    const r = el.getBoundingClientRect();
                    window.dispatchEvent(new CustomEvent('bb:splash', {
                        detail: { x: r.left + p.x, y: r.top + p.y, power: Math.min(1, (speed - 3.5) / 14), size: Math.max(body.w, body.h) },
                    }));
                }
            });

            const light = (node) => {
                const b = bodies.find((x) => x.node === node);
                if (b) b.landed = true;
                node.classList.add(styles.lit);
                setTimeout(() => node.classList.remove(styles.lit), 700);
            };

            // Drag & throw (mouse only, so touch devices keep normal scrolling)
            let mouseConstraint;
            let dragMoved = false, downAt = null;
            if (fine) {
                const mouse = Mouse.create(el);
                el.removeEventListener('wheel', mouse.mousewheel);
                el.removeEventListener('touchmove', mouse.mousemove);
                el.removeEventListener('touchstart', mouse.mousedown);
                el.removeEventListener('touchend', mouse.mouseup);
                mouseConstraint = MouseConstraint.create(engine, { mouse, constraint: { stiffness: 0.18, damping: 0.1, render: { visible: false } } });
                Composite.add(world, mouseConstraint);
                Events.on(mouseConstraint, 'startdrag', () => el.classList.add(styles.dragging));
                Events.on(mouseConstraint, 'enddrag', () => el.classList.remove(styles.dragging));
            }

            // A click opens services; a drag must not
            const onDown = (e) => {
                downAt = { x: e.clientX, y: e.clientY, t: performance.now() }; dragMoved = false; wake();
                const pill = e.pointerType === 'touch' && e.target.closest('[data-body="pill"]');
                if (pill) light(pill);
            };
            const onMoveDrag = (e) => {
                if (downAt && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 6) dragMoved = true;
            };
            const onClick = (e) => {
                const link = e.target.closest('a');
                if (!link) return;
                e.preventDefault();
                if (!dragMoved && downAt && performance.now() - downAt.t < 400) navigate(link.getAttribute('href'), e.clientX, e.clientY);
                downAt = null;
            };
            el.addEventListener('pointerdown', onDown);
            window.addEventListener('pointermove', onMoveDrag);
            el.addEventListener('click', onClick);

            // Phone tilt rolls the pile (Android and others that allow it without a prompt)
            const onTilt = (e) => {
                if (e.gamma == null) return;
                const g = Math.max(-1, Math.min(1, e.gamma / 35));
                if (Math.abs(g - engine.gravity.x) < 0.02) return;
                engine.gravity.x = g;
                wake();
            };
            if (!fine) window.addEventListener('deviceorientation', onTilt);

            // Scroll: open the floor once the hero is a third gone, re-drop at the top
            const scrollProgress = () => {
                const t = scrollTarget?.current;
                if (!t) return 0;
                const r = t.getBoundingClientRect();
                return Math.max(0, -r.top / r.height);
            };

            let last = performance.now();
            // Only words that actually moved get a new transform (rounded, so a resting pile's
            // sub-pixel jitter writes nothing)
            const sync = () => {
                for (const b of bodies) {
                    const { x, y } = b.position;
                    const t = `translate3d(${(x - b.w / 2).toFixed(1)}px, ${(y - b.h / 2).toFixed(1)}px, 0) rotate(${b.angle.toFixed(3)}rad)`;
                    if (t !== b.shown) { b.shown = t; b.node.style.transform = t; }
                }
            };
            // At rest: every word in play has (almost) stopped, for about half a second
            const STILL_FRAMES = 30;
            let still = 0;
            const atRest = () => {
                if (mouseConstraint?.body) return false;
                for (const b of bodies) {
                    if (b.off || b.isSleeping) continue;
                    if (b.speed > 0.06 || Math.abs(b.angularVelocity) > 0.002) return false;
                }
                return true;
            };
            // The loop runs only while the words are on screen, dropped and moving; otherwise it
            // stops altogether, and wake() restarts it (a drop, a press on a word, a drag,
            // scrolling, a tilt or a resize). (Hidden tabs need no check: the browser pauses
            // the loop there by itself, and a page that only reports itself hidden would freeze.)
            const tick = (now) => {
                if (disposed || !visible || !dropped) { raf = 0; return; }
                raf = requestAnimationFrame(tick);
                const dt = Math.min(now - last, 100);
                last = now;

                const sp = scrollProgress();
                // Open the floor: removing it (not making it a sensor) also releases words already resting on it
                if (!falling && sp > 0.33) { falling = true; Composite.remove(world, floor); }
                else if (falling && sp < 0.02) drop();

                // Words that fell well out of view stop simulating until the next drop
                if (falling) bodies.forEach((b) => { if (b.position.y > H + 600 && !b.isSleeping) Matter.Sleeping.set(b, true); });

                // Fixed 16ms substeps: stable physics that keeps real time even when frames drop
                for (let left = dt; left > 0.5; left -= 16.667) Engine.update(engine, Math.min(16.667, left));
                sync();

                // Nothing moving: pause until something happens
                still = atRest() ? still + 1 : 0;
                if (still >= STILL_FRAMES) { cancelAnimationFrame(raf); raf = 0; }
            };
            function wake() {
                still = 0;
                if (raf || disposed || !visible || !dropped) return;
                last = performance.now();
                raf = requestAnimationFrame(tick);
            }
            const onScroll = () => wake();
            window.addEventListener('scroll', onScroll, { passive: true });

            const cancelIntro = whenIntroDone(() => { if (!disposed) drop(); });

            const ro = new ResizeObserver(() => {
                W = el.clientWidth; H = el.clientHeight;
                buildWalls();
                bodies.forEach((b) => {
                    if (b.position.x > W - b.w / 2) Body.setPosition(b, { x: W - b.w / 2 - 10, y: b.position.y });
                });
                wake();
            });
            ro.observe(el);
            const io = new IntersectionObserver(([en]) => { visible = en.isIntersecting; wake(); });
            io.observe(el);

            return () => {
                disposed = true;
                timers.forEach(clearTimeout);
                cancelAnimationFrame(raf);
                cancelIntro();
                ro.disconnect();
                io.disconnect();
                el.removeEventListener('pointerdown', onDown);
                window.removeEventListener('pointermove', onMoveDrag);
                el.removeEventListener('click', onClick);
                window.removeEventListener('deviceorientation', onTilt);
                window.removeEventListener('scroll', onScroll);
                if (mouseConstraint) Mouse.clearSourceEvents(mouseConstraint.mouse);
                Composite.clear(world, false);
                Engine.clear(engine);
                el.classList.remove(styles.live, styles.dragging);
                items.forEach((n) => { n.style.transform = ''; });
            };
        }
    }, [scrollTarget, router]);

    return (
        // Decorative and repetitive (each word opens its service, like the services list below),
        // so it is hidden from screen readers and the tab order; mouse and touch still work.
        <div ref={stage} className={`${styles.stage} ${className}`} aria-hidden="true" data-transition="manual" data-no-menu-swipe>
            {WORDS.map((w) => (
                <a
                    key={w.label}
                    href={`/services#${w.slug}`}
                    data-body="pill"
                    draggable={false}
                    tabIndex={-1}
                    className={`${styles.pill} ${styles[w.tone]}`}
                >
                    {w.label}
                </a>
            ))}
            {TOKENS.map((t) => (
                <span key={t} data-body="hex" className={`${styles.hex} ${styles[t]}`} aria-hidden="true" />
            ))}
        </div>
    );
}
