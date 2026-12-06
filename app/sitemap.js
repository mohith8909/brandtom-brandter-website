import { SITE_URL } from '@/components/site';

// The pages search engines should know about. News pages change all the time, so they
// are listed as frequently updated; the rest change rarely.
export default function sitemap() {
    const now = new Date();
    const page = (path, changeFrequency, priority) => ({ url: `${SITE_URL}${path}`, lastModified: now, changeFrequency, priority });
    return [
        page('/', 'monthly', 1),
        page('/services', 'monthly', 0.9),
        page('/contact-us', 'yearly', 0.8),
        page('/news', 'hourly', 0.6),
        page('/news/mandates', 'daily', 0.5),
        page('/news/ambassadors', 'daily', 0.5),
        page('/privacy', 'yearly', 0.2),
    ];
}
