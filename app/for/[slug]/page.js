import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import Header from '@/components/Header/Header';
import Footer from '@/components/Footer/Footer';
import { CONTACT, whatsappHref } from '@/components/site';
import { readSession, SESSION_COOKIE } from '@/lib/staff/auth';
import { leadForSlug, getLead, okSlug } from '@/lib/beebird/store';
import ViewBeacon from './ViewBeacon';
import styles from './page.module.css';

/*
 * A page BeeBird made for one company, linked from the first email: three ideas built on
 * their news, one result of ours, and an easy way to book a call. Only live once a staff
 * member approved it; staff can preview it before. Never listed or indexed.
 */

export const dynamic = 'force-dynamic';

export const metadata = {
    title: 'Ideas for you | Brandtom & Brandter',
    robots: { index: false, follow: false, nocache: true },
};

// BeeBird now lives in the CRM (CRM_URL, e.g. https://crm.brandtomandbrandter.com);
// pages it published are read from there. Records still on this site win.
async function fromCrm(slug) {
    const base = (process.env.CRM_URL || '').replace(/\/+$/, '');
    if (!base) return null;
    try {
        const res = await fetch(`${base}/api/beebird/pitch/${slug}`, { cache: 'no-store', signal: AbortSignal.timeout(8000) });
        if (!res.ok) return null;
        const { pitch } = await res.json();
        return pitch ? { company: pitch.company, owner: pitch.owner, ownerName: pitch.ownerName, pitch: { ...pitch, slug, published: true } } : null;
    } catch {
        return null;
    }
}

const first = (name) => String(name || '').trim().split(/\s+/)[0] || '';
const paragraphs = (t) => String(t || '').split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);

export default async function PitchPage({ params }) {
    const { slug } = await params;
    if (!okSlug(slug)) notFound();
    const key = await leadForSlug(slug);
    const rec = (key ? await getLead(key) : null) || (await fromCrm(slug));
    const jar = await cookies();
    const staff = readSession(jar.get(SESSION_COOKIE)?.value);
    if (!rec?.pitch || rec.pitch.slug !== slug || (!rec.pitch.published && !staff)) notFound();
    const p = rec.pitch;
    const sender = rec.ownerName || '';
    const mail = `mailto:${rec.owner}?subject=${encodeURIComponent(`A call about ${rec.company}`)}`;
    const brief = `/contact-us?company=${encodeURIComponent(rec.company)}#brief`;

    return (
        <main id="main-content" className={styles.main}>
            <Header />
            {!p.published && (
                <p className={styles.preview} role="status">Preview for staff: this page isn’t live until the emails are approved.</p>
            )}
            <section className={styles.hero} data-chapter="For you">
                <span className={styles.label}>Made for {rec.company}</span>
                <h1 className={styles.title}>{p.headline || `Ideas for ${rec.company}`}</h1>
                {paragraphs(p.intro).map((t, i) => <p key={i} className={styles.lead}>{t}</p>)}
            </section>

            <section className={styles.ideas} aria-labelledby="ideas-h">
                <h2 id="ideas-h" className={styles.sectionTitle}>Three ideas</h2>
                <ol className={styles.ideaList}>
                    {(p.ideas || []).filter((x) => x.title || x.body).map((x, i) => (
                        <li key={i} className={styles.idea}>
                            <span className={styles.num} aria-hidden="true">0{i + 1}</span>
                            <h3>{x.title}</h3>
                            {paragraphs(x.body).map((t, j) => <p key={j}>{t}</p>)}
                        </li>
                    ))}
                </ol>
            </section>

            {p.proof && (
                <section className={styles.proof} aria-label="Work we’ve done">
                    <span className={styles.label}>From our work</span>
                    {paragraphs(p.proof).map((t, i) => <p key={i}>{t}</p>)}
                </section>
            )}

            <section className={styles.cta} aria-labelledby="cta-h">
                <h2 id="cta-h" className={styles.ctaTitle}>{p.closing || 'Worth a 20-minute call?'}</h2>
                <div className={styles.ctaRow}>
                    <a className={styles.primary} href={mail}>Book a 20-minute call{sender ? ` with ${first(sender)}` : ''}</a>
                    <Link className={styles.secondary} href={brief}>Tell us about your project</Link>
                    <a className={styles.secondary} href={whatsappHref(`Hi Brandtom & Brandter, about the ideas for ${rec.company}.`)} target="_blank" rel="noopener noreferrer">WhatsApp us</a>
                </div>
                <p className={styles.small}>{sender ? `${sender} · ` : ''}{CONTACT.company} · {CONTACT.phone}</p>
            </section>
            <Footer />
            {p.published && !staff && <ViewBeacon slug={slug} />}
        </main>
    );
}
