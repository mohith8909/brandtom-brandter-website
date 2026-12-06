'use client';
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import styles from './ServicesMenu.module.css';
import { SERVICES, serviceHref, briefHref } from '../site';

/*
 * Desktop "Our Services" panel: the eight services as a straight 4 x 2 grid of tiles, in the
 * same order as the Services page, each in its colour. Pointing at (or tabbing to) a tile
 * turns the left side into a preview of that service: what it is, what's included, and a
 * link that opens the project form with that service already picked. While the panel is
 * open, the page behind dims so the menu reads as its own layer.
 *
 * "Our Services" itself stays a normal link. Mouse users open the panel by hovering;
 * keyboard and screen reader users use the small arrow button next to it (a disclosure
 * button, with aria-expanded). Escape, clicking elsewhere, choosing a link or the site
 * menu opening all close it.
 */

const pad = (n) => String(n).padStart(2, '0');

export default function ServicesMenu({ link, hidden }) {
    const [open, setOpen] = useState(false);
    const [active, setActive] = useState(-1);
    const [mounted, setMounted] = useState(false);
    const wrap = useRef(null);
    const button = useRef(null);
    const closeTimer = useRef(0);
    const panelId = useId();

    const show = () => { clearTimeout(closeTimer.current); setOpen(true); };
    // A short delay, so moving the mouse from the link down to the panel doesn't close it
    const hideSoon = () => { clearTimeout(closeTimer.current); closeTimer.current = setTimeout(() => setOpen(false), 200); };
    const close = () => setOpen(false);

    useEffect(() => setMounted(true), []);
    useEffect(() => { if (hidden) setOpen(false); }, [hidden]);
    useEffect(() => { if (!open) setActive(-1); }, [open]);

    useEffect(() => {
        if (!open) return undefined;
        const onKey = (e) => {
            if (e.key !== 'Escape') return;
            setOpen(false);
            if (wrap.current?.contains(document.activeElement)) button.current?.focus();
        };
        const onDown = (e) => { if (!wrap.current?.contains(e.target)) setOpen(false); };
        // Tabbing out of the whole menu closes it
        const onFocusOut = (e) => { if (!wrap.current?.contains(e.relatedTarget)) setOpen(false); };
        const el = wrap.current;
        window.addEventListener('keydown', onKey);
        window.addEventListener('pointerdown', onDown);
        el.addEventListener('focusout', onFocusOut);
        return () => {
            window.removeEventListener('keydown', onKey);
            window.removeEventListener('pointerdown', onDown);
            el.removeEventListener('focusout', onFocusOut);
        };
    }, [open]);

    useEffect(() => () => clearTimeout(closeTimer.current), []);

    const hover = typeof window !== 'undefined' && window.matchMedia('(hover: hover)').matches;
    const s = SERVICES[active];

    return (
        <div
            ref={wrap}
            className={styles.wrap}
            onMouseEnter={hover ? show : undefined}
            onMouseLeave={hover ? hideSoon : undefined}
        >
            {link}
            <button
                ref={button}
                type="button"
                className={`${styles.toggle} ${open ? styles.toggleOpen : ''}`}
                aria-expanded={open}
                aria-controls={panelId}
                aria-label="Show all services"
                onClick={() => (open ? setOpen(false) : show())}
            >
                <svg width="10" height="6" viewBox="0 0 10 6" aria-hidden="true"><path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>

            <div id={panelId} className={`${styles.panel} ${open ? styles.panelOpen : ''}`} inert={!open}>
                <div className={styles.inner}>
                    {/* the service being pointed at, or the overview */}
                    <div className={styles.intro} style={s ? { '--c': s.color } : undefined}>
                        <span className={styles.kicker} key={`k${active}`}>
                            {s ? `${pad(active + 1)} / ${pad(SERVICES.length)}` : 'What we do'}
                        </span>
                        <p className={styles.lead} key={`l${active}`}>
                            {s ? s.name : 'Eight disciplines, one idea carried all the way to impact.'}
                        </p>
                        {s && <p className={styles.blurb} key={`b${active}`}>{s.blurb}</p>}
                        {s?.includes && (
                            <ul className={styles.includes} key={`i${active}`} aria-label="What's included">
                                {s.includes.map((x) => <li key={x}>{x}</li>)}
                            </ul>
                        )}
                        <div className={styles.introLinks}>
                            <Link href={briefHref(s?.slug)} className={styles.cta} onClick={close}>
                                {s ? `Start a ${s.name} project` : 'Start a project'}
                            </Link>
                            <Link href={s ? serviceHref(s.slug) : '/services'} className={styles.all} onClick={close}>
                                {s ? 'Explore' : 'All services'} <span aria-hidden="true">→</span>
                            </Link>
                        </div>
                    </div>

                    <ul className={styles.grid} onMouseLeave={() => setActive(-1)}>
                        {SERVICES.map((svc, i) => (
                            <li key={svc.slug} className={styles.cell} style={{ '--c': svc.color, '--i': i }}>
                                <Link
                                    href={serviceHref(svc.slug)}
                                    className={`${styles.tile} ${active === i ? styles.tileOn : ''}`}
                                    onMouseEnter={() => setActive(i)}
                                    onFocus={() => setActive(i)}
                                    onClick={close}
                                >
                                    <span className={styles.num} aria-hidden="true">{pad(i + 1)}</span>
                                    <span className={styles.name}>{svc.name}</span>
                                    <span className={styles.arrow} aria-hidden="true">→</span>
                                </Link>
                            </li>
                        ))}
                    </ul>
                </div>
            </div>

            {/* the page behind dims while the panel is open (rendered outside the header, so it covers the page) */}
            {mounted && createPortal(<div className={`${styles.scrim} ${open ? styles.scrimOn : ''}`} aria-hidden="true" />, document.body)}
        </div>
    );
}
