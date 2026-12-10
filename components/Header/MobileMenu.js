'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { Instagram, Facebook, Linkedin } from 'lucide-react';
import styles from './MobileMenu.module.css';
import Tilt3D from '../Motion/Tilt3D';
import { prefersReducedMotion } from '../Motion/gsap';
import { PAGES, SERVICES, SOCIALS, CONTACT, OFFICES, serviceHref, BRIEF_HREF } from '../site';

const SOCIAL_ICONS = { Instagram, Facebook, LinkedIn: Linkedin };

// what each page's preview card shows (wide screens)
const PREVIEWS = {
    '/': { img: '/assets/opt/work-spark.webp', line: 'From thoughts to impact, in one scroll.' },
    '/#about': { img: '/assets/opt/manifesto-stories.webp', line: 'Who we are, and how we work.' },
    '/services': { img: '/assets/opt/work-design.webp', line: 'Eight disciplines under one roof.' },
    '/news': { img: '/assets/opt/manifesto-growth.webp', line: 'Ideas, trends and our takes.' },
    '/contact-us': { img: '/assets/opt/manifesto-spark.webp', line: 'Chennai and Kochi. Let’s talk.' },
};

// floating glass hexagons behind the links: size, position, colour, depth
// the key sections of each page, offered under the preview (wide screens)
const SUBLINKS = {
    '/': [['Our story', '/#story'], ['Work', '/#work'], ['Process', '/#process'], ['Why us', '/#why-us']],
    '/#about': [['About us', '/#about'], ['Manifesto', '/#manifesto'], ['Why us', '/#why-us']],
    '/services': [['All services', '/services#services-list'], ['Partnership', '/services#partnership'], ['How we help', '/services#how-we-help'], ['Start a project', '/contact-us#brief']],
    '/news': [['Just launched', '/news#just-launched'], ['The B&B take', '/news#bb-take'], ['Search', '/news#news-search']],
    '/contact-us': [['Project brief', '/contact-us#brief'], ['Get in touch', '/contact-us#get-in-touch'], ['Find us', '/contact-us#find-us']],
};

const HEXES = [
    { s: 120, x: 78, y: 12, c: '#FF3325', d: 26 },
    { s: 70, x: 90, y: 46, c: '#00A3EA', d: 40 },
    { s: 46, x: 62, y: 70, c: '#8FD73A', d: 55 },
    { s: 90, x: 8, y: 80, c: '#AE2A73', d: 18 },
    { s: 36, x: 48, y: 8, c: '#792784', d: 60 },
    { s: 54, x: 30, y: 90, c: '#00A3EA', d: 34 },
];

/*
 * The site menu (every screen size; the menu button in the header opens it).
 *
 * Opening swings the page back in 3D like a card, and the menu slides in beside it. On
 * touch screens a right-to-left swipe almost anywhere pulls it in under your finger, and a
 * left-to-right swipe on it pushes it away. Inside, the layers sit at different depths and
 * drift at different speeds with the pointer (or as a phone is tilted). The page links
 * flip in letter by letter; on wide screens pointing at one shows a tilting preview card of
 * that page. Below: the services, Start a project, one-tap call / WhatsApp / email, both
 * offices and socials.
 *
 * While it is open the page behind is frozen and inert, Tab cycles inside the menu (plus
 * the close button), and Escape, the dimmed page or a swipe to the right close it.
 */
export default function MobileMenu({ open, onClose, onOpen, menuButton, pathname }) {
    const panel = useRef(null);
    const sheet = useRef(null);
    const dim = useRef(null);
    const settleTimer = useRef(0);
    const [preview, setPreview] = useState(0);

    useEffect(() => {
        if (!open) return undefined;
        const i = PAGES.findIndex((p) => p.page && (p.page === pathname || (p.page !== '/' && pathname?.startsWith(`${p.page}/`))));
        setPreview(Math.max(0, i));
        window.__lenis?.stop();
        const unswing = swingPage();
        document.documentElement.style.overflow = 'hidden';
        document.documentElement.classList.add('menu-open'); // e.g. hides the floating WhatsApp button
        const main = document.getElementById('main-content');
        // Everything else on the page is out of reach while the menu is open
        const siblings = main ? [...main.children].filter((el) => el.tagName !== 'HEADER') : [];
        siblings.forEach((el) => el.setAttribute('inert', ''));

        const focusables = () => [
            menuButton.current,
            ...panel.current.querySelectorAll('a[href], button'),
        ].filter((el) => el && el.getClientRects().length); // (not the copies hidden at this size)

        const onKey = (e) => {
            if (e.key === 'Escape') {
                onClose();
                menuButton.current?.focus();
                return;
            }
            if (e.key !== 'Tab') return;
            // Keep Tab inside the menu
            const list = focusables();
            const idx = list.indexOf(document.activeElement);
            if (e.shiftKey && (idx <= 0)) { e.preventDefault(); list[list.length - 1].focus(); }
            else if (!e.shiftKey && idx === list.length - 1) { e.preventDefault(); list[0].focus(); }
        };
        window.addEventListener('keydown', onKey);
        // the page must not re-measure itself while swung back, so a new window width closes the menu
        const startW = window.innerWidth;
        const onResize = () => { if (window.innerWidth !== startW) onClose(); };
        window.addEventListener('resize', onResize);
        // Keyboard users land in the menu they just opened, not behind it. (A tap or click
        // leaves focus on the button: focusing the first link then would draw its keyboard
        // outline, a box around "Home", for no reason.)
        const byKeyboard = menuButton.current?.matches(':focus-visible');
        const t = byKeyboard ? setTimeout(() => panel.current?.querySelector('a[href]')?.focus({ preventScroll: true }), 60) : 0;

        return () => {
            clearTimeout(t);
            window.removeEventListener('keydown', onKey);
            window.removeEventListener('resize', onResize);
            siblings.forEach((el) => el.removeAttribute('inert'));
            unswing();
            document.documentElement.style.overflow = '';
            document.documentElement.classList.remove('menu-open');
            if (window.__bbIntroDone) window.__lenis?.start();
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);

    // depth: the layers drift with the pointer (see the "depth" rules in the CSS)
    const tiltTo = (x, y) => {
        const el = sheet.current;
        if (!el) return;
        el.style.setProperty('--mx', x.toFixed(3));
        el.style.setProperty('--my', y.toFixed(3));
    };
    const onMove = (e) => tiltTo((e.clientX / window.innerWidth) - 0.5, (e.clientY / window.innerHeight) - 0.5);

    // ...or with the phone itself, where the browser shares its tilt without asking
    useEffect(() => {
        if (!open || !window.matchMedia('(pointer: coarse)').matches || prefersReducedMotion()) return undefined;
        let base = null, raf = 0, next = null;
        const clamp = (v) => Math.max(-0.5, Math.min(0.5, v));
        // (not while the menu slides in: each tilt restyles the whole panel, which costs frames)
        const from = performance.now() + 700;
        const onTilt = (e) => {
            if (e.gamma == null || e.beta == null || performance.now() < from) return;
            if (base == null) base = e.beta; // however the phone is held when the menu opens
            next = [clamp(e.gamma / 30), clamp((e.beta - base) / 30)];
            if (!raf) raf = requestAnimationFrame(() => { raf = 0; tiltTo(...next); });
        };
        window.addEventListener('deviceorientation', onTilt);
        return () => { window.removeEventListener('deviceorientation', onTilt); cancelAnimationFrame(raf); tiltTo(0, 0); };
    }, [open]);

    // ---------- touch: swipe right-to-left almost anywhere to pull the menu in ----------
    // Not over things that have gestures of their own: the 3D story, the Work row, the
    // throwable words in the hero, form fields, and anything that scrolls sideways.
    useEffect(() => {
        if (open || !onOpen) return undefined;
        const blocked = (target) => {
            if (!(target instanceof Element)) return true;
            if (target.closest('#story, #work, [data-no-menu-swipe], input, textarea, select, [contenteditable="true"], [role="slider"]')) return true;
            for (let n = target; n && n !== document.body; n = n.parentElement) {
                if (n.scrollWidth > n.clientWidth + 2 && /auto|scroll/.test(getComputedStyle(n).overflowX)) return true;
            }
            return false;
        };
        let g = null;
        const onStart = (e) => {
            g = null;
            if (e.touches.length !== 1 || !window.__bbIntroDone || document.documentElement.style.overflow === 'hidden') return;
            if (blocked(e.target)) return;
            const t = e.touches[0];
            g = { x: t.clientX, y: t.clientY, mode: null, p: 0, v: 0, lx: t.clientX, lt: performance.now() };
        };
        const onMoveT = (e) => {
            if (!g) return;
            const t = e.touches[0];
            const dx = t.clientX - g.x, dy = t.clientY - g.y;
            if (!g.mode) {
                if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
                g.mode = dx < 0 && Math.abs(dx) > Math.abs(dy) * 1.3 ? 'pull' : 'skip';
                if (g.mode !== 'pull') return;
                g.x = t.clientX; // follow the finger from here
                clearTimeout(settleTimer.current); // a glide still finishing: take over from it
                panel.current.classList.add(styles.peek);
                sheet.current.style.transition = 'none';
                dim.current.style.transition = 'none';
            }
            if (g.mode !== 'pull') return;
            if (e.cancelable) e.preventDefault(); // a sideways swipe, not a scroll
            const now = performance.now();
            g.v = (t.clientX - g.lx) / Math.max(1, now - g.lt);
            g.lx = t.clientX; g.lt = now;
            g.p = Math.min(1, Math.max(0, (g.x - t.clientX) / sheet.current.offsetWidth));
            sheet.current.style.transform = `translateX(${((1 - g.p) * 102).toFixed(2)}%)`;
            dim.current.style.opacity = g.p.toFixed(3);
        };
        const onEnd = () => {
            if (!g || g.mode !== 'pull') { g = null; return; }
            const commit = g.p > 0.3 || g.v < -0.45; // far enough, or flicked
            g = null;
            settle(commit ? 'translateX(0)' : 'translateX(102%)', commit ? '1' : '0', () => {
                if (!commit) panel.current?.classList.remove(styles.peek);
            });
            if (commit) onOpen();
        };
        window.addEventListener('touchstart', onStart, { passive: true });
        window.addEventListener('touchmove', onMoveT, { passive: false });
        window.addEventListener('touchend', onEnd);
        window.addEventListener('touchcancel', onEnd);
        return () => {
            window.removeEventListener('touchstart', onStart);
            window.removeEventListener('touchmove', onMoveT);
            window.removeEventListener('touchend', onEnd);
            window.removeEventListener('touchcancel', onEnd);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, onOpen]);

    // ---------- touch: swipe the open menu to the right to push it away ----------
    useEffect(() => {
        const s = sheet.current;
        if (!open || !s) return undefined;
        let g = null;
        const onStart = (e) => {
            g = null;
            if (e.touches.length !== 1) return;
            const t = e.touches[0];
            g = { x: t.clientX, y: t.clientY, mode: null, p: 0, v: 0, lx: t.clientX, lt: performance.now() };
        };
        const onMoveT = (e) => {
            if (!g) return;
            const t = e.touches[0];
            const dx = t.clientX - g.x, dy = t.clientY - g.y;
            if (!g.mode) {
                if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
                g.mode = dx > 0 && Math.abs(dx) > Math.abs(dy) * 1.3 ? 'push' : 'skip';
                if (g.mode !== 'push') return;
                g.x = t.clientX;
                clearTimeout(settleTimer.current);
                s.style.transition = 'none';
                dim.current.style.transition = 'none';
            }
            if (g.mode !== 'push') return;
            if (e.cancelable) e.preventDefault();
            const now = performance.now();
            g.v = (t.clientX - g.lx) / Math.max(1, now - g.lt);
            g.lx = t.clientX; g.lt = now;
            const d = Math.max(0, t.clientX - g.x);
            g.p = Math.min(1, d / s.offsetWidth);
            s.style.transform = `translateX(${d}px)`;
            dim.current.style.opacity = (1 - g.p).toFixed(3);
        };
        const onEnd = () => {
            if (!g || g.mode !== 'push') { g = null; return; }
            const commit = g.p > 0.3 || g.v > 0.45;
            g = null;
            settle(commit ? 'translateX(102%)' : 'translateX(0)', commit ? '0' : '1');
            if (commit) onClose();
        };
        s.addEventListener('touchstart', onStart, { passive: true });
        s.addEventListener('touchmove', onMoveT, { passive: false });
        s.addEventListener('touchend', onEnd);
        s.addEventListener('touchcancel', onEnd);
        return () => {
            s.removeEventListener('touchstart', onStart);
            s.removeEventListener('touchmove', onMoveT);
            s.removeEventListener('touchend', onEnd);
            s.removeEventListener('touchcancel', onEnd);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);

    // after a swipe: glide from wherever the finger let go, then hand back to the CSS
    const settle = (transform, opacity, done) => {
        const s = sheet.current, d = dim.current;
        if (!s || !d) return;
        s.style.transition = 'transform 0.5s cubic-bezier(0.22, 1, 0.36, 1)';
        d.style.transition = 'opacity 0.5s ease';
        s.style.transform = transform;
        d.style.opacity = opacity;
        clearTimeout(settleTimer.current);
        settleTimer.current = setTimeout(() => {
            s.style.transition = s.style.transform = d.style.transition = d.style.opacity = '';
            panel.current?.classList.remove(styles.peek);
            done?.();
        }, 520);
    };

    // a section's own pages count too (/news/week/… is still News)
    const current = (item) => Boolean(item.page) && (item.page === pathname || (item.page !== '/' && pathname?.startsWith(`${item.page}/`)));

    return (
        <div
            id="mobile-menu"
            ref={panel}
            className={`${styles.menu} ${open ? styles.open : ''}`}
            inert={!open}
            role="dialog"
            aria-modal="true"
            aria-label="Site menu"
        >
            <div ref={dim} className={styles.dim} onClick={onClose} aria-hidden="true" />

            <div ref={sheet} className={styles.sheet} onMouseMove={onMove} data-lenis-prevent>

                <div className={styles.hexes} aria-hidden="true">
                    {HEXES.map((h, i) => (
                        <span key={i} className={styles.hexWrap} style={{ '--s': `${h.s}px`, left: `${h.x}%`, top: `${h.y}%`, '--d': h.d, '--c': h.c, '--k': i }}>
                            <span className={styles.hexFloat} />
                        </span>
                    ))}
                </div>

                <div className={styles.scroll}>
                    <div className={styles.top}>
                        <nav aria-label="Pages" className={styles.pagesCol}>
                            <ol className={styles.pages}>
                                {PAGES.map((item, i) => (
                                    <li key={item.href} style={{ '--i': i }}>
                                        <Link
                                            href={item.href}
                                            className={`${styles.page} ${current(item) ? styles.active : ''} ${preview === i ? styles.pageOn : ''}`}
                                            aria-current={current(item) ? 'page' : undefined}
                                            aria-label={item.label}
                                            onClick={onClose}
                                            onMouseEnter={() => setPreview(i)}
                                            onFocus={() => setPreview(i)}
                                        >
                                            <span className={styles.num} aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>
                                            <span className={styles.label} aria-hidden="true">
                                                {[...item.label].map((ch, j) => (
                                                    <span key={j} className={styles.ch} style={{ '--j': j }}>{ch === ' ' ? ' ' : ch}</span>
                                                ))}
                                            </span>
                                        </Link>
                                    </li>
                                ))}
                            </ol>
                        </nav>

                        {/* wide screens: a preview of the page being pointed at */}
                        <div className={styles.previewCol}>
                            <Tilt3D strength={0} max={9} className={styles.previewTilt}>
                                <div className={`${styles.card} tilt-face`} aria-hidden="true">
                                    <span className="tilt-glare" />
                                    {PAGES.map((p, i) => {
                                        const pv = PREVIEWS[p.href];
                                        if (!pv) return null;
                                        return (
                                            <div key={p.href} className={`${styles.slide} ${preview === i ? styles.slideOn : ''}`}>
                                                <Image src={pv.img} alt="" fill sizes="(max-width: 1400px) 30vw, 420px" className={styles.slideImg} />
                                                <div className={styles.slideText}>
                                                    <span className={styles.slideNum}>{String(i + 1).padStart(2, '0')}</span>
                                                    <span className={styles.slideTitle}>{p.label}</span>
                                                    <span className={styles.slideLine}>{pv.line}</span>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </Tilt3D>
                            {SUBLINKS[PAGES[preview]?.href] && (
                                <nav aria-label={`Sections of ${PAGES[preview].label}`} className={styles.subs}>
                                    <ul key={preview} className={styles.subList}>
                                        {SUBLINKS[PAGES[preview].href].map(([label, href], j) => (
                                            <li key={href} style={{ '--j': j }}>
                                                <Link href={href} className={styles.sub} onClick={onClose}>
                                                    {label}
                                                    <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 9l6-6M4 3h5v5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
                                                </Link>
                                            </li>
                                        ))}
                                    </ul>
                                </nav>
                            )}
                        </div>
                    </div>

                    <nav aria-label="Services" className={styles.servicesBlock} style={{ '--i': PAGES.length }}>
                        <span className={styles.kicker}>Services</span>
                        <ul className={styles.services}>
                            {SERVICES.map((s) => (
                                <li key={s.slug}>
                                    <Link href={serviceHref(s.slug)} className={styles.service} style={{ '--c': s.color }} onClick={onClose}>
                                        <span className={styles.hex} aria-hidden="true" />
                                        {s.name}
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    </nav>

                    <div className={styles.bottom} style={{ '--i': PAGES.length + 1 }}>
                        <div className={styles.actions}>
                            <Link href={BRIEF_HREF} className={styles.cta} onClick={onClose}>
                                Start a project <span aria-hidden="true">→</span>
                            </Link>
                            <div className={styles.quick}>
                                <a href={CONTACT.tel} className={styles.quickLink}>Call</a>
                                <a href={CONTACT.whatsapp} target="_blank" rel="noopener noreferrer" className={styles.quickLink}>WhatsApp</a>
                                <a href={`mailto:${CONTACT.email}`} className={styles.quickLink}>Email</a>
                            </div>
                        </div>
                        <div className={styles.meta}>
                            <ul className={styles.offices}>
                                {OFFICES.map((o) => (
                                    <li key={o.city}>
                                        <span className={styles.city}>{o.city}</span>
                                        <a href={o.tel} className={styles.officeTel}>{o.phone}</a>
                                    </li>
                                ))}
                            </ul>
                            <div className={styles.socials}>
                                {SOCIALS.map((s) => {
                                    const Icon = SOCIAL_ICONS[s.label];
                                    return (
                                        <a key={s.label} href={s.href} target="_blank" rel="noopener noreferrer" className={styles.social} aria-label={s.label}>
                                            <Icon size={18} aria-hidden="true" />
                                        </a>
                                    );
                                })}
                            </div>
                        </div>
                    </div>
                </div>

                {/* phones: the ways to reach us stay at the bottom of the menu, always in view */}
                <div className={styles.dock}>
                    <Link href={BRIEF_HREF} className={styles.cta} onClick={onClose}>
                        Start a project <span aria-hidden="true">→</span>
                    </Link>
                    <div className={styles.quick}>
                        <a href={CONTACT.tel} className={styles.quickLink}>Call</a>
                        <a href={CONTACT.whatsapp} target="_blank" rel="noopener noreferrer" className={styles.quickLink}>WhatsApp</a>
                        <a href={`mailto:${CONTACT.email}`} className={styles.quickLink}>Email</a>
                    </div>
                </div>
            </div>
        </div>
    );
}

/*
 * Swings what's on screen back like a card (or, on phones, sinks it back a little) and
 * returns a function that swings it home. Only the page pieces on screen move, each about
 * the same point in the middle of the screen, so together they turn as one card. A pinned
 * section is moved by its pinned element (moving its spacer would break the pin), and each
 * piece is clipped to the screen so the card has clean edges.
 */
let pendingRestore = null; // a swing-home still finishing when the menu opens again
function swingPage() {
    pendingRestore?.();
    const main = document.getElementById('main-content');
    if (!main || prefersReducedMotion()) return () => {};
    const vw = window.innerWidth, vh = window.innerHeight;
    const phone = vw <= 600;
    // the page moves with the menu panel: same length and curve (see .sheet in the CSS)
    const SWING = phone
        ? { open: '0.6s cubic-bezier(0.22, 1, 0.36, 1)', close: '0.45s cubic-bezier(0.55, 0, 0.45, 1)', closeMs: 470 }
        : { open: '0.9s cubic-bezier(0.7, 0, 0.18, 1)', close: '0.9s cubic-bezier(0.7, 0, 0.18, 1)', closeMs: 900 };
    const pieces = [];
    for (const el of main.children) {
        if (el.tagName === 'HEADER') continue;
        const r = el.getBoundingClientRect();
        if (r.bottom <= 0 || r.top >= vh || !r.height) continue;
        const pinned = [...el.querySelectorAll('.pin-spacer > *')].find((p) => getComputedStyle(p).position === 'fixed');
        pieces.push(pinned || el);
    }
    const one = pieces.length === 1;
    const saved = pieces.map((t) => {
        const r = t.getBoundingClientRect();
        const prev = { transform: t.style.transform, transformOrigin: t.style.transformOrigin, transition: t.style.transition, clipPath: t.style.clipPath, willChange: t.style.willChange };
        const top = Math.max(0, -r.top), bottom = Math.max(0, r.bottom - vh);
        t.style.transformOrigin = `${vw / 2 - r.left}px ${vh / 2 - r.top}px`;
        t.style.clipPath = `inset(${top}px 0 ${bottom}px 0 round ${one ? (phone ? 22 : 28) : 0}px)`;
        t.style.willChange = 'transform';
        t.style.transition = `transform ${SWING.open}`;
        return { t, prev };
    });
    // next frame, so the starting position is painted first
    const raf = requestAnimationFrame(() => {
        for (const { t } of saved) {
            t.style.transform = phone
                ? 'perspective(1200px) translate3d(-16vw, 0, 0) rotateY(20deg) scale(0.86)'
                : 'perspective(1500px) translate3d(-30vw, 0, 0) rotateY(24deg) scale(0.74)';
        }
    });
    return () => {
        cancelAnimationFrame(raf);
        for (const { t, prev } of saved) { t.style.transition = `transform ${SWING.close}`; t.style.transform = prev.transform; }
        const restore = () => {
            clearTimeout(timer);
            pendingRestore = null;
            for (const { t, prev } of saved) Object.assign(t.style, prev);
        };
        const timer = setTimeout(restore, SWING.closeMs);
        pendingRestore = restore;
    };
}
