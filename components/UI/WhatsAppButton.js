'use client';
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import styles from './WhatsAppButton.module.css';
import WhatsAppIcon from './WhatsAppIcon';
import { CONTACT, WHATSAPP_HELLO, whatsappHref } from '../site';
import { whenIntroDone } from '../Motion/gsap';

/*
 * Floating "Chat on WhatsApp" button.
 *   Phones and tablets: slides in once the intro has finished.
 *   Desktop: appears once the visitor has scrolled half a screen, with a "Chat with us"
 *   label on hover (the back-to-top button sits just above it).
 * It steps aside while the project brief's form is under it (the form has its own
 * WhatsApp link, and the button would cover its fields), and while the phone menu or the 3D
 * story holds the screen. Hidden means hidden for keyboards and screen readers too.
 *
 * The chat opens with a message that fits the page: the service being looked at on the
 * Services page, or the story being read in the news.
 */

const DESKTOP = '(min-width: 1201px)';

// The service card in the middle of the screen on the Services page (the cards stack as
// you scroll, so it's the one on top there); each card's id is its slug
function serviceInView() {
    const card = document.elementsFromPoint(window.innerWidth / 2, window.innerHeight / 2)
        .map((el) => el.closest('article[id][aria-labelledby]'))
        .find(Boolean);
    const fromHash = window.location.hash && document.getElementById(window.location.hash.slice(1));
    return (card || fromHash)?.querySelector('h3')?.textContent?.trim() || null;
}

function messageFor(pathname) {
    if (pathname === '/services') {
        const service = serviceInView();
        if (service) return `Hi Brandtom & Brandter, I'm interested in ${service}. Could we talk about a project?`;
    }
    if (pathname?.startsWith('/news')) {
        const title = document.querySelector('main h1')?.textContent?.trim();
        if (title && pathname !== '/news') return `Hi Brandtom & Brandter, I just read "${title}" on your site and would like to talk.`;
        return 'Hi Brandtom & Brandter, I was reading your news page and would like to talk.';
    }
    return WHATSAPP_HELLO;
}

export default function WhatsAppButton() {
    const pathname = usePathname();
    const [introDone, setIntroDone] = useState(false);
    const [desktop, setDesktop] = useState(false);
    const [scrolled, setScrolled] = useState(false);
    const [briefOnScreen, setBriefOnScreen] = useState(false);

    useEffect(() => whenIntroDone(() => setIntroDone(true)), []);

    useEffect(() => {
        const mq = window.matchMedia(DESKTOP);
        const sync = () => setDesktop(mq.matches);
        sync();
        mq.addEventListener('change', sync);
        const onScroll = () => setScrolled(window.scrollY > window.innerHeight * 0.5);
        onScroll();
        window.addEventListener('scroll', onScroll, { passive: true });
        return () => {
            mq.removeEventListener('change', sync);
            window.removeEventListener('scroll', onScroll);
        };
    }, []);

    // Step aside while the project brief (Contact Us) is behind the button's corner, i.e.
    // in the bottom fifth of the screen, where the button would cover its fields
    useEffect(() => {
        setBriefOnScreen(false);
        let io;
        // the page content renders after this effect on client-side navigation; look again shortly
        const t = setTimeout(() => {
            const brief = document.getElementById('brief');
            if (!brief) return;
            io = new IntersectionObserver(([en]) => setBriefOnScreen(en.isIntersecting), { rootMargin: '-80% 0px 0px 0px' });
            io.observe(brief);
        }, 300);
        return () => { clearTimeout(t); io?.disconnect(); };
    }, [pathname]);

    // staff pages have their own team chat in this corner
    if (pathname?.startsWith('/staff')) return null;

    const shown = introDone && !briefOnScreen && (!desktop || scrolled);

    return (
        <a
            href={CONTACT.whatsapp}
            target="_blank"
            rel="noopener noreferrer"
            className={`${styles.whatsappBtn} ${shown ? styles.shown : ''}`}
            aria-label="Chat with us on WhatsApp"
            data-transition="manual"
            // the message is written at the moment of the click, for whatever is on screen then
            onClick={(e) => { e.currentTarget.href = whatsappHref(messageFor(pathname)); }}
        >
            <WhatsAppIcon size={28} />
            <span className={styles.label} aria-hidden="true">Chat with us</span>
        </a>
    );
}
