import Link from 'next/link';
import { notFound } from 'next/navigation';
import Subpage from '@/components/News/Subpage';
import { getWeek, listWeeks, weekId, weekRange, weekLabel } from '@/lib/news/store';
import { getTakes } from '@/lib/news/takes';
import { SITE_URL } from '@/components/site';
import styles from '@/components/News/Trackers.module.css';

export const dynamic = 'force-dynamic';

const DAY = 24 * 60 * 60 * 1000;

export async function generateMetadata({ params }) {
    const { week } = await params;
    const label = weekLabel(week);
    if (!label) return { title: 'Not found | Brandtom & Brandter' };
    const title = `This week in brands: ${label}`;
    const description = `The week's top campaigns, new brand ambassadors, agency wins and startup launches in India (${label}), picked by Brandtom & Brandter.`;
    return {
        title: `${title} | Brandtom & Brandter`,
        description,
        alternates: { canonical: `/news/week/${week}` },
        openGraph: { type: 'article', url: `/news/week/${week}`, siteName: 'Brandtom & Brandter', title, description },
        twitter: { card: 'summary_large_image', title, description },
    };
}

const COLORS = ['var(--c-coral)', 'var(--c-blue)', 'var(--c-magenta)', 'var(--c-plum)', 'var(--c-royal)', 'var(--c-lime)'];

function StoryCard({ s }) {
    return (
        <article className={styles.card}>
            {s.image && (
                <div className={styles.cardImg}>
                    {/* eslint-disable-next-line @next/next/no-img-element -- publishers' pictures */}
                    <img src={s.image} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" />
                </div>
            )}
            <p className={styles.cardSource}>{s.source}</p>
            <h3 className={styles.cardTitle}>
                <a href={s.link} target="_blank" rel="noopener noreferrer">
                    {s.title}<span className="sr-only"> (opens in a new tab)</span>
                </a>
            </h3>
            {s.also?.length > 0 && <p className={styles.cardAlso}>Also covered by {s.also.map((a) => a.source).join(', ')}</p>}
        </article>
    );
}

function Section({ title, color, link, children }) {
    return (
        <section className={styles.section} style={{ '--c': color }} aria-label={title}>
            <div className={styles.sectionHead}>
                <h2 className={styles.sectionTitle}>{title}</h2>
                {link}
            </div>
            {children}
        </section>
    );
}

export default async function WeekPage({ params }) {
    const { week } = await params;
    const range = weekRange(week);
    if (!range) notFound();
    const data = await getWeek(week);
    if (!data) notFound();
    const weeks = await listWeeks();
    const prevId = weekId(range.start - DAY);
    const nextId = weekId(range.end + DAY);
    const hasPrev = weeks.some((w) => w.id === prevId);
    const hasNext = range.end <= Date.now();
    const takes = (await getTakes(20).catch(() => [])).filter((t) => t.date >= range.start && t.date < range.end);
    const title = data.current ? 'This week in brands' : `The week in brands`;

    const ld = {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: `${title}: ${data.label}`,
        url: `${SITE_URL}/news/week/${week}`,
        publisher: { '@type': 'Organization', name: 'Brandtom & Brandter', url: SITE_URL },
        mainEntity: {
            '@type': 'ItemList',
            itemListElement: [...data.campaigns, ...data.brands].slice(0, 15).map((s, i) => ({ '@type': 'ListItem', position: i + 1, url: s.link, name: s.title })),
        },
    };

    const quiet = (what) => <p className={styles.quiet}>No {what} reported {data.current ? 'so far this week' : 'this week'}.</p>;

    return (
        <Subpage
            eyebrow="Weekly roundup"
            title={title}
            lede={`${data.label}${data.current ? ', so far' : ''}. The week's top campaigns, new brand faces, agency wins and startup launches, in one page.`}
            shareUrl={`/news/week/${week}`}
            shareTitle={`${title}: ${data.label}`}
            current="/news/week"
            jsonLd={ld}
        >
            <nav className={styles.weekNav} aria-label="Other weeks">
                {hasPrev ? <Link href={`/news/week/${prevId}`}>← Previous week</Link> : <span aria-hidden="true">← Previous week</span>}
                {hasNext ? <Link href={`/news/week/${nextId}`}>Next week →</Link> : null}
                {!data.current && <Link href="/news/week">This week</Link>}
            </nav>

            <div className={styles.stats}>
                <div className={styles.stat}><b>{data.counts.campaigns}</b><span>campaigns &amp; ads</span></div>
                <div className={styles.stat}><b>{data.ambassadors.length}</b><span>new brand faces</span></div>
                <div className={styles.stat}><b>{data.mandates.length}</b><span>agency wins</span></div>
                <div className={styles.stat}><b>{data.launches.length}</b><span>startup launches</span></div>
            </div>

            {takes.length > 0 && (
                <Section title="The B&B Take" color="var(--c-coral)">
                    <ul className={styles.people}>
                        {takes.map((t) => (
                            <li key={t.slug} className={styles.person}>
                                <span className={styles.hex} aria-hidden="true">“</span>
                                <span><b><Link href={`/news/take/${t.slug}`}>{t.title}</Link></b><span>{t.author}</span></span>
                            </li>
                        ))}
                    </ul>
                </Section>
            )}

            <Section title="Campaigns of the week" color="var(--c-coral)" link={<Link href="/news?topic=campaigns" className={styles.sectionLink}>All campaigns</Link>}>
                {data.campaigns.length ? <div className={styles.cards}>{data.campaigns.map((s) => <StoryCard key={s.link} s={s} />)}</div> : quiet('campaigns')}
            </Section>

            <Section title="New brand faces" color="var(--c-magenta)" link={<Link href="/news/ambassadors" className={styles.sectionLink}>Ambassador tracker</Link>}>
                {data.ambassadors.length ? (
                    <ul className={styles.people}>
                        {data.ambassadors.map((e, i) => (
                            <li key={`${e.brand}|${e.person}`} className={styles.person}>
                                <span className={styles.hex} style={{ '--c': COLORS[i % COLORS.length] }} aria-hidden="true">{e.person.charAt(0)}</span>
                                <span>
                                    <b><a href={e.sources[0].link} target="_blank" rel="noopener noreferrer">{e.person}<span className="sr-only"> (opens in a new tab)</span></a></b>
                                    <span>for {e.brand}</span>
                                </span>
                            </li>
                        ))}
                    </ul>
                ) : quiet('new brand ambassadors')}
            </Section>

            <Section title="Agency wins" color="var(--c-blue)" link={<Link href="/news/mandates" className={styles.sectionLink}>Mandate tracker</Link>}>
                {data.mandates.length ? (
                    <ul className={styles.people}>
                        {data.mandates.map((e, i) => (
                            <li key={`${e.agency}|${e.brand}`} className={styles.person}>
                                <span className={styles.hex} style={{ '--c': COLORS[(i + 1) % COLORS.length] }} aria-hidden="true">{e.agency.replace(/[^\p{L}\p{N}]/gu, '').charAt(0).toUpperCase()}</span>
                                <span>
                                    <b><a href={e.sources[0].link} target="_blank" rel="noopener noreferrer">{e.agency}<span className="sr-only"> (opens in a new tab)</span></a></b>
                                    <span>{e.kind ? `${e.kind} mandate` : 'mandate'} for {e.brand}</span>
                                </span>
                            </li>
                        ))}
                    </ul>
                ) : quiet('agency mandates')}
            </Section>

            <Section title="New startups" color="var(--c-plum)" link={<Link href="/news?topic=launches" className={styles.sectionLink}>All new startups</Link>}>
                {data.launches.length ? <div className={styles.cards}>{data.launches.map((s) => <StoryCard key={s.link} s={s} />)}</div> : quiet('startup launches')}
            </Section>

            <Section title="Biggest brand stories" color="var(--c-lime)" link={<Link href="/news?topic=brands" className={styles.sectionLink}>All brand news</Link>}>
                {data.brands.length ? <div className={styles.cards}>{data.brands.map((s) => <StoryCard key={s.link} s={s} />)}</div> : quiet('brand stories')}
            </Section>

            {weeks.length > 1 && (
                <Section title="Past weeks" color="var(--c-royal)">
                    <div className={styles.archive}>
                        {weeks.filter((w) => w.id !== week).map((w) => <Link key={w.id} href={`/news/week/${w.id}`}>{w.label}</Link>)}
                    </div>
                </Section>
            )}
        </Subpage>
    );
}
