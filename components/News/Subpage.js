import Link from 'next/link';
import Header from '../Header/Header';
import Footer from '../Footer/Footer';
import { ShareBar } from './Share';
import styles from './Trackers.module.css';

/*
 * The frame shared by the News page's extra pages (the trackers and the weekly
 * roundups): breadcrumb, heading, share buttons, content, and links to the others.
 */

const RELATED = [
    { href: '/news/week', label: 'This week in brands', text: 'Campaigns, new faces, agency wins and launches, every week' },
    { href: '/news/ambassadors', label: 'Brand ambassador tracker', text: 'Who is the new face of which brand' },
    { href: '/news/mandates', label: 'Agency mandate tracker', text: 'Which agency won which account' },
];

export default function Subpage({ eyebrow, title, lede, meta, shareUrl, shareTitle, current, children, jsonLd }) {
    return (
        <main id="main-content" className={styles.main}>
            {jsonLd && (
                <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
            )}
            <Header />
            <section className={styles.page} data-chapter={eyebrow}>
                <div className="container">
                    <p className={styles.crumbs}>
                        <Link href="/news">News</Link> <span aria-hidden="true">/</span> {eyebrow}
                    </p>
                    <span className={styles.eyebrow}>{eyebrow}</span>
                    <h1 className={styles.title}>{title}</h1>
                    {lede && <p className={styles.lede}>{lede}</p>}
                    {meta && <p className={styles.meta}>{meta}</p>}
                    <div className={styles.share}>
                        <ShareBar url={shareUrl} title={shareTitle || title} via="Brandtom & Brandter" />
                    </div>

                    {children}

                    <nav className={styles.related} aria-label="More from the newsroom">
                        <h2 className={styles.relatedTitle}>More from the newsroom</h2>
                        <ul>
                            {RELATED.filter((r) => r.href !== current).map((r) => (
                                <li key={r.href}>
                                    <Link href={r.href} className={styles.relatedLink}>
                                        <strong>{r.label}</strong>
                                        <span>{r.text}</span>
                                        <span className={styles.relatedGo} aria-hidden="true">→</span>
                                    </Link>
                                </li>
                            ))}
                            <li>
                                <Link href="/news" className={styles.relatedLink}>
                                    <strong>All news</strong>
                                    <span>Live brand, startup, company and real estate news</span>
                                    <span className={styles.relatedGo} aria-hidden="true">→</span>
                                </Link>
                            </li>
                        </ul>
                    </nav>
                </div>
            </section>
            <Footer />
        </main>
    );
}
