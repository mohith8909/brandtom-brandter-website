import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import Header from '@/components/Header/Header';
import Radar from '@/components/Staff/Radar';
import { readSession, SESSION_COOKIE } from '@/lib/staff/auth';
import { getRadar } from '@/lib/staff/radarData';
import { touchStaff, storageInfo } from '@/lib/staff/pipeline';
import { providers } from '@/lib/staff/contacts';
import StaffChat from '@/components/Staff/StaffChat';
import { SIGNALS } from '@/lib/news/leads';
import styles from '@/components/Staff/Staff.module.css';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Lead Radar | Brandtom & Brandter staff' };

export default async function LeadRadar() {
    const jar = await cookies();
    const user = readSession(jar.get(SESSION_COOKIE)?.value);
    if (!user) redirect('/staff');

    await touchStaff(user).catch((err) => console.error('[staff] saving staff member failed:', err?.message || err));
    const [{ leads, pipeline, contacts }, storage] = await Promise.all([
        getRadar({ queue: true }).catch((err) => { console.error('[staff] radar failed:', err?.message || err); return { leads: [], pipeline: { states: {}, notes: {}, staff: [] }, contacts: {} }; }),
        storageInfo().catch(() => ({ kind: 'unknown', note: '' })),
    ]);
    const meRow = pipeline.staff.find((p) => p.email === user.email.toLowerCase());
    const me = { email: user.email.toLowerCase(), name: user.name, digest: meRow ? meRow.digest : true };
    const signals = Object.fromEntries(Object.entries(SIGNALS).map(([k, v]) => [k, v.label]));

    return (
        <main id="main-content" className={styles.main}>
            <Header />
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
                        <form action="/api/staff/logout" method="post" className={styles.who}>
                            <span>Signed in as <b>{user.name}</b><br /><small>{user.email}</small></span>
                            <button type="submit" className={styles.signOut}>Sign out</button>
                        </form>
                    </div>
                    <Radar leads={leads} signals={signals} pipeline={pipeline} contacts={contacts} providers={providers()} me={me} storage={storage} />
                    <StaffChat me={me} leads={leads.map((l) => ({ key: l.key, company: l.company }))} />
                </div>
            </section>
        </main>
    );
}
