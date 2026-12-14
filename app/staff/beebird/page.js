import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import StaffBar from '@/components/Staff/StaffBar';
import BeeBirdSetup from '@/components/Staff/BeeBirdSetup';
import { readSession, SESSION_COOKIE } from '@/lib/staff/auth';
import { touchStaff, storageInfo } from '@/lib/staff/pipeline';
import { outlookSetup, outlookStatus } from '@/lib/beebird/outlook';
import { aiStatus } from '@/lib/beebird/ai';
import { allLeads, getPlaybook, PLAYBOOK_FIELDS, isPaused, dailyCap } from '@/lib/beebird/store';
import { summary, maybeTick, lastTickAt, WAIT_TEXT } from '@/lib/beebird/outreach';
import { listFiles } from '@/lib/beebird/files';
import styles from '@/components/Staff/Staff.module.css';
import { forwardIfMoved } from '@/lib/staff/moved';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'BeeBird | Brandtom & Brandter staff' };

export default async function BeeBirdPage({ searchParams }) {
    forwardIfMoved('/beebird');
    const jar = await cookies();
    const user = readSession(jar.get(SESSION_COOKIE)?.value);
    if (!user) redirect('/staff');

    await touchStaff(user).catch((err) => console.error('[staff] saving staff member failed:', err?.message || err));
    maybeTick();
    const [storage, outlook, ai, recs, playbook, paused, files] = await Promise.all([
        storageInfo().catch(() => ({ kind: 'unknown', note: '' })),
        outlookStatus(user.email).catch(() => ({ connected: false, problem: 'Couldn’t read the connection.' })),
        aiStatus().catch(() => null),
        allLeads().catch(() => []),
        getPlaybook().catch(() => null),
        isPaused().catch(() => false),
        listFiles().catch(() => []),
    ]);
    const nameOf = (email) => String(email || '').split('@')[0].replace(/[._-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    const queue = recs
        .map((r) => ({ key: r.key, company: r.company, ...summary(r), ownerName: r.ownerName || nameOf(r.owner), waiting: r.waiting ? (WAIT_TEXT[r.waiting] || r.waiting) : '', error: r.error || '', updatedAt: r.updatedAt || 0 }))
        .sort((a, b) => (b.reply?.at || b.updatedAt) - (a.reply?.at || a.updatedAt));
    const fields = PLAYBOOK_FIELDS.map(({ id, label, max, rows, hint, example }) => ({ id, label, max, rows, hint, example }));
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
                            <h1 className={styles.title}>BeeBird</h1>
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
                        queue={queue}
                        playbook={playbook}
                        playbookFields={fields}
                        paused={paused}
                        files={files}
                        cap={dailyCap()}
                        tick={{ keySet: (process.env.BEEBIRD_TICK_KEY || '').length >= 16, lastAt: lastTickAt() }}
                    />
                </div>
            </section>
        </main>
    );
}
