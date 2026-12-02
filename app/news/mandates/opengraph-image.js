import { ogCard, ogSize } from '@/lib/news/ogCard';

export const alt = 'Agency mandate tracker, from Brandtom & Brandter';
export const size = ogSize;
export const contentType = 'image/png';

export default function Image() {
    return ogCard({ eyebrow: 'Brandtom & Brandter Tracker', title: 'Which agency won which account', footer: 'Creative, digital, media and PR mandates in India, updated live' });
}
