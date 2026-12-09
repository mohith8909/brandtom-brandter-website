'use client';
import { useState } from 'react';
import styles from './Staff.module.css';

/*
 * BeeBird (staff only): your outreach queue, connecting your own Outlook, the AI, the
 * sending rules and pause switch, and the playbook BeeBird sells with. Each card says
 * plainly what's ready.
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

/* ---------- the queue: what needs someone ---------- */

const GROUPS = [
    { id: 'reply', label: 'Replies to answer', test: (r) => r.reply && !r.reply.handled },
    { id: 'review', label: 'Waiting for approval', test: (r) => r.stage === 'review' },
    { id: 'error', label: 'Needs attention', test: (r) => r.stage === 'error' },
    { id: 'live', label: 'Sending and following up', test: (r) => ['approved', 'running'].includes(r.stage) },
    { id: 'done', label: 'Done, no reply', test: (r) => r.stage === 'finished' },
];
const REPLY = { interested: 'interested', question: 'has a question', not_now: 'not now', opt_out: 'don’t contact again', reply: 'replied' };

function QueueCard({ queue, me }) {
    const [all, setAll] = useState(false);
    const list = all ? queue : queue.filter((r) => r.owner === me.email);
    const groups = GROUPS.map((g) => ({ ...g, rows: list.filter(g.test) })).filter((g) => g.rows.length);
    return (
        <article className={`${styles.bbCard} ${styles.bbWide}`}>
            <header className={styles.bbCardHead}>
                <h2>{all ? 'Everyone’s outreach' : 'Your outreach'}</h2>
                <button type="button" className={styles.linkBtn} onClick={() => setAll((a) => !a)}>{all ? 'Show only mine' : 'Show everyone’s'}</button>
            </header>
            {!groups.length ? (
                <p className={styles.muted}>
                    Nothing here yet. Open a lead on the <a href="/staff/radar">Lead Radar</a> and click <b>Assign to BeeBird</b>: it writes a brief,
                    three emails and a page of ideas for that company for you to check and approve.
                </p>
            ) : groups.map((g) => (
                <div key={g.id} className={styles.bbQueue}>
                    <h3>{g.label} <span>{g.rows.length}</span></h3>
                    <ul>
                        {g.rows.map((r) => (
                            <li key={r.key}>
                                <a href={`/staff/radar?q=${encodeURIComponent(r.company)}`}>{r.company}</a>
                                <span className={styles.muted}>
                                    {all && r.ownerName ? `${r.ownerName} · ` : ''}
                                    {r.reply ? `${REPLY[r.reply.kind] || 'replied'} · ${fmtTime(r.reply.at)}`
                                        : r.stage === 'running' || r.stage === 'approved' ? `${r.sent} of 3 sent${r.waiting ? ` · waiting: ${r.waiting}` : ''}`
                                            : r.stage === 'error' ? r.error : `updated ${fmtTime(r.updatedAt)}`}
                                    {r.views > 0 ? ` · page opened ${r.views}×` : ''}
                                </span>
                            </li>
                        ))}
                    </ul>
                </div>
            ))}
        </article>
    );
}

/* ---------- the playbook ---------- */

function PlaybookCard({ playbook: initial, fields }) {
    const [values, setValues] = useState(initial);
    const [saved, setSaved] = useState(initial);
    const [busy, setBusy] = useState(false);
    const [msg, setMsg] = useState(null);
    const dirty = fields.some((f) => (values[f.id] || '') !== (saved[f.id] || ''));
    const ready = Boolean(saved.services?.trim() && saved.proof?.trim());
    const save = async () => {
        setBusy(true); setMsg(null);
        try {
            const data = await post('/api/staff/beebird/playbook', { playbook: values });
            setSaved(data.playbook); setValues(data.playbook);
            setMsg({ ok: true, text: 'Saved. BeeBird uses this for every new brief and email.' });
        } catch (e) { setMsg({ ok: false, text: e.message }); }
        setBusy(false);
    };
    return (
        <article id="playbook" className={`${styles.bbCard} ${styles.bbWide}`}>
            <header className={styles.bbCardHead}>
                <h2>Playbook: what BeeBird sells with</h2>
                <State ok={ready}>{ready ? 'Filled in' : 'Fill this in first'}</State>
            </header>
            <p>
                BeeBird only uses what’s here: it never invents prices, clients or results. Shared by everyone; the better this is,
                the better every email. {saved.updatedAt ? `Last saved by ${saved.updatedBy}, ${fmtTime(saved.updatedAt)}.` : ''}
            </p>
            <div className={styles.bbPlaybook}>
                {fields.map((f) => (
                    <label key={f.id} className={styles.bbField}>
                        <span>{f.label}</span>
                        <textarea rows={f.rows} maxLength={f.max} value={values[f.id] || ''} placeholder={`For example:\n${f.example}`}
                            onChange={(e) => setValues((v) => ({ ...v, [f.id]: e.target.value }))} />
                        <small>{f.hint}</small>
                    </label>
                ))}
            </div>
            <div className={styles.bbActions}>
                <button type="button" className={styles.bbBtn} onClick={save} disabled={busy || !dirty}>{busy ? 'Saving…' : dirty ? 'Save playbook' : 'Saved'}</button>
            </div>
            {msg && <p className={msg.ok ? styles.bbMsg : styles.workErr} role="status">{msg.text}</p>}
        </article>
    );
}

/* ---------- sending: rules, pause, the scheduler ---------- */

function SendingCard({ paused: initial, cap, tick }) {
    const [paused, setPaused] = useState(initial);
    const [busy, setBusy] = useState(false);
    const [msg, setMsg] = useState(null);
    const toggle = async () => {
        const next = !paused;
        if (next && !window.confirm('Pause all BeeBird sending, for everyone? Nothing is lost; emails wait until you restart.')) return;
        setBusy(true); setMsg(null);
        try { const d = await post('/api/staff/beebird/playbook', { paused: next }); setPaused(d.paused); } catch (e) { setMsg({ ok: false, text: e.message }); }
        setBusy(false);
    };
    return (
        <article className={styles.bbCard}>
            <header className={styles.bbCardHead}>
                <h2>Sending</h2>
                <State ok={!paused}>{paused ? 'Paused' : 'On'}</State>
            </header>
            <ul className={styles.bbList}>
                <li>Only after a staff member approves, from their own Outlook.</li>
                <li>Monday to Saturday, 10 am to 6 pm India time.</li>
                <li>At most {cap} emails per mailbox a day.</li>
                <li>Only to checked addresses, never to anyone who said no.</li>
                <li>Follow-ups stop the moment anyone replies.</li>
            </ul>
            <p className={styles.muted}>
                {tick.keySet ? 'A scheduler calls BeeBird every 15 minutes.' : 'BeeBird checks for due emails and replies while staff use the site.'}
                {tick.lastAt ? ` Last round ${fmtTime(tick.lastAt)}.` : ''}
            </p>
            <div className={styles.bbActions}>
                <button type="button" className={paused ? styles.bbBtn : styles.bbBtnGhost} onClick={toggle} disabled={busy}>
                    {busy ? 'Saving…' : paused ? 'Restart sending' : 'Pause all sending'}
                </button>
            </div>
            {msg && <p className={styles.workErr} role="alert">{msg.text}</p>}
        </article>
    );
}

/* ---------- files for emails ---------- */

const kb = (b) => (b >= 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

function FilesCard({ files: initial }) {
    const [files, setFiles] = useState(initial);
    const [busy, setBusy] = useState('');
    const [msg, setMsg] = useState('');
    const remove = async (f) => {
        if (!window.confirm(`Remove ${f.name} from the team’s files? Emails already sent keep their copy.`)) return;
        setBusy(f.id); setMsg('');
        try {
            const res = await fetch(`/api/staff/beebird/files?id=${encodeURIComponent(f.id)}`, { method: 'DELETE' });
            const d = await res.json().catch(() => ({}));
            if (!d.ok) throw new Error(d.error === 'file_in_use' ? `An email for ${d.company || 'a lead'} that hasn’t gone yet still uses it. Take it off that email first.` : 'That didn’t work. Please try again.');
            setFiles(d.files);
        } catch (e) { setMsg(e.message); }
        setBusy('');
    };
    return (
        <article className={styles.bbCard}>
            <header className={styles.bbCardHead}>
                <h2>Files for emails</h2>
                <State ok>{files.length} {files.length === 1 ? 'file' : 'files'}</State>
            </header>
            <p>
                Decks, case studies and rate cards staff have attached to BeeBird emails, shared by the team. Attach one with
                <b> Attach a file</b> under any email on a lead. PDF, images, Word, PowerPoint or Excel, up to 3 MB each.
            </p>
            {files.length > 0 && (
                <ul className={styles.bbFileList}>
                    {files.map((f) => (
                        <li key={f.id}>
                            <a href={`/api/staff/beebird/files/${f.id}`} data-transition="manual">{f.name}</a>
                            <span className={styles.muted}>{kb(f.size)} · {f.by}</span>
                            <button type="button" className={styles.linkBtn} onClick={() => remove(f)} disabled={Boolean(busy)}>{busy === f.id ? 'Removing…' : 'Remove'}</button>
                        </li>
                    ))}
                </ul>
            )}
            {msg && <p className={styles.workErr} role="alert">{msg}</p>}
        </article>
    );
}

export default function BeeBirdSetup({ me, outlook, outlookSetup, ai, storage, returned, reoon, queue = [], playbook, playbookFields = [], paused = false, cap = 25, tick = {}, files = [] }) {
    const database = /database/i.test(storage?.kind || '');
    return (
        <div className={styles.bbGrid}>
            <QueueCard queue={queue} me={me} />
            <OutlookCard me={me} outlook={outlook} setup={outlookSetup} returned={returned} />
            <AICard ai={ai} />
            <SendingCard paused={paused} cap={cap} tick={tick} />
            <FilesCard files={files} />

            <article className={styles.bbCard}>
                <header className={styles.bbCardHead}>
                    <h2>Where BeeBird saves things</h2>
                    <State ok={database}>{database ? 'Database' : 'File only'}</State>
                </header>
                <p>
                    Leads, deal values, mailbox connections and BeeBird’s outreach are saved in the {storage?.kind || 'unknown store'}.
                    {!database && ' A file on the server can be wiped when the site is updated on GoDaddy, so check the hosted database (Settings › Hosted Database on GoDaddy) before using BeeBird for real.'}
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

            {playbook && <PlaybookCard playbook={playbook} fields={playbookFields} />}

            <article className={`${styles.bbCard} ${styles.bbWide}`}>
                <header className={styles.bbCardHead}>
                    <h2>On the Lead Radar now</h2>
                    <State ok>Live</State>
                </header>
                <ul className={styles.bbList}>
                    <li><b>Deal score</b> (0–100) on every lead, <b>your top deals today</b>, and a <b>deal value</b> and <b>next step</b> on every lead.</li>
                    <li><b>Assign to BeeBird</b> on any lead: a lead brief (why now, who decides, what to pitch, questions for the call), three emails and a page of ideas made for that company.</li>
                    <li>You edit and <b>approve</b>; the first email goes from your Outlook, follow-ups on day 3 and 7 in the same thread, and everything stops when they reply.</li>
                    <li><b>Replies</b> are sorted (interested, not now, don’t contact again) and the lead moves on the radar. You hear when they open their page.</li>
                </ul>
                <p className={styles.muted}>Coming next: meeting times from your calendar, answers to common objections, and pre-call briefs.</p>
            </article>
        </div>
    );
}
