import Link from 'next/link';
import { notFound } from 'next/navigation';
import Header from '@/components/Header/Header';
import Footer from '@/components/Footer/Footer';
import { getTake, getTakes, excerpt } from '@/lib/news/takes';
import { SITE_URL, BRIEF_HREF } from '@/components/site';
import styles from './page.module.css';

// Read from content/takes on each visit, so a new or edited take shows straight away
export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }) {
    const take = await getTake((await params).slug);
    if (!take) return { title: 'Not found | Brandtom & Brandter' };
    const description = excerpt(take, 160);
    return {
        title: `${take.title} | The B&B Take`,
        description,
        alternates: { canonical: `/news/take/${take.slug}` },
        openGraph: {
            type: 'article',
            url: `/news/take/${take.slug}`,
            siteName: 'Brandtom & Brandter',
            title: take.title,
            description,
            publishedTime: new Date(take.date).toISOString(),
            authors: [take.author],
        },
        twitter: { card: 'summary_large_image', title: take.title, description },
    };
}

// **bold** and [links](https://…) inside a paragraph; everything else is plain text
function Rich({ text }) {
    const parts = [];
    const re = /\*\*([^*]+)\*\*|\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g;
    let last = 0, m, i = 0;
    while ((m = re.exec(text))) {
        if (m.index > last) parts.push(text.slice(last, m.index));
        if (m[1]) parts.push(<strong key={i++}>{m[1]}</strong>);
        else parts.push(<a key={i++} href={m[3]} target="_blank" rel="noopener noreferrer">{m[2]}</a>);
        last = re.lastIndex;
    }
    if (last < text.length) parts.push(text.slice(last));
    return parts;
}

const fmtDate = (ms) => new Date(ms).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' });

export default async function TakePage({ params }) {
    const take = await getTake((await params).slug);
    if (!take) notFound();
    const others = (await getTakes(4)).filter((t) => t.slug !== take.slug).slice(0, 3);

    const ld = {
        '@context': 'https://schema.org',
        '@type': 'OpinionNewsArticle',
        headline: take.title,
        datePublished: new Date(take.date).toISOString(),
        author: { '@type': 'Person', name: take.author },
        publisher: { '@type': 'Organization', name: 'Brandtom & Brandter', url: SITE_URL },
        mainEntityOfPage: `${SITE_URL}/news/take/${take.slug}`,
        description: excerpt(take, 160),
        ...(take.story && { citation: take.story }),
    };

    return (
        <main id="main-content" className={styles.main}>
            <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, '\\u003c') }} />
            <Header />
            <article className={styles.article}>
                <div className={styles.inner}>
                    <p className={styles.crumbs}>
                        <Link href="/news">News</Link> <span aria-hidden="true">/</span> The B&amp;B Take
                    </p>
                    <span className={styles.eyebrow}><span className={styles.mark} aria-hidden="true">“</span>The B&amp;B Take</span>
                    <h1 className={styles.title}>{take.title}</h1>
                    <p className={styles.byline}>
                        <span className={styles.avatar} aria-hidden="true">{take.author.charAt(0)}</span>
                        <span>
                            <strong>{take.author}</strong>{take.role && <>, {take.role}</>}
                            <br />
                            <time dateTime={new Date(take.date).toISOString()}>{fmtDate(take.date)}</time>
                        </span>
                    </p>

                    {take.story && (
                        <a href={take.story} target="_blank" rel="noopener noreferrer" className={styles.story}>
                            <span className={styles.storyLabel}>The story{take.source && ` · ${take.source}`}</span>
                            <span className={styles.storyTitle}>{take.storyTitle || 'Read the original story'}</span>
                            <span className={styles.storyGo} aria-hidden="true">↗</span>
                            <span className="sr-only"> (opens in a new tab)</span>
                        </a>
                    )}

                    <div className={styles.body}>
                        {take.paragraphs.map((p, i) => <p key={i}><Rich text={p} /></p>)}
                    </div>

                    <div className={styles.cta}>
                        <p>Thinking about a move like this for your brand?</p>
                        <Link href={BRIEF_HREF} className={styles.ctaButton}>Start a project <span aria-hidden="true">→</span></Link>
                    </div>

                    {others.length > 0 && (
                        <aside className={styles.more} aria-labelledby="more-takes">
                            <h2 id="more-takes" className={styles.moreTitle}>More from The B&amp;B Take</h2>
                            <ul className={styles.moreList}>
                                {others.map((t) => (
                                    <li key={t.slug}>
                                        <Link href={`/news/take/${t.slug}`} className={styles.moreLink}>
                                            <span>{t.title}</span>
                                            <time dateTime={new Date(t.date).toISOString()}>{fmtDate(t.date)}</time>
                                        </Link>
                                    </li>
                                ))}
                            </ul>
                        </aside>
                    )}

                    <p className={styles.back}><Link href="/news">← All news</Link></p>
                </div>
            </article>
            <Footer />
        </main>
    );
}
