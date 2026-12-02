import Subpage from '@/components/News/Subpage';
import TrackerTable from '@/components/News/TrackerTable';
import { getTrackers } from '@/lib/news/store';
import { SITE_URL } from '@/components/site';
import styles from '@/components/News/Trackers.module.css';

export const dynamic = 'force-dynamic';

const TITLE = 'Brand ambassador tracker';
const DESCRIPTION = 'Every new brand ambassador signing in India, as it is reported: the brand, the new face, the date and the source. Updated automatically.';

export const metadata = {
    title: `${TITLE} | Brandtom & Brandter`,
    description: DESCRIPTION,
    alternates: { canonical: '/news/ambassadors' },
    openGraph: { type: 'website', url: '/news/ambassadors', siteName: 'Brandtom & Brandter', title: TITLE, description: DESCRIPTION },
    twitter: { card: 'summary_large_image', title: TITLE, description: DESCRIPTION },
};

const fmt = (ms) => new Date(ms).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });

export default async function AmbassadorsPage() {
    const { ambassadors, updatedAt } = await getTrackers().catch(() => ({ ambassadors: [], updatedAt: 0 }));
    const entries = ambassadors.map(({ brand, person, date, sources }) => ({ brand, person, date, sources }));
    return (
        <Subpage
            eyebrow="Tracker"
            title={TITLE}
            lede="Who's the new face of which brand. Every signing reported by India's marketing and business press, in one searchable list."
            meta={updatedAt ? `Updated ${fmt(updatedAt)} IST · read automatically from headlines` : null}
            shareUrl="/news/ambassadors"
            shareTitle="Brand ambassador tracker: who's the new face of which brand"
            current="/news/ambassadors"
            jsonLd={{
                '@context': 'https://schema.org',
                '@type': 'Dataset',
                name: TITLE,
                description: DESCRIPTION,
                url: `${SITE_URL}/news/ambassadors`,
                creator: { '@type': 'Organization', name: 'Brandtom & Brandter', url: SITE_URL },
                spatialCoverage: 'India',
            }}
        >
            <TrackerTable kind="ambassadors" entries={entries} />
            <p className={styles.method}>
                How this works: we read headlines from the publications on our News page and Google News, and list a signing
                only when the headline clearly names the brand and the person. Spot a mistake?{' '}
                <a href="mailto:contactus@brandtomandbrandter.com?subject=Ambassador%20tracker">Tell us</a>.
            </p>
        </Subpage>
    );
}
