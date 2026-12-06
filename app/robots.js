import { SITE_URL } from '@/components/site';

export default function robots() {
    return {
        rules: { userAgent: '*', allow: '/', disallow: ['/staff', '/api/'] },
        sitemap: `${SITE_URL}/sitemap.xml`,
        host: SITE_URL,
    };
}
