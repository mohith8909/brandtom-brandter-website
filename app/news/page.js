import { Suspense } from 'react';
import Header from '@/components/Header/Header';
import Footer from '@/components/Footer/Footer';
import NewsHub from '@/components/News/NewsHub';
import { getNews, getExtras, normaliseQuery } from '@/lib/news/store';
import { getTakes, excerpt } from '@/lib/news/takes';
import { TOPICS } from '@/lib/news/feeds';
import { SITE_URL } from '@/components/site';
import styles from './page.module.css';

// Rendered on each visit from the server's collected list, so the first stories arrive
// with the page (fast, and readable by search engines). Searching and refreshing then
// happen in the browser through /api/news.
export const dynamic = 'force-dynamic';

const DESCRIPTION = 'Live news about brands, campaigns, startups, companies and real estate in India, with the Brandtom & Brandter take on the stories that matter. Search any company or brand.';

export async function generateMetadata({ searchParams }) {
    const sp = await searchParams;
    const q = normaliseQuery(sp?.q);
    const filtered = Boolean(q) || (sp?.topic && sp.topic !== 'all');
    return {
        title: q ? `${q} news | Brandtom & Brandter` : 'News | Brandtom & Brandter',
        description: DESCRIPTION,
        // every search or tab is the same page underneath: one address for search engines,
        // and search results kept out of them (they change by the hour)
        alternates: { canonical: '/news' },
        robots: filtered ? { index: false, follow: true } : undefined,
        openGraph: {
            type: 'website',
            url: '/news',
            siteName: 'Brandtom & Brandter',
            title: q ? `${q} in the news` : 'News | Brandtom & Brandter',
            description: DESCRIPTION,
        },
        twitter: { card: 'summary_large_image', title: 'News | Brandtom & Brandter', description: DESCRIPTION },
    };
}

// Structured data: the page as a collection of the latest stories (and our takes)
function jsonLd(initial, takes) {
    const items = [
        ...takes.map((t) => ({ url: `${SITE_URL}/news/take/${t.slug}`, name: t.title })),
        ...(initial?.items || []).slice(0, 10).map((s) => ({ url: s.link, name: s.title })),
    ];
    return {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: 'News | Brandtom & Brandter',
        description: DESCRIPTION,
        url: `${SITE_URL}/news`,
        publisher: { '@type': 'Organization', name: 'Brandtom & Brandter', url: SITE_URL },
        mainEntity: {
            '@type': 'ItemList',
            itemListElement: items.map((it, i) => ({ '@type': 'ListItem', position: i + 1, url: it.url, name: it.name })),
        },
    };
}

export default async function NewsPage({ searchParams }) {
    const sp = await searchParams;
    const q = normaliseQuery(sp?.q);
    const topic = TOPICS.some((t) => t.id === sp?.topic) ? sp.topic : 'all';
    let initial = null;
    try {
        initial = await getNews({ q, topic, limit: 24 });
    } catch { /* the page still loads; NewsHub shows a retry */ }
    const extras = await getExtras().catch(() => null);
    const takes = (await getTakes(3).catch(() => [])).map((t) => ({
        slug: t.slug, title: t.title, date: t.date, author: t.author, source: t.source, storyTitle: t.storyTitle, excerpt: excerpt(t),
    }));

    return (
        <main id="main-content" className={styles.main}>
            <script
                type="application/ld+json"
                // escape "<" so a headline can never close the script tag
                dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd(initial, takes)).replace(/</g, '\\u003c') }}
            />
            <Header />
            <Suspense>
                <NewsHub initial={initial} initialQuery={q} initialTopic={topic} takes={takes} extras={extras} />
            </Suspense>
            <Footer />
        </main>
    );
}
