import { ogCard, ogSize } from '@/lib/news/ogCard';

export const alt = 'News from Brandtom & Brandter: brands, campaigns, startups, companies and real estate in India';
export const size = ogSize;
export const contentType = 'image/png';

export default function Image() {
    return ogCard({
        eyebrow: 'Brandtom & Brandter Newsroom',
        title: 'News',
        footer: 'Brands · Campaigns · Startups · Companies · Real estate',
    });
}
