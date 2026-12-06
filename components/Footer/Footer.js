'use client';
import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Instagram, Facebook, Linkedin, ArrowUpRight, ChevronDown } from 'lucide-react';
import styles from './Footer.module.css';
import Link from 'next/link';
import Image from 'next/image';
import LetsTalk from './LetsTalk';
import TextPressure from './bits/TextPressure';
import SpotlightCard from './bits/SpotlightCard';
import LineLinks from './bits/LineLinks';
import GlassIcons from './bits/GlassIcons';
import { PAGES, SERVICES, SOCIALS, CONTACT, OFFICES, BRIEF_HREF, serviceHref } from '../site';

const SOCIAL_ICONS = {
    Instagram: { Icon: Instagram, color: 'linear-gradient(135deg, var(--c-coral), var(--c-magenta))' },
    Facebook: { Icon: Facebook, color: 'var(--c-blue)' },
    LinkedIn: { Icon: Linkedin, color: 'var(--c-royal)' },
};
const OFFICE_COLORS = ['var(--c-coral)', 'var(--c-blue)'];

/*
 * Footer: the "Let's talk" finale (optional), then a site map, so whoever reaches the
 * bottom of any page can go anywhere from there. Each way to reach us appears once:
 * the office cards carry the phone numbers and emails, Connect carries WhatsApp and
 * socials. On phones the three link lists fold away under their titles.
 * Back to top is the floating hexagon (ScrollProgress); the footer lifts it, and the
 * WhatsApp button, clear of the bottom bar.
 */

function useIsPhone() {
    const [phone, setPhone] = useState(false);
    useEffect(() => {
        const mq = window.matchMedia('(max-width: 560px)');
        const on = () => setPhone(mq.matches);
        on();
        mq.addEventListener('change', on);
        return () => mq.removeEventListener('change', on);
    }, []);
    return phone;
}

// the time in India, shown on the office cards (after mount, so the server and the
// browser render the same first frame)
function useIndiaTime() {
    const [time, setTime] = useState('');
    useEffect(() => {
        const fmt = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' });
        const tick = () => setTime(fmt.format(new Date()).replace(/\s?(am|pm)$/i, (m) => ` ${m.trim().toUpperCase()}`));
        tick();
        const id = setInterval(tick, 15000);
        return () => clearInterval(id);
    }, []);
    return time;
}

function Section({ id, title, phone, open, onToggle, children, className = '' }) {
    return (
        <nav className={`${styles.col} ${phone && !open ? styles.closed : ''} ${className}`} aria-labelledby={id}>
            <h2 id={id} className={styles.colTitle}>
                {phone ? (
                    <button type="button" className={styles.toggle} aria-expanded={open} aria-controls={`${id}-list`} onClick={onToggle}>
                        {title}
                        <ChevronDown size={18} aria-hidden="true" className={styles.chev} />
                    </button>
                ) : title}
            </h2>
            <div id={`${id}-list`} className={styles.fold}>
                <div className={styles.foldInner}>{children}</div>
            </div>
        </nav>
    );
}

export default function Footer({ hideCta = false }) {
    const pathname = usePathname();
    const phone = useIsPhone();
    const time = useIndiaTime();
    const [open, setOpen] = useState(null);
    const bar = useRef(null);
    const toggle = (k) => setOpen((o) => (o === k ? null : k));

    // lift the floating buttons (back to top, WhatsApp) clear of the bottom bar
    useEffect(() => {
        const el = bar.current;
        const html = document.documentElement;
        let raf = 0;
        const update = () => {
            raf = 0;
            const overlap = window.innerHeight - el.getBoundingClientRect().top;
            const lift = Math.max(0, Math.min(overlap - 8, 240));
            html.style.setProperty('--float-lift', `${lift.toFixed(0)}px`);
        };
        const onScroll = () => { if (!raf) raf = requestAnimationFrame(update); };
        update();
        window.addEventListener('scroll', onScroll, { passive: true });
        window.addEventListener('resize', onScroll);
        return () => {
            cancelAnimationFrame(raf);
            window.removeEventListener('scroll', onScroll);
            window.removeEventListener('resize', onScroll);
            html.style.removeProperty('--float-lift');
        };
    }, []);

    const company = PAGES.map((p) => ({
        href: p.href,
        label: p.label,
        current: p.page ? (p.page === '/' ? pathname === '/' : pathname?.startsWith(p.page)) : false,
    })).concat([{ href: '/privacy', label: 'Privacy', current: pathname === '/privacy' }]);
    const services = SERVICES.map((s) => ({ href: serviceHref(s.slug), label: s.name, color: s.color }));
    const connect = [
        { href: BRIEF_HREF, label: 'Start a project' },
        { href: CONTACT.whatsapp, label: 'WhatsApp us', external: true, color: '#25D366' },
    ];
    const socials = SOCIALS.map((s) => ({
        href: s.href,
        label: s.label,
        color: SOCIAL_ICONS[s.label].color,
        icon: (() => { const { Icon } = SOCIAL_ICONS[s.label]; return <Icon strokeWidth={1.9} />; })(),
    }));

    return (
        <footer className={styles.footer} id="contact" data-chapter="Contact">
            {!hideCta && <LetsTalk />}

            <div className={`container ${styles.mapWrap}`}>
                <div className={styles.map}>
                    <div className={styles.brand}>
                        <Link href="/" className={styles.logoLink} aria-label={`${CONTACT.company}, home`}>
                            <Image src="/assets/opt/brandtom-logo-dark.webp" alt="" width={560} height={178} className={styles.logo} />
                        </Link>
                        <p className={styles.tagline}>From Thoughts to Impact.</p>
                        <p className={styles.status}>
                            <span className={styles.statusDot} aria-hidden="true" />
                            Open for projects · replies within a working day
                        </p>
                        <div className={styles.recognition}>
                            <span className={styles.recognitionLabel}>Recognised by</span>
                            <Image
                                src="/assets/opt/dpiit-startup-india.webp"
                                alt="DPIIT Startup India recognised startup"
                                width={480}
                                height={177}
                                className={styles.recognitionLogo}
                            />
                        </div>
                    </div>

                    <Section id="footer-company" title="Company" phone={phone} open={open === 'company'} onToggle={() => toggle('company')}>
                        <LineLinks items={company} />
                    </Section>
                    <Section id="footer-services" title="Services" phone={phone} open={open === 'services'} onToggle={() => toggle('services')}>
                        <LineLinks items={services} />
                    </Section>
                    <Section id="footer-connect" title="Connect" phone={phone} open={open === 'connect'} onToggle={() => toggle('connect')}>
                        <LineLinks items={connect} />
                        <GlassIcons items={socials} className={styles.socials} />
                    </Section>
                </div>

                <div className={styles.offices}>
                    {OFFICES.map((o, i) => (
                        <SpotlightCard key={o.city} color={OFFICE_COLORS[i % OFFICE_COLORS.length]} className={styles.office}>
                            <address className={styles.address}>
                                <span className={styles.officeHead}>
                                    <span className={styles.city}>{o.city}</span>
                                    <span className={styles.officeLabel}>{o.label}</span>
                                    {time && <span className={styles.time}>{time} IST</span>}
                                </span>
                                <span className={styles.street}>{o.address}</span>
                                <span className={styles.ways}>
                                    <a href={o.tel} className={styles.phoneBtn}>{o.phone}</a>
                                    <a href={`mailto:${o.email}`} className={styles.mail}>{o.email}</a>
                                </span>
                                <a href={o.maps} target="_blank" rel="noopener noreferrer" className={styles.directions}>
                                    Get directions <ArrowUpRight size={15} aria-hidden="true" />
                                    <span className="sr-only"> to the {o.city} office (opens Google Maps)</span>
                                </a>
                            </address>
                        </SpotlightCard>
                    ))}
                </div>

                <div ref={bar} className={styles.bar}>
                    <p className={styles.copy}>
                        © {new Date().getFullYear()} {CONTACT.company} · Chennai · Kochi
                    </p>
                </div>
            </div>

            <TextPressure text="BRANDTOM & BRANDTER" className={styles.wordmark} />
        </footer>
    );
}
