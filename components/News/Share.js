'use client';
import { useEffect, useRef, useState } from 'react';
import styles from './Share.module.css';

/*
 * Sharing: WhatsApp, LinkedIn, X and "copy link", plus the phone's own share sheet
 * where there is one.
 *   <ShareBar url title />   a row of buttons (week roundups, takes, tracker pages)
 *   <ShareMenu url title />  one small button that opens the same choices (story cards)
 */

const absolute = (url) => (typeof window !== 'undefined' && url.startsWith('/') ? `${window.location.origin}${url}` : url);

const targets = (url, title, via) => {
    const u = encodeURIComponent(url);
    const text = via ? `${title} (via ${via})` : title;
    return [
        { id: 'whatsapp', label: 'WhatsApp', href: `https://wa.me/?text=${encodeURIComponent(`${text}\n${url}`)}`, icon: <WhatsAppIcon /> },
        { id: 'linkedin', label: 'LinkedIn', href: `https://www.linkedin.com/sharing/share-offsite/?url=${u}`, icon: <LinkedInIcon /> },
        { id: 'x', label: 'X', href: `https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${u}`, icon: <XIcon /> },
    ];
};

function useCopy() {
    const [copied, setCopied] = useState(false);
    const timer = useRef(0);
    useEffect(() => () => clearTimeout(timer.current), []);
    const copy = async (url) => {
        try { await navigator.clipboard.writeText(url); } catch {
            // older browsers: a hidden text box
            const ta = Object.assign(document.createElement('textarea'), { value: url });
            document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove();
        }
        setCopied(true);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setCopied(false), 1800);
    };
    return [copied, copy];
}

/** A row of share buttons for a page */
export function ShareBar({ url, title, via, label = 'Share' }) {
    const [copied, copy] = useCopy();
    const [full, setFull] = useState(url);
    useEffect(() => setFull(absolute(url)), [url]);
    return (
        <div className={styles.bar} role="group" aria-label={label}>
            <span className={styles.barLabel}>{label}</span>
            {targets(full, title, via).map((t) => (
                <a key={t.id} href={t.href} target="_blank" rel="noopener noreferrer" className={`${styles.btn} ${styles[t.id]}`} data-transition="manual">
                    {t.icon}<span>{t.label}</span><span className="sr-only"> (opens in a new tab)</span>
                </a>
            ))}
            <button type="button" className={`${styles.btn} ${styles.copy}`} onClick={() => copy(full)}>
                <LinkIcon /><span aria-live="polite">{copied ? 'Copied' : 'Copy link'}</span>
            </button>
        </div>
    );
}

/** One small share button that opens the choices (used on story cards) */
export function ShareMenu({ url, title, via, className = '' }) {
    const [open, setOpen] = useState(false);
    const [copied, copy] = useCopy();
    const root = useRef(null);

    useEffect(() => {
        if (!open) return undefined;
        const away = (e) => { if (!root.current?.contains(e.target)) setOpen(false); };
        const esc = (e) => { if (e.key === 'Escape') { setOpen(false); root.current?.querySelector('button')?.focus(); } };
        document.addEventListener('pointerdown', away);
        document.addEventListener('keydown', esc);
        return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc); };
    }, [open]);

    const toggle = async () => {
        // phones: the system share sheet (WhatsApp, Instagram, messages…) in one tap
        if (navigator.share && window.matchMedia('(pointer: coarse)').matches) {
            try { await navigator.share({ title, text: via ? `${title} (via ${via})` : title, url }); } catch { /* closed */ }
            return;
        }
        setOpen((o) => !o);
    };

    return (
        // outer box: placed by the caller (className); inner box: anchors the menu
        <div className={className}>
        <div ref={root} className={styles.menuWrap}>
            <button type="button" className={styles.trigger} onClick={toggle} aria-expanded={open} aria-label={`Share: ${title}`}>
                <ShareIcon />
            </button>
            {open && (
                <div className={styles.menu} role="menu">
                    {targets(url, title, via).map((t) => (
                        <a key={t.id} role="menuitem" href={t.href} target="_blank" rel="noopener noreferrer" className={styles.item} data-transition="manual" onClick={() => setOpen(false)}>
                            <span className={`${styles.itemIcon} ${styles[t.id]}`}>{t.icon}</span>{t.label}
                        </a>
                    ))}
                    <button type="button" role="menuitem" className={styles.item} onClick={() => copy(url)}>
                        <span className={`${styles.itemIcon} ${styles.copy}`}><LinkIcon /></span>
                        <span aria-live="polite">{copied ? 'Link copied' : 'Copy link'}</span>
                    </button>
                </div>
            )}
        </div>
        </div>
    );
}

/* ---------- icons ---------- */
const Svg = ({ children, size = 16 }) => <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">{children}</svg>;
function ShareIcon() {
    return <Svg size={17}><path d="M18 16.1c-.8 0-1.5.3-2 .8l-7.1-4.1c.1-.3.1-.5.1-.8s0-.5-.1-.8l7-4.1c.5.5 1.3.8 2.1.8 1.7 0 3-1.3 3-3s-1.3-3-3-3-3 1.3-3 3c0 .3 0 .5.1.8L8 9.8C7.5 9.3 6.8 9 6 9c-1.7 0-3 1.3-3 3s1.3 3 3 3c.8 0 1.5-.3 2-.8l7.1 4.2c-.1.2-.1.4-.1.6 0 1.6 1.3 2.9 2.9 2.9s2.9-1.3 2.9-2.9-1.2-2.9-2.8-2.9z" /></Svg>;
}
function WhatsAppIcon() {
    return <Svg><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm5.3 14.1c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .2-3.3-.7-2.8-1.1-4.6-4-4.7-4.2-.1-.2-1.1-1.5-1.1-2.9 0-1.4.7-2 1-2.3.3-.3.6-.3.8-.3h.6c.2 0 .4 0 .6.5l.9 2.1c.1.2.1.4 0 .5l-.3.5-.4.5c-.1.1-.3.3-.1.6.2.3.8 1.3 1.7 2.1 1.2 1 2.1 1.3 2.4 1.5.3.1.5.1.6-.1l.9-1c.2-.3.4-.2.6-.1l2 1c.3.1.5.2.5.3.1.2.1.7-.1 1.3z" /></Svg>;
}
function LinkedInIcon() {
    return <Svg><path d="M20.4 2H3.6C2.7 2 2 2.7 2 3.6v16.8c0 .9.7 1.6 1.6 1.6h16.8c.9 0 1.6-.7 1.6-1.6V3.6c0-.9-.7-1.6-1.6-1.6zM8 19H5V9.5h3V19zM6.5 8.2a1.7 1.7 0 1 1 0-3.5 1.7 1.7 0 0 1 0 3.5zM19 19h-3v-4.6c0-1.1 0-2.5-1.5-2.5S12.8 13 12.8 14.3V19h-3V9.5h2.8v1.3h.1c.4-.7 1.4-1.5 2.8-1.5 3 0 3.5 2 3.5 4.5V19z" /></Svg>;
}
function XIcon() {
    return <Svg size={14}><path d="M17.8 3h3.1l-6.8 7.7L22 21h-6.2l-4.9-6.4L5.3 21H2.2l7.2-8.3L2 3h6.4l4.4 5.8L17.8 3zm-1.1 16.2h1.7L7.4 4.7H5.6l11.1 14.5z" /></Svg>;
}
function LinkIcon() {
    return <Svg><path d="M10.6 13.4a1 1 0 0 1 0-1.4l3.5-3.5a3 3 0 1 1 4.2 4.2l-2 2a1 1 0 1 1-1.4-1.4l2-2a1 1 0 1 0-1.4-1.4L12 13.4a1 1 0 0 1-1.4 0zm2.8-2.8a1 1 0 0 1 0 1.4l-3.5 3.5a3 3 0 1 1-4.2-4.2l2-2a1 1 0 1 1 1.4 1.4l-2 2a1 1 0 1 0 1.4 1.4L12 10.6a1 1 0 0 1 1.4 0z" /></Svg>;
}
