import Subpage from '@/components/News/Subpage';
import TrackerTable from '@/components/News/TrackerTable';
import { getTrackers } from '@/lib/news/store';
import { SITE_URL } from '@/components/site';
import styles from '@/components/News/Trackers.module.css';

export const dynamic = 'force-dynamic';

const TITLE = 'Agency mandate tracker';
const DESCRIPTION = 'Which agency won which account in India: creative, digital, media and PR mandates as they are reported, with the date and the source. Updated automatically.';

export const metadata = {
    title: `${TITLE} | Brandtom & Brandter`,
    description: DESCRIPTION,
    alternates: { canonical: '/news/mandates' },
    openGraph: { type: 'website', url: '/news/mandates', siteName: 'Brandtom & Brandter', title: TITLE, description: DESCRIPTION },
    twitter: { card: 'summary_large_image', title: TITLE, description: DESCRIPTION },
};

const fmt = (ms) => new Date(ms).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });

export default async function MandatesPage() {
    const { mandates, updatedAt } = await getTrackers().catch(() => ({ mandates: [], updatedAt: 0 }));
    const entries = mandates.map(({ agency, brand, kind, date, sources }) => ({ agency, brand, kind, date, sources }));
    return (
        <Subpage
            eyebrow="Tracker"
            title={TITLE}
            lede="Which agency won which account. Creative, digital, media and PR mandates reported by India's marketing press, in one searchable list."
            meta={updatedAt ? `Updated ${fmt(updatedAt)} IST · read automatically from headlines` : null}
            shareUrl="/news/mandates"
            shareTitle="Agency mandate tracker: which agency won which account"
            current="/news/mandates"
            jsonLd={{
                '@context': 'https://schema.org',
                '@type': 'Dataset',
                name: TITLE,
                description: DESCRIPTION,
                url: `${SITE_URL}/news/mandates`,
                creator: { '@type': 'Organization', name: 'Brandtom & Brandter', url: SITE_URL },
                spatialCoverage: 'India',
            }}
        >
            <TrackerTable kind="mandates" entries={entries} />
            <p className={styles.method}>
                How this works: we read headlines from the publications on our News page and Google News, and list a mandate
                only when the headline clearly names the agency and the client. Spot a mistake?{' '}
                <a href="mailto:contactus@brandtomandbrandter.com?subject=Mandate%20tracker">Tell us</a>.
            </p>
        </Subpage>
    );
}
