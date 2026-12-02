import { ogCard, ogSize } from '@/lib/news/ogCard';
import { weekLabel } from '@/lib/news/store';

export const alt = 'This week in brands, from Brandtom & Brandter';
export const size = ogSize;
export const contentType = 'image/png';

export default async function Image({ params }) {
    const { week } = await params;
    return ogCard({
        eyebrow: 'This week in brands',
        title: weekLabel(week) || 'This week in brands',
        footer: 'Campaigns · New faces · Agency wins · Startups',
    });
}
