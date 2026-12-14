import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import StaffBar from '@/components/Staff/StaffBar';
import Radar from '@/components/Staff/Radar';
import { readSession, SESSION_COOKIE } from '@/lib/staff/auth';
import { getRadar } from '@/lib/staff/radarData';
import { touchStaff, storageInfo } from '@/lib/staff/pipeline';
import { providers, lookupState } from '@/lib/staff/contacts';
import StaffChat from '@/components/Staff/StaffChat';
import { SIGNALS } from '@/lib/news/leads';
import { allLeads as beeLeads } from '@/lib/beebird/store';
import { summary as beeSummary, maybeTick } from '@/lib/beebird/outreach';
import styles from '@/components/Staff/Staff.module.css';
import { forwardIfMoved } from '@/lib/staff/moved';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Lead Radar | Brandtom & Brandter staff' };

export default async function LeadRadar() {
    forwardIfMoved('/lead-radar');
    const jar = await cookies();
    const user = readSession(jar.get(SESSION_COOKIE)?.value);
    if (!user) redirect('/staff');

    await touchStaff(user).catch((err) => console.error('[staff] saving staff member failed:', err?.message || err));
    // BeeBird's round (sends what's due, reads replies) runs every few minutes while staff use the site
    maybeTick();
    const [{ leads, pipeline, contacts }, storage, bee] = await Promise.all([
        getRadar({ queue: true }).catch((err) => { console.error('[staff] radar failed:', err?.message || err); return { leads: [], pipeline: { states: {}, notes: {}, staff: [] }, contacts: {} }; }),
        storageInfo().catch(() => ({ kind: 'unknown', note: '' })),
        beeLeads().catch(() => []),
    ]);
    const beebird = Object.fromEntries(bee.map((r) => [r.key, beeSummary(r)]));
    const meRow = pipeline.staff.find((p) => p.email === user.email.toLowerCase());
    const me = { email: user.email.toLowerCase(), name: user.name, digest: meRow ? meRow.digest : true };
    const signals = Object.fromEntries(Object.entries(SIGNALS).map(([k, v]) => [k, v.label]));

    return (
        <main id="main-content" className={styles.main}>
            <StaffBar user={user} />
            <section className={styles.radarPage}>
                <div className="container">
                    <div className={styles.topbar}>
                        <div>
                            <p className={styles.eyebrow}>Staff only · Lead Radar</p>
                            <h1 className={styles.title}>Who needs an agency</h1>
                            <p className={styles.lede}>
                                Companies showing signs they’ll need marketing or advertising help, read from the last 30 days of news.
                                Hot leads have strong, recent signs; South India comes first.
                            </p>
                        </div>
                    </div>
                    <Radar leads={leads} signals={signals} pipeline={pipeline} contacts={contacts} providers={providers()} lookup={lookupState()} me={me} storage={storage} beebird={beebird} />
                    <StaffChat me={me} leads={leads.map((l) => ({ key: l.key, company: l.company }))} />
                </div>
            </section>
        </main>
    );
}
