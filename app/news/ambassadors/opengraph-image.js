import { ogCard, ogSize } from '@/lib/news/ogCard';

export const alt = 'Brand ambassador tracker, from Brandtom & Brandter';
export const size = ogSize;
export const contentType = 'image/png';

export default function Image() {
    return ogCard({ eyebrow: 'Brandtom & Brandter Tracker', title: 'Who’s the new face of which brand', footer: 'Brand ambassador signings in India, updated live' });
}
