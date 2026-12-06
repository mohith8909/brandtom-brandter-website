import { ogCard, ogSize } from '@/lib/news/ogCard';

export const alt = 'Our services at Brandtom & Brandter: eight ways we make ideas matter';
export const size = ogSize;
export const contentType = 'image/png';

export default function Image() {
    return ogCard({
        eyebrow: 'Our services',
        title: 'Eight ways we make ideas matter.',
        footer: 'Campaigns · Strategy · Content · Digital · Design · Production · Influencers',
    });
}
