import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import Header from '@/components/Header/Header';
import Radar from '@/components/Staff/Radar';
import { readSession, SESSION_COOKIE } from '@/lib/staff/auth';
import { getLeads } from '@/lib/news/store';
import { SIGNALS } from '@/lib/news/leads';
import styles from '@/components/Staff/Staff.module.css';

export const metadata = { title: 'Lead Radar | Brandtom & Brandter staff' };

export default async function LeadRadar() {
    const jar = await cookies();
    const user = readSession(jar.get(SESSION_COOKIE)?.value);
    if (!user) redirect('/staff');

    const leads = await getLeads().catch(() => []);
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
                    <Radar leads={leads} signals={signals} />
                </div>
            </section>
        </main>
    );
}
