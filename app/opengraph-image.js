import { ogCard, ogSize } from '@/lib/news/ogCard';

export const alt = 'Brandtom & Brandter: From Thoughts to Impact. A full-spectrum marketing agency in Chennai and Kochi';
export const size = ogSize;
export const contentType = 'image/png';

export default function Image() {
    return ogCard({
        eyebrow: 'Brandtom & Brandter',
        title: 'From Thoughts to Impact.',
        footer: 'Strategy · Campaigns · Ad films · Design · Digital · Chennai & Kochi',
    });
}
