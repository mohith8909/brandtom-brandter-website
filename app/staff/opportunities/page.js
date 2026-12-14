import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import StaffBar from '@/components/Staff/StaffBar';
import Opportunities from '@/components/Staff/Opportunities';
import StaffChat from '@/components/Staff/StaffChat';
import { readSession, SESSION_COOKIE } from '@/lib/staff/auth';
import { getOppRadar } from '@/lib/staff/opportunities';
import { touchStaff, storageInfo } from '@/lib/staff/pipeline';
import { KINDS, PITCH } from '@/lib/news/opportunities';
import { CONTACT } from '@/components/site';
import styles from '@/components/Staff/Staff.module.css';
import { forwardIfMoved } from '@/lib/staff/moved';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Opportunities | Brandtom & Brandter staff' };

export default async function OpportunitiesPage() {
    forwardIfMoved('/lead-radar');
    const jar = await cookies();
    const user = readSession(jar.get(SESSION_COOKIE)?.value);
    if (!user) redirect('/staff');

    await touchStaff(user).catch((err) => console.error('[staff] saving staff member failed:', err?.message || err));
    const [{ opportunities, pipeline }, storage] = await Promise.all([
        getOppRadar().catch((err) => { console.error('[staff] opportunities failed:', err?.message || err); return { opportunities: [], pipeline: { states: {}, notes: {}, staff: [] } }; }),
        storageInfo().catch(() => ({ kind: 'unknown', note: '' })),
    ]);
    const meRow = pipeline.staff.find((p) => p.email === user.email.toLowerCase());
    const me = { email: user.email.toLowerCase(), name: user.name, digest: meRow ? meRow.digest : true };
    const kinds = Object.fromEntries(Object.entries(KINDS).map(([k, v]) => [k, v.label]));

    return (
        <main id="main-content" className={styles.main}>
            <StaffBar user={user} current="/staff/opportunities" />
            <section className={styles.radarPage}>
                <div className="container">
                    <div className={styles.topbar}>
                        <div>
                            <p className={styles.eyebrow}>Staff only · Opportunities</p>
                            <h1 className={styles.title}>Work on offer</h1>
                            <p className={styles.lede}>
                                Open briefs and tenders, brands sponsoring events, events coming up in the South, and new stores, hotels
                                and hospitals opening, read from the news. Add anything you find yourself, such as a tender on a government portal.
                            </p>
                        </div>
                    </div>
                    <Opportunities items={opportunities} kinds={kinds} pitch={PITCH} pipeline={pipeline} me={me} storage={storage} phone={CONTACT.phone} />
                    <StaffChat me={me} leads={opportunities.map((o) => ({ key: o.key, company: o.org || o.name }))} />
                </div>
            </section>
        </main>
    );
}
