import { ogCard, ogSize } from '@/lib/news/ogCard';
import { getTake } from '@/lib/news/takes';

export const alt = 'The B&B Take, from Brandtom & Brandter';
export const size = ogSize;
export const contentType = 'image/png';

// The take's own headline on its share card
export default async function Image({ params }) {
    const take = await getTake((await params).slug);
    return ogCard({
        eyebrow: 'The B&B Take',
        title: take ? take.title : 'The B&B Take',
        footer: take ? `${take.author} · Brandtom & Brandter` : 'Brandtom & Brandter',
    });
}
