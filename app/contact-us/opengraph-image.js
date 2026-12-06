import { ogCard, ogSize } from '@/lib/news/ogCard';

export const alt = 'Contact Brandtom & Brandter in Chennai and Kochi';
export const size = ogSize;
export const contentType = 'image/png';

export default function Image() {
    return ogCard({
        eyebrow: 'Contact us',
        title: 'Tell us what you’re building.',
        footer: '+91 95850 50047 · contactus@brandtomandbrandter.com',
    });
}
