import { SITE_URL } from '@/components/site';
import { listWeeks } from '@/lib/news/store';
import { getTakes } from '@/lib/news/takes';

// Rebuilt at most once an hour, so new weekly roundups and takes reach search engines
export const revalidate = 3600;

// The pages search engines should know about. News pages change all the time, so they
// are listed as frequently updated; the rest change rarely. Each weekly roundup and each
// take (our articles) is listed too: they are the site's fresh content.
export default async function sitemap() {
    const now = new Date();
    const page = (path, changeFrequency, priority, lastModified = now) => ({ url: `${SITE_URL}${path}`, lastModified, changeFrequency, priority });

    // the news archive is optional: if it can't be read, the main pages are still listed
    const [weeks, takes] = await Promise.all([
        listWeeks().catch(() => []),
        getTakes(500).catch(() => []),
    ]);

    return [
        page('/', 'monthly', 1),
        page('/services', 'monthly', 0.9),
        page('/contact-us', 'yearly', 0.8),
        page('/news', 'hourly', 0.6),
        page('/news/week', 'daily', 0.5),
        page('/news/mandates', 'daily', 0.5),
        page('/news/ambassadors', 'daily', 0.5),
        ...takes.map((t) => page(`/news/take/${t.slug}`, 'monthly', 0.6, new Date(t.date))),
        ...weeks.map((w) => page(`/news/week/${w.id}`, w.current ? 'daily' : 'monthly', 0.4)),
        page('/privacy', 'yearly', 0.2),
    ];
}
