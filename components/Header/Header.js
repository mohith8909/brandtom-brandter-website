'use client';
import { useState, useEffect, useRef, useCallback } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import styles from './Header.module.css';
import Tilt3D from '../Motion/Tilt3D';
import { FlapText } from '../News/NewsMotion';
import ServicesMenu from './ServicesMenu';
import MobileMenu from './MobileMenu';
import { PAGES, CONTACT, BRIEF_HREF } from '../site';

// Is the page behind the capsule light? (Work, About, Why us and the footer are.) Looks at what
// sits under the capsule's middle and walks up to the first solid background.
function lightUnder(box) {
    if (!box) return false;
    const r = box.getBoundingClientRect();
    const hit = document.elementsFromPoint(r.left + r.width / 2, r.top + r.height / 2).find((el) => !el.closest('header'));
    for (let n = hit; n && n !== document.documentElement; n = n.parentElement) {
        const m = getComputedStyle(n).backgroundColor.match(/[\d.]+/g);
        if (m && (m.length < 4 || Number(m[3]) > 0.5)) {
            const [R, G, B] = m.map(Number);
            return (0.2126 * R + 0.7152 * G + 0.0722 * B) / 255 > 0.6;
        }
    }
    return false;
}

const Roll = ({ children }) => (
    <span className="roll"><span>{children}</span><span aria-hidden="true">{children}</span></span>
);

/*
 * The floating glass capsule header.
 *
 * A slim glass pill that floats over the page and shrinks (instead of hiding) once the
 * visitor scrolls: the wordmark tucks away, leaving the hexagon head. A glass highlight
 * follows the pointer between the links, a hexagon marks the current page, a spectrum line
 * along its bottom edge fills as the page is read, and the current section's name flips in
 * at the right. The menu button (every screen size) opens the 3D site menu.
 */
export default function Header() {
    const pathname = usePathname();
    // a section's own pages count too (/news/week/… is still News)
    const current = (item) => Boolean(item.page) && (item.page === pathname || (item.page !== '/' && pathname?.startsWith(`${item.page}/`)));

    const [compact, setCompact] = useState(false);
    const [menuOpen, setMenuOpen] = useState(false);
    const [chapter, setChapter] = useState(null);
    const [light, setLight] = useState(false);
    const [jumpOpen, setJumpOpen] = useState(false);
    const [jumps, setJumps] = useState([]);
    const jumpWrap = useRef(null);
    const capsule = useRef(null);
    const bar = useRef(null);
    const glass = useRef(null);
    const menuButton = useRef(null);
    const closeMenu = () => setMenuOpen(false);
    const openMenu = useCallback(() => setMenuOpen(true), []);

    // shrink once scrolled, and fill the reading line
    useEffect(() => {
        let raf = 0;
        const update = () => {
            raf = 0;
            if (document.documentElement.style.overflow === 'hidden') return; // menu open: page frozen
            const y = window.scrollY;
            const max = document.documentElement.scrollHeight - window.innerHeight;
            setCompact(y > 80);
            setLight(lightUnder(capsule.current));
            if (bar.current) bar.current.style.transform = `scaleX(${max > 0 ? Math.min(1, y / max) : 0})`;
        };
        const onScroll = () => { if (!raf) raf = requestAnimationFrame(update); };
        update();
        window.addEventListener('scroll', onScroll, { passive: true });
        window.addEventListener('resize', onScroll);
        return () => {
            cancelAnimationFrame(raf);
            window.removeEventListener('scroll', onScroll);
            window.removeEventListener('resize', onScroll);
        };
    }, [pathname]);

    // the current section's name, from the corner progress button (components/Motion/ScrollProgress)
    useEffect(() => {
        const on = (e) => setChapter(e.detail);
        setChapter(window.__bbChapter || null);
        window.addEventListener('bb:chapter', on);
        return () => window.removeEventListener('bb:chapter', on);
    }, []);

    // A new page closes the menu
    useEffect(() => { setMenuOpen(false); setJumpOpen(false); }, [pathname]);

    // the section list closes with Escape, a click elsewhere, the menu, or the capsule growing back
    useEffect(() => { if (menuOpen || !compact) setJumpOpen(false); }, [menuOpen, compact]);
    useEffect(() => {
        if (!jumpOpen) return undefined;
        const onKey = (e) => { if (e.key === 'Escape') { setJumpOpen(false); jumpWrap.current?.querySelector('button')?.focus(); } };
        const onDown = (e) => { if (!jumpWrap.current?.contains(e.target)) setJumpOpen(false); };
        window.addEventListener('keydown', onKey);
        window.addEventListener('pointerdown', onDown);
        return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('pointerdown', onDown); };
    }, [jumpOpen]);

    // every section of this page, in order (the same list the progress button counts)
    const toggleJumps = () => {
        if (!jumpOpen) setJumps([...document.querySelectorAll('[data-chapter]')].map((el) => ({ name: el.getAttribute('data-chapter'), el })));
        setJumpOpen((o) => !o);
    };
    const jumpTo = (el) => {
        setJumpOpen(false);
        const target = el.closest('.pin-spacer') || el; // a pinned section starts where its spacer does
        const y = target.getBoundingClientRect().top + (window.__lenis?.scroll ?? window.scrollY);
        if (window.__lenis) window.__lenis.scrollTo(y, { duration: 1.4 });
        else window.scrollTo({ top: y, behavior: 'smooth' });
    };

    // the glass highlight glides to the link under the pointer (or in focus)
    const highlight = (e) => {
        const link = e.target.closest?.(`.${styles.navLink}`);
        const g = glass.current, box = capsule.current;
        if (!link || !g || !box) return;
        const r = link.getBoundingClientRect(), b = box.getBoundingClientRect();
        g.style.setProperty('--x', `${r.left - b.left}px`);
        g.style.setProperty('--w', `${r.width}px`);
        g.classList.add(styles.glassOn);
    };
    const unhighlight = () => glass.current?.classList.remove(styles.glassOn);

    const num = chapter?.index ? String(chapter.index).padStart(2, '0') : '';

    return (
        <header className={`${styles.header} ${compact ? styles.compact : ''} ${menuOpen ? styles.menuIsOpen : ''} ${light && !menuOpen ? styles.light : ''}`}>
            <div ref={capsule} className={styles.capsule}>
                <Link href="/" className={styles.brand} aria-label="Brandtom & Brandter, home" onClick={closeMenu}>
                    {/* the official logo; when the capsule shrinks, the frame narrows to just the head */}
                    <span className={styles.logoClip}>
                        <Image src="/assets/opt/brandtom-logo.webp" alt="" width={560} height={178} className={styles.logo} priority />
                        {/* the same logo with dark lettering, for light sections */}
                        <Image src="/assets/opt/brandtom-logo-dark.webp" alt="" width={560} height={178} className={`${styles.logo} ${styles.logoDark}`} />
                    </span>
                </Link>

                <span ref={glass} className={styles.glass} aria-hidden="true" />
                <nav className={styles.nav} aria-label="Main" onMouseOver={highlight} onFocus={highlight}
                    onMouseLeave={unhighlight} onBlur={unhighlight}>
                    {PAGES.map((item) => {
                        const link = (
                            <Link
                                key={item.href}
                                href={item.href}
                                className={`${styles.navLink} ${current(item) ? styles.active : ''}`}
                                aria-current={current(item) ? 'page' : undefined}
                            >
                                <Roll>{item.label}</Roll>
                            </Link>
                        );
                        return item.hasServices
                            ? <ServicesMenu key={item.href} link={link} hidden={menuOpen} />
                            : link;
                    })}
                </nav>

                <div className={styles.right}>
                    {chapter?.name && (
                        <div ref={jumpWrap} className={styles.jumpWrap}>
                            <button type="button" className={styles.chapter} onClick={toggleJumps}
                                aria-expanded={jumpOpen} aria-label={`Jump to a section (now: ${chapter.name})`}>
                                <span className={styles.chNum} aria-hidden="true">{num}</span>
                                <span aria-hidden="true"><FlapText text={chapter.name} /></span>
                                <svg className={styles.chArrow} width="9" height="6" viewBox="0 0 10 6" aria-hidden="true"><path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
                            </button>
                            <ol className={`${styles.jumps} ${jumpOpen ? styles.jumpsOpen : ''}`} inert={!jumpOpen}>
                                {jumps.map((j, i) => (
                                    <li key={`${j.name}${i}`} style={{ '--i': i }}>
                                        <button type="button" className={`${styles.jump} ${j.name === chapter.name ? styles.jumpOn : ''}`}
                                            onClick={() => jumpTo(j.el)} aria-current={j.name === chapter.name ? 'true' : undefined}>
                                            <span className={styles.jNum}>{String(i + 1).padStart(2, '0')}</span>
                                            {j.name}
                                        </button>
                                    </li>
                                ))}
                            </ol>
                        </div>
                    )}
                    <a href={CONTACT.tel} className={styles.call} aria-label={`Call us on ${CONTACT.phone}`}>
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                            <path d="M20 15.5c-1.25 0-2.45-.2-3.57-.57-.35-.11-.74-.03-1.02.24l-2.2 2.2c-2.83-1.44-5.15-3.75-6.59-6.59l2.2-2.21c.28-.26.36-.65.25-1C8.7 6.45 8.5 5.25 8.5 4c0-.55-.45-1-1-1H4c-.55 0-1 .45-1 1 0 9.39 7.61 17 17 17 .55 0 1-.45 1-1v-3.5c0-.55-.45-1-1-1z" />
                        </svg>
                        <span className={styles.callTip} aria-hidden="true">{CONTACT.phone}</span>
                    </a>
                    <Tilt3D strength={0.25} max={10} className={styles.ctaTilt}>
                        <Link href={BRIEF_HREF} className={`${styles.cta} tilt-face`} onClick={closeMenu}>
                            <span className="tilt-glare" aria-hidden="true" />
                            <span className="tilt-label"><Roll>Let&apos;s Talk</Roll></span>
                        </Link>
                    </Tilt3D>
                    <button
                        ref={menuButton}
                        type="button"
                        className={`${styles.menuBtn} ${menuOpen ? styles.menuBtnOpen : ''}`}
                        onClick={() => setMenuOpen((open) => !open)}
                        aria-label={menuOpen ? 'Close menu' : 'Open menu'}
                        aria-expanded={menuOpen}
                        aria-controls="mobile-menu"
                    >
                        <span className={styles.menuHex} aria-hidden="true" />
                        <span className={styles.menuLines} aria-hidden="true"><span /><span /></span>
                    </button>
                </div>

                <span className={styles.progress} aria-hidden="true"><span ref={bar} /></span>
            </div>

            <MobileMenu open={menuOpen} onClose={closeMenu} onOpen={openMenu} menuButton={menuButton} pathname={pathname} />
        </header>
    );
}
