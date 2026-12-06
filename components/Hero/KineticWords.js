'use client';
import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import styles from './KineticWords.module.css';
import { prefersReducedMotion, whenIntroDone } from '../Motion/gsap';

/*
 * Service words as physical objects.
 * After the intro they drop into the hero, bounce and pile up.
 * Mouse: grab and throw them, or push them by moving through the pile.
 * Click (without dragging) opens the services page.
 * Scroll down: the floor opens and the pile falls into the next section;
 * scroll back to the top and the words drop in again.
 * Phones: no dragging (so the page still scrolls); tilting the phone rolls the pile where supported.
 * The words render as real DOM links, so they stay crisp and accessible.
 */

// wide: desktop only, so the pile stays below the headline on phones
// large: big screens only (wide and tall), where a taller pile still clears the buttons
const WORDS = [
    { label: 'Campaigns', slug: 'creative-campaigns', tone: 'coral' },
    { label: 'Strategy', slug: 'brand-strategy', tone: 'blue' },
    { label: 'Ideation', slug: 'brand-strategy', tone: 'outline' },
    { label: 'Ad Films', slug: 'content-production', tone: 'outline' },
    { label: 'Influencer Marketing', slug: 'influencer-marketing', tone: 'lime' },
    { label: 'In-Film Branding', slug: 'brand-communication', tone: 'magenta' },
    { label: 'Activations', slug: 'creative-campaigns', tone: 'royal' },
    { label: 'Events', slug: 'creative-campaigns', tone: 'coral' },
    { label: 'Design', slug: 'graphic-design', tone: 'plum' },
    { label: 'Digital', slug: 'digital-marketing', tone: 'royal', wide: true },
    { label: 'Storytelling', slug: 'brand-communication', tone: 'magenta', wide: true },
    { label: 'Copywriting', slug: 'content-copywriting', tone: 'white', wide: true },
    { label: 'Social', slug: 'digital-marketing', tone: 'coral', wide: true },
    { label: 'Branding', slug: 'brand-communication', tone: 'blue', wide: true },
    { label: 'Brand Identity', slug: 'graphic-design', tone: 'outline', wide: true },
    { label: 'Packaging', slug: 'graphic-design', tone: 'lime', wide: true },
    { label: 'Product Launches', slug: 'creative-campaigns', tone: 'white', wide: true },
    { label: 'Reels', slug: 'content-production', tone: 'plum', wide: true },
    { label: 'SEO', slug: 'digital-marketing', tone: 'blue', large: true },
    { label: 'Positioning', slug: 'brand-strategy', tone: 'white', large: true },
    { label: 'Product Shoots', slug: 'content-production', tone: 'coral', large: true },
    { label: 'Brand Voice', slug: 'content-copywriting', tone: 'magenta', large: true },
    { label: 'Paid Ads', slug: 'digital-marketing', tone: 'lime', large: true },
    { label: 'Creators', slug: 'influencer-marketing', tone: 'outline', large: true },
    { label: 'Messaging', slug: 'content-copywriting', tone: 'royal', large: true },
    { label: 'Big Ideas', slug: 'brand-strategy', tone: 'plum', large: true },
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
            const buildWalls = () => {
                if (floor) Composite.remove(world, [floor, left, right]);
                floor = Bodies.rectangle(W / 2, H + T / 2, W * 3, T, wallOpts);
                left = Bodies.rectangle(-T / 2, H / 2 - 2000, T, H * 2 + 4000, wallOpts);
                right = Bodies.rectangle(W + T / 2, H / 2 - 2000, T, H * 2 + 4000, wallOpts);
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

            const placeAbove = (b, i) => {
                Matter.Sleeping.set(b, false);
                const x = b.w / 2 + 20 + Math.random() * Math.max(1, W - b.w - 40);
                Body.setPosition(b, { x, y: -b.h - 60 - i * 70 });
                Body.setVelocity(b, { x: (Math.random() - 0.5) * 4, y: 0 });
                Body.setAngle(b, (Math.random() - 0.5) * 0.8);
                Body.setAngularVelocity(b, (Math.random() - 0.5) * 0.08);
            };

            // How many words fit: as many as fill about a third of the free space between the hero's
            // subtitle and buttons and the bottom of the stage (a tumbled pile packs loosely), so
            // the pile never climbs over the buttons, whatever the screen size. The hexagons
            // always fall; words join in list order.
            const FILL = 0.3;
            const pick = () => {
                const ceiling = document.querySelector('[data-pile-ceiling]');
                const top = el.getBoundingClientRect().top;
                const band = ceiling ? H - (ceiling.getBoundingClientRect().bottom - top) - 24 : H * 0.3;
                let budget = Math.max(0, W * band * FILL);
                const order = [...bodies.filter((b) => b.node.dataset.body === 'hex'), ...bodies.filter((b) => b.node.dataset.body !== 'hex')];
                let words = 0;
                for (const b of order) {
                    const area = b.w * b.h;
                    const isWord = b.node.dataset.body !== 'hex';
                    // at least a handful of words, even on a very short screen
                    b.off = isWord && words >= 6 && area > budget;
                    if (!b.off) { budget -= area; if (isWord) words++; }
                }
                return order.filter((b) => !b.off);
            };

            const drop = () => {
                dropped = true;
                wake();
                if (falling) Composite.add(world, floor);   // close the floor again
                falling = false;
                const on = pick();
                bodies.forEach((b) => {
                    if (!b.off) return;
                    if (Composite.get(world, b.id, 'body')) Composite.remove(world, b);
                    b.node.style.visibility = 'hidden';
                });
                on.forEach((b, i) => {
                    b.node.style.visibility = '';
                    placeAbove(b, i);
                    if (!Composite.get(world, b.id, 'body')) {
                        setTimeout(() => { if (!disposed && !b.off) Composite.add(world, b); }, i * 90);
                    }
                });
            };

            // A word that lands hard splashes the water behind it (HeroGlass listens for bb:splash).
            // Only real impacts count, so a resting pile does not fizz.
            const splashAt = new Map();
            let splashBudget = 0, splashClock = performance.now();
            Events.on(engine, 'collisionStart', ({ pairs }) => {
                const now = performance.now();
                splashBudget = Math.min(14, splashBudget + ((now - splashClock) / 1000) * 14);   // at most ~14 a second
                splashClock = now;
                for (const { bodyA, bodyB, collision } of pairs) {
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
            const onDown = (e) => { downAt = { x: e.clientX, y: e.clientY, t: performance.now() }; dragMoved = false; wake(); };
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

            // Moving the cursor through the pile shoves the words it passes
            const cursor = { x: -9999, y: -9999, vx: 0, vy: 0 };
            const onMove = (e) => {
                const r = el.getBoundingClientRect();
                const x = e.clientX - r.left, y = e.clientY - r.top;
                cursor.vx = x - cursor.x; cursor.vy = y - cursor.y;
                cursor.x = x; cursor.y = y;
                // only a cursor near the pile can move it
                if (y > -60 && y < H + 60) wake();
            };
            if (fine) window.addEventListener('mousemove', onMove);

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
            // stops altogether, and wake() restarts it (a drop, the cursor near the pile, a drag,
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

                if (fine && !mouseConstraint?.body) {
                    const speed = Math.hypot(cursor.vx, cursor.vy);
                    if (speed > 1) {
                        for (const b of bodies) {
                            const dx = b.position.x - cursor.x, dy = b.position.y - cursor.y;
                            const reach = Math.max(b.w, b.h) / 2 + 40;
                            const d = Math.hypot(dx, dy);
                            if (d < reach) {
                                const f = 0.0009 * b.mass * Math.min(speed, 40);
                                Body.applyForce(b, b.position, { x: (cursor.vx / speed) * f, y: (cursor.vy / speed) * f - 0.0004 * b.mass });
                            }
                        }
                    }
                    cursor.vx *= 0.5; cursor.vy *= 0.5;
                }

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
                cancelAnimationFrame(raf);
                cancelIntro();
                ro.disconnect();
                io.disconnect();
                el.removeEventListener('pointerdown', onDown);
                window.removeEventListener('pointermove', onMoveDrag);
                el.removeEventListener('click', onClick);
                window.removeEventListener('mousemove', onMove);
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
                    className={`${styles.pill} ${styles[w.tone]} ${w.wide ? styles.wideOnly : ''} ${w.large ? styles.largeOnly : ''}`}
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
