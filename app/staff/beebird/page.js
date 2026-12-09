import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import StaffBar from '@/components/Staff/StaffBar';
import BeeBirdSetup from '@/components/Staff/BeeBirdSetup';
import { readSession, SESSION_COOKIE } from '@/lib/staff/auth';
import { touchStaff, storageInfo } from '@/lib/staff/pipeline';
import { outlookSetup, outlookStatus } from '@/lib/beebird/outlook';
import { aiStatus } from '@/lib/beebird/ai';
import styles from '@/components/Staff/Staff.module.css';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'BeeBird | Brandtom & Brandter staff' };

export default async function BeeBirdPage({ searchParams }) {
    const jar = await cookies();
    const user = readSession(jar.get(SESSION_COOKIE)?.value);
    if (!user) redirect('/staff');

    await touchStaff(user).catch((err) => console.error('[staff] saving staff member failed:', err?.message || err));
    const [storage, outlook, ai] = await Promise.all([
        storageInfo().catch(() => ({ kind: 'unknown', note: '' })),
        outlookStatus(user.email).catch(() => ({ connected: false, problem: 'Couldn’t read the connection.' })),
        aiStatus().catch(() => null),
    ]);
    const params = await searchParams;
    const returned = typeof params?.outlook === 'string' ? params.outlook : '';

    return (
        <main id="main-content" className={styles.main}>
            <StaffBar user={user} current="/staff/beebird" />
            <section className={styles.radarPage}>
                <div className="container">
                    <div className={styles.topbar}>
                        <div>
                            <p className={styles.eyebrow}>Staff only · BeeBird</p>
                            <h1 className={styles.title}>BeeBird setup</h1>
                            <p className={styles.lede}>
                                BeeBird is our deal-closing assistant on the Lead Radar. It researches leads, drafts emails for you to approve,
                                follows up and gathers what clients need. Connect your Outlook here so approved emails go out from your own mailbox.
                            </p>
                        </div>
                    </div>
                    <BeeBirdSetup
                        me={{ email: user.email.toLowerCase(), name: user.name }}
                        outlook={outlook}
                        outlookSetup={outlookSetup()}
                        ai={ai}
                        storage={storage}
                        returned={returned}
                        reoon={Boolean(process.env.REOON_API_KEY)}
                    />
                </div>
            </section>
        </main>
    );
}
