'use client';
import { useState } from 'react';
import styles from './Staff.module.css';

/*
 * BeeBird setup (staff only): connect your own Outlook, check the AI answers, and see
 * what else BeeBird needs on the server. Each card says plainly what's ready.
 */

const RETURNED = {
    connected: { ok: true, text: 'Outlook is connected. Send yourself a test to be sure.' },
    cancelled: { ok: false, text: 'You cancelled on Microsoft’s page, so nothing was connected.' },
    expired: { ok: false, text: 'That took too long or was opened in another tab. Please connect again.' },
    not_you: { ok: false, text: 'That Microsoft account isn’t yours. Connect with the account you signed in to the staff pages with.' },
    consent: { ok: false, text: 'Microsoft didn’t give BeeBird the mail permissions. An admin needs to grant them in the app registration (see the setup guide).' },
    reconnect: { ok: false, text: 'Microsoft asked to connect again. Please try once more.' },
    setup: { ok: false, text: 'Outlook connections aren’t set up on the server yet.' },
    microsoft: { ok: false, text: 'Microsoft didn’t complete the connection. Please try again; if it keeps failing, check the server log.' },
};

const fmtTime = (ms) => new Date(ms).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });

async function post(url, body) {
    const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) throw new Error('Your sign-in has expired. Refresh the page to sign in again.');
    if (!res.ok || !data.ok) {
        const msg = data.error === 'not_connected' ? 'Outlook isn’t connected.'
            : data.error === 'reconnect' ? 'Microsoft asked for your mailbox to be connected again.'
                : data.message || 'That didn’t work. Please try again.';
        const e = new Error(msg);
        e.data = data;
        throw e;
    }
    return data;
}

function State({ ok, children }) {
    return <span className={styles.bbState} data-ok={ok ? 'yes' : 'no'}>{children}</span>;
}

function OutlookCard({ me, outlook: initial, setup, returned }) {
    const [outlook, setOutlook] = useState(initial);
    const [busy, setBusy] = useState('');
    const [msg, setMsg] = useState(RETURNED[returned] || null);
    const act = async (action) => {
        if (action === 'disconnect' && !window.confirm('Disconnect your Outlook from BeeBird? Emails waiting to go out from your mailbox will wait until you connect again.')) return;
        setBusy(action); setMsg(null);
        try {
            const data = await post('/api/staff/beebird/outlook', { action });
            setOutlook(data.outlook);
            setMsg(action === 'test' ? { ok: true, text: `Sent. Check the inbox of ${me.email}.` } : { ok: true, text: 'Disconnected.' });
        } catch (e) {
            if (e.data?.error === 'reconnect' || e.data?.error === 'not_connected') setOutlook((o) => ({ ...o, connected: e.data.error !== 'not_connected', problem: e.message }));
            setMsg({ ok: false, text: e.message });
        }
        setBusy('');
    };
    return (
        <article className={styles.bbCard}>
            <header className={styles.bbCardHead}>
                <h2>Your Outlook</h2>
                {outlook.connected ? <State ok={!outlook.problem}>{outlook.problem ? 'Needs reconnecting' : 'Connected'}</State> : <State ok={false}>Not connected</State>}
            </header>
            {outlook.connected ? (
                <p>
                    Emails you approve go out from <b>{outlook.account}</b>, and replies come back to your inbox as usual.
                    Connected {fmtTime(outlook.connectedAt)}{outlook.lastSentAt ? `; last email sent ${fmtTime(outlook.lastSentAt)}` : ''}.
                </p>
            ) : (
                <p>Connect your own Microsoft 365 mailbox ({me.email}). BeeBird can only use the mailbox of someone who connects it themselves, and never sends anything without an approval.</p>
            )}
            {outlook.problem && <p className={styles.workErr}>{outlook.problem}</p>}
            {!setup.ready && <p className={styles.workErr}>{setup.reason}</p>}
            <div className={styles.bbActions}>
                {setup.ready && (!outlook.connected || outlook.problem) && (
                    <a className={styles.bbBtn} href="/api/staff/beebird/outlook" data-transition="manual">{outlook.connected ? 'Connect again' : 'Connect Outlook'}</a>
                )}
                {outlook.connected && !outlook.problem && (
                    <button type="button" className={styles.bbBtn} onClick={() => act('test')} disabled={Boolean(busy)}>{busy === 'test' ? 'Sending…' : 'Send me a test email'}</button>
                )}
                {outlook.connected && (
                    <button type="button" className={styles.bbBtnGhost} onClick={() => act('disconnect')} disabled={Boolean(busy)}>{busy === 'disconnect' ? 'Disconnecting…' : 'Disconnect'}</button>
                )}
            </div>
            {msg && <p className={msg.ok ? styles.bbMsg : styles.workErr} role="status">{msg.text}</p>}
        </article>
    );
}

function AICard({ ai: initial }) {
    const [ai, setAi] = useState(initial);
    const [busy, setBusy] = useState(false);
    const [msg, setMsg] = useState(null);
    const test = async () => {
        setBusy(true); setMsg(null);
        try {
            const data = await post('/api/staff/beebird/ai', { action: 'test' });
            setAi(data.ai);
            setMsg({ ok: true, text: `“${data.result.line}”` });
        } catch (e) {
            if (e.data?.ai) setAi(e.data.ai);
            setMsg({ ok: false, text: e.message });
        }
        setBusy(false);
    };
    if (!ai) return null;
    return (
        <article className={styles.bbCard}>
            <header className={styles.bbCardHead}>
                <h2>BeeBird’s AI</h2>
                <State ok={ai.ready}>{ai.ready ? 'Set up' : 'Not set up'}</State>
            </header>
            <p>
                Writes lead briefs, emails and proposals with <b>{ai.label}</b> ({ai.model}).
                {ai.provider === 'gemini' && ' On Gemini’s free tier Google may use what it’s sent to improve its products, so BeeBird only sends public facts: company names, news and job titles.'}
            </p>
            <p className={styles.muted}>Used today: {ai.usedToday} of {ai.limit} requests.</p>
            {!ai.ready && <p className={styles.workErr}>{ai.reason}</p>}
            <div className={styles.bbActions}>
                <button type="button" className={styles.bbBtn} onClick={test} disabled={busy || !ai.ready}>{busy ? 'Asking…' : 'Test the AI'}</button>
            </div>
            {msg && <p className={msg.ok ? styles.bbMsg : styles.workErr} role="status">{msg.text}</p>}
        </article>
    );
}

export default function BeeBirdSetup({ me, outlook, outlookSetup, ai, storage, returned, reoon }) {
    const database = /database/i.test(storage?.kind || '');
    return (
        <div className={styles.bbGrid}>
            <OutlookCard me={me} outlook={outlook} setup={outlookSetup} returned={returned} />
            <AICard ai={ai} />

            <article className={styles.bbCard}>
                <header className={styles.bbCardHead}>
                    <h2>Where BeeBird saves things</h2>
                    <State ok={database}>{database ? 'Database' : 'File only'}</State>
                </header>
                <p>
                    Leads, deal values, mailbox connections and (soon) emails are saved in the {storage?.kind || 'unknown store'}.
                    {!database && ' A file on the server can be wiped when the site is updated on GoDaddy, so set up the cPanel MySQL database (DB_HOST and the other DB_ settings) before using BeeBird for real.'}
                </p>
                {storage?.note && <p className={styles.workErr}>{storage.note}</p>}
            </article>

            <article className={styles.bbCard}>
                <header className={styles.bbCardHead}>
                    <h2>Email address checks</h2>
                    <State ok={reoon}>{reoon ? 'Set up' : 'Needed next'}</State>
                </header>
                <p>
                    Before BeeBird emails anyone, it checks the address really exists, so emails don’t bounce and hurt our domain’s reputation.
                    {reoon ? ' Reoon is connected.' : ' Add a free Reoon key (REOON_API_KEY) before outreach starts.'}
                </p>
            </article>

            <article className={`${styles.bbCard} ${styles.bbWide}`}>
                <header className={styles.bbCardHead}>
                    <h2>On the Lead Radar now</h2>
                    <State ok>Live</State>
                </header>
                <ul className={styles.bbList}>
                    <li><b>Deal score</b> (0–100) on every lead: timing of the news, whether we can reach a decision-maker, company fit, and momentum.</li>
                    <li><b>Your top deals today</b>: the ten best open leads that are yours or nobody’s.</li>
                    <li><b>Deal value</b> and <b>next step</b> on every lead, with an “open pipeline” and “won” total at the top.</li>
                </ul>
                <p className={styles.muted}>Coming next: Assign to BeeBird, lead briefs, drafts for approval, follow-ups, meetings and proposals.</p>
            </article>
        </div>
    );
}
