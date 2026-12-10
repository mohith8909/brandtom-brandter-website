'use client';
import { useCallback, useEffect, useState } from 'react';
import styles from './Staff.module.css';

/*
 * BeeBird on one Lead Radar card: assign the lead, read BeeBird's brief, choose who to
 * write to, edit the three emails and the pitch page, approve, then watch it follow up
 * and see the reply. Nothing is sent until someone approves here.
 */

const STAGE = {
    researching: 'Researching', review: 'Waiting for your approval', approved: 'Approved, sending soon', running: 'Following up',
    finished: 'Sequence done, no reply yet', replied: 'Replied', stopped: 'Stopped', error: 'Needs attention',
};
const REPLY = { interested: 'Interested', question: 'Has a question', not_now: 'Not now', opt_out: 'Don’t contact again', reply: 'Replied' };
const WAIT = {
    paused: 'BeeBird is paused (Staff › BeeBird)', hours: 'Waiting for office hours (Mon–Sat, 10 am–6 pm)',
    mailbox: 'The sender’s Outlook needs connecting again (Staff › BeeBird)', cap: 'Today’s limit for this mailbox is reached; it goes tomorrow',
    opted_out: 'This person asked not to be emailed', bad_address: 'The address didn’t pass its check',
};
const ERR = {
    busy: 'BeeBird is already sending for this lead. Stop it first to start again.',
    mailbox: 'Connect your Outlook first (Staff › BeeBird), so the emails go from your mailbox.',
    not_ready: 'This isn’t ready to approve.',
    no_contact: 'Choose who to write to first.',
    opted_out: 'This person asked not to be emailed. Choose someone else.',
    bad_address: 'That address didn’t pass its check, so BeeBird won’t send to it. Choose another.',
    empty_email: 'Each email needs text, and the first one a subject.',
    placeholder: 'An email still has a {placeholder} BeeBird can’t fill. Only {first_name} and {pitch_link} work.',
    bad_email: 'That isn’t an email address.',
    not_editable: 'This can’t be changed now.',
    already_sent: 'That email has already gone.',
    not_found: 'This lead isn’t on the radar any more.',
    file_missing: 'An attached file was removed from the team’s files. Take it off the email or attach it again.',
    too_many_files: 'At most 3 files per email.',
};
const FILE_ERR = {
    file_too_big: 'That file is over 3 MB. Outlook can’t attach it this way; put it in a shared link instead, or make it smaller.',
    file_type: 'Only PDF, PNG, JPG, Word (.docx), PowerPoint (.pptx) and Excel (.xlsx) files can be attached.',
    empty_file: 'That file is empty.',
};
const ACCEPT = '.pdf,.png,.jpg,.jpeg,.docx,.pptx,.xlsx';
const size = (b) => (b >= 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const when = (ms) => new Date(ms).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });

async function call(method, body, key) {
    const res = method === 'GET'
        ? await fetch(`/api/staff/beebird/lead?key=${encodeURIComponent(key)}`, { cache: 'no-store' })
        : await fetch('/api/staff/beebird/lead', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) throw new Error('Your sign-in has expired. Refresh the page to sign in again.');
    if (!res.ok || !data.ok) throw new Error(ERR[data.error] || data.message || 'That didn’t work. Please try again.');
    return data;
}

// a text box that saves when you leave it, if it changed
function Field({ label, value, onSave, rows = 0, disabled, max, hint }) {
    const [v, setV] = useState(value || '');
    useEffect(() => { setV(value || ''); }, [value]);
    const save = () => { if (v !== (value || '')) onSave(v); };
    const common = { value: v, onChange: (e) => setV(e.target.value), onBlur: save, disabled, maxLength: max };
    return (
        <label className={styles.bbField}>
            <span>{label}</span>
            {rows ? <textarea rows={rows} {...common} /> : <input type="text" {...common} />}
            {hint && <small>{hint}</small>}
        </label>
    );
}

// the files on one email: open, take off, attach one of the team's files or upload a new one
function Attachments({ step, canEdit, busy, onAttach, onDetach }) {
    const [open, setOpen] = useState(false);
    const [files, setFiles] = useState(null);
    const [working, setWorking] = useState(false);
    const [msg, setMsg] = useState('');
    const list = step.attachments || [];
    const locked = !canEdit || ['sent', 'skipped', 'failed'].includes(step.status);
    const show = async () => {
        setOpen(true); setMsg('');
        if (files) return;
        try {
            const d = await (await fetch('/api/staff/beebird/files', { cache: 'no-store' })).json();
            setFiles(d.files || []);
        } catch { setFiles([]); }
    };
    const upload = async (file) => {
        if (!file) return;
        setMsg('');
        if (file.size > 3 * 1024 * 1024) { setMsg(FILE_ERR.file_too_big); return; }
        setWorking(true);
        try {
            const form = new FormData();
            form.append('file', file);
            const res = await fetch('/api/staff/beebird/files', { method: 'POST', body: form });
            const d = await res.json().catch(() => ({}));
            if (res.status === 401) throw new Error('Your sign-in has expired. Refresh the page to sign in again.');
            if (!d.ok) throw new Error(FILE_ERR[d.error] || 'The upload didn’t work. Please try again.');
            setFiles((f) => [d.file, ...(f || []).filter((x) => x.id !== d.file.id)]);
            await onAttach(d.file.id);
            setOpen(false);
        } catch (e) { setMsg(e.message); }
        setWorking(false);
    };
    if (locked && !list.length) return null;
    const unused = (files || []).filter((f) => !list.some((a) => a.id === f.id));
    return (
        <div className={styles.bbFiles}>
            {list.map((a) => (
                <span key={a.id} className={styles.bbFile}>
                    <a href={`/api/staff/beebird/files/${a.id}`} data-transition="manual" title="Download to check it">📎 {a.name}</a>
                    <small>{size(a.size)}</small>
                    {!locked && <button type="button" onClick={() => onDetach(a.id)} disabled={busy} aria-label={`Take ${a.name} off this email`}>✕</button>}
                </span>
            ))}
            {!locked && list.length < 3 && !open && (
                <button type="button" className={styles.linkBtn} onClick={show} disabled={busy}>Attach a file</button>
            )}
            {!locked && open && (
                <div className={styles.bbFilePick}>
                    {unused.length > 0 && (
                        <select value="" onChange={(e) => { if (e.target.value) { onAttach(e.target.value); setOpen(false); } }} disabled={busy || working} aria-label="Attach one of the team’s files">
                            <option value="">Choose from the team’s files…</option>
                            {unused.map((f) => <option key={f.id} value={f.id}>{f.name} ({size(f.size)})</option>)}
                        </select>
                    )}
                    <label className={styles.bbBtnGhost}>
                        {working ? 'Uploading…' : 'Upload a new file'}
                        <input type="file" accept={ACCEPT} hidden disabled={working} onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ''; }} />
                    </label>
                    <button type="button" className={styles.linkBtn} onClick={() => { setOpen(false); setMsg(''); }}>Cancel</button>
                    <small className={styles.bbNote}>
                        PDF, images, Word, PowerPoint or Excel, up to 3 MB.
                        {step.n === 1 && ' A first email with an attachment is more likely to land in spam; the pitch page link often works better, with the file on a follow-up.'}
                    </small>
                </div>
            )}
            {msg && <p className={styles.workErr} role="alert">{msg}</p>}
        </div>
    );
}

export default function BeeBirdPanel({ lead, summary, me, onSummary }) {
    const [data, setData] = useState(null);       // { record, choices, mailbox, playbookReady, pitchUrl }
    const [busy, setBusy] = useState('');
    const [err, setErr] = useState('');
    const [manual, setManual] = useState('');
    const rec = data?.record;

    const apply = useCallback((d) => {
        setData(d);
        const r = d.record;
        onSummary?.(lead.key, r ? {
            stage: r.stage, owner: r.owner, sent: r.steps?.filter((s) => s.status === 'sent').length || 0,
            views: r.pitch?.views || 0, lastViewAt: r.pitch?.lastViewAt || 0,
            reply: r.reply ? { kind: r.reply.kind, at: r.reply.at, handled: Boolean(r.reply.handled) } : null,
        } : null);
    }, [lead.key, onSummary]);

    const load = useCallback(async () => {
        try { apply(await call('GET', null, lead.key)); setErr(''); } catch (e) { setErr(e.message); }
    }, [apply, lead.key]);
    useEffect(() => { load(); }, [load]);

    // while BeeBird writes, look again every few seconds
    useEffect(() => {
        if (rec?.stage !== 'researching') return undefined;
        const t = setInterval(load, 4000);
        return () => clearInterval(t);
    }, [rec?.stage, load]);

    const act = async (action, extra = {}, confirmText) => {
        if (confirmText && !window.confirm(confirmText)) return;
        setBusy(action); setErr('');
        try { apply(await call('POST', { action, key: lead.key, ...extra })); } catch (e) { setErr(e.message); }
        setBusy('');
    };

    if (!data) {
        return <div className={styles.bbPanel}><span className={styles.contactsLabel}>BeeBird</span><p className={styles.muted}>{err || 'Loading…'}</p></div>;
    }

    const head = (
        <div className={styles.bbPanelHead}>
            <span className={styles.contactsLabel}>BeeBird</span>
            {rec && <span className={styles.bbStage} data-stage={rec.stage}>{STAGE[rec.stage] || rec.stage}</span>}
            {rec?.pitch?.views > 0 && <span className={styles.bbViews}>Pitch page opened {rec.pitch.views}× · last {when(rec.pitch.lastViewAt)}</span>}
        </div>
    );

    if (!rec) {
        return (
            <div className={styles.bbPanel}>
                {head}
                <p className={styles.muted}>
                    BeeBird reads this company’s news and writes a brief, three emails and a page of ideas for them. You check and edit
                    everything, and nothing is sent until you approve it.
                    {!data.playbookReady && <> <b>First fill in the playbook</b> (<a href="/staff/beebird#playbook">Staff › BeeBird</a>), so it knows what we sell.</>}
                </p>
                <button type="button" className={styles.bbBtn} onClick={() => act('assign')} disabled={busy === 'assign'}>
                    {busy === 'assign' ? 'Starting…' : 'Assign to BeeBird'}
                </button>
                {err && <p className={styles.workErr} role="alert">{err}</p>}
            </div>
        );
    }

    if (rec.stage === 'researching') {
        return (
            <div className={styles.bbPanel}>
                {head}
                <p className={styles.muted} role="status">BeeBird is reading the news and writing. This takes about a minute.</p>
            </div>
        );
    }

    const sentAny = rec.steps?.some((s) => s.status === 'sent');
    const canEdit = ['review', 'approved', 'running', 'error'].includes(rec.stage);
    const check = rec.contact?.check;
    const b = rec.brief || {};
    const p = rec.pitch || {};
    const saveStep = (n, field) => (v) => act('step', { n, [field]: v });
    const savePitch = (field) => (v) => act('pitch', { pitch: { [field]: v } });
    const saveIdea = (i, field) => (v) => act('pitch', { pitch: { ideas: (p.ideas || []).map((x, j) => (j === i ? { ...x, [field]: v } : x)) } });

    const actions = <Actions rec={rec} data={data} busy={busy} act={act} me={me} sentAny={sentAny} />;

    return (
        <div className={styles.bbPanel}>
            <div className={styles.bbTop}>
                {head}
                {rec.stage === 'review' && actions}
            </div>
            {rec.stage === 'error' && <p className={styles.workErr} role="alert">{rec.error}</p>}
            {rec.waiting && ['approved', 'running'].includes(rec.stage) && <p className={styles.bbWait}>{WAIT[rec.waiting] || rec.waiting}</p>}

            {rec.reply && (
                <div className={styles.bbReply} data-kind={rec.reply.kind}>
                    <p><b>{REPLY[rec.reply.kind] || 'Replied'}</b> · {rec.reply.fromName || rec.reply.from} · {when(rec.reply.at)}{rec.reply.handled ? ` · taken over by ${rec.reply.handledBy}` : ''}</p>
                    {rec.reply.summary && <p>{rec.reply.summary}</p>}
                    <blockquote>{rec.reply.preview}</blockquote>
                    <div className={styles.bbActions}>
                        <a className={styles.bbBtn} href={rec.reply.webLink || 'https://outlook.office.com/mail/'} target="_blank" rel="noopener noreferrer" data-transition="manual">Open in Outlook</a>
                        {!rec.reply.handled && <button type="button" className={styles.bbBtnGhost} onClick={() => act('handled')} disabled={!!busy}>I’ve taken over</button>}
                        <button type="button" className={styles.bbBtnGhost} onClick={() => act('optout', {}, `Never email ${rec.contact?.email} again, from any mailbox?`)} disabled={!!busy}>Never email again</button>
                    </div>
                </div>
            )}

            {b.whyNow && (
                <details className={styles.bbBrief} open={rec.stage === 'review'}>
                    <summary>Lead brief</summary>
                    <dl>
                        <dt>Why now</dt><dd>{b.whyNow}</dd>
                        <dt>Who decides</dt><dd>{b.decisionMaker}</dd>
                        <dt>Fit</dt><dd>{b.fit}</dd>
                        <dt>Pitch first</dt><dd>{b.offer}</dd>
                        <dt>Opening angle</dt><dd>{b.angle}</dd>
                        <dt>Watch out for</dt><dd>{b.risks}</dd>
                        {b.questions?.length > 0 && <><dt>Ask on the call</dt><dd><ul>{b.questions.map((q, i) => <li key={i}>{q}</li>)}</ul></dd></>}
                    </dl>
                    {rec.playbookReady === false && <p className={styles.bbNote}>Written without a playbook, so it pitches in general terms. Fill it in on Staff › BeeBird, then “Write again”.</p>}
                </details>
            )}

            <div className={styles.bbBlock}>
                <h4>Write to</h4>
                {rec.contact?.email ? (
                    <p>
                        <b>{rec.contact.name || rec.contact.email}</b>{rec.contact.title ? `, ${rec.contact.title}` : ''} · {rec.contact.email}
                        {' '}<span className={styles.bbCheck} data-verdict={check?.verdict || 'none'}>{check ? ({ ok: 'checked', risky: 'can’t be proven', unknown: 'not checked', bad: 'doesn’t work' }[check.verdict]) : 'checking…'}</span>
                        {check?.verdict !== 'ok' && check?.text && <small className={styles.bbNote}>{check.text}</small>}
                    </p>
                ) : <p className={styles.muted}>Nobody chosen yet. Use “Get email” under Contacts below, or type an address.</p>}
                {!sentAny && canEdit && (
                    <div className={styles.bbContactRow}>
                        {data.choices.length > 0 && (
                            <select aria-label="Choose who to write to" value="" onChange={(e) => { const c = data.choices[Number(e.target.value)]; if (c) act('contact', c); }} disabled={!!busy}>
                                <option value="">Choose someone…</option>
                                {data.choices.map((c, i) => <option key={c.email} value={i}>{[c.name, c.title, c.email].filter(Boolean).join(' · ')}</option>)}
                            </select>
                        )}
                        <input type="email" placeholder="or type an email" value={manual} onChange={(e) => setManual(e.target.value)} aria-label="Email address to write to" />
                        <button type="button" className={styles.bbBtnGhost} disabled={!manual || !!busy} onClick={() => { act('contact', { email: manual }); setManual(''); }}>Use this</button>
                        {rec.contact?.email && <button type="button" className={styles.linkBtn} onClick={() => act('recheck')} disabled={!!busy}>{busy === 'recheck' ? 'Checking…' : 'Check again'}</button>}
                    </div>
                )}
            </div>

            {rec.steps?.length > 0 && <>
            <div className={styles.bbBlock}>
                <h4>Emails</h4>
                <p className={styles.bbNote}>{'{first_name}'} becomes their first name and {'{pitch_link}'} the page below. Your sign-off is added from the playbook. Follow-ups go as replies in the same thread and stop the moment they answer.</p>
                {(rec.steps || []).map((s) => (
                    <div key={s.n} className={styles.bbEmail} data-status={s.status}>
                        <p className={styles.bbEmailHead}>
                            <b>Email {s.n}</b> · {s.n === 1 ? 'first' : `day ${s.day}, if no reply`}
                            {s.status === 'sent' && <> · sent {when(s.sentAt)}</>}
                            {s.status === 'skipped' && <> · not sent</>}
                            {s.status === 'failed' && <> · failed: {s.error}</>}
                            {s.status === 'approved' && s.error && <> · last try failed: {s.error}</>}
                        </p>
                        {s.n === 1 && <Field label="Subject" value={s.subject} onSave={saveStep(1, 'subject')} disabled={!canEdit || s.status === 'sent' || !!busy} max={150} />}
                        <Field label={s.n === 1 ? 'Email' : 'Follow-up'} value={s.body} rows={s.n === 1 ? 8 : 5} onSave={saveStep(s.n, 'body')} disabled={!canEdit || ['sent', 'skipped'].includes(s.status) || !!busy} max={3000} />
                        <Attachments step={s} canEdit={canEdit} busy={!!busy}
                            onAttach={(fileId) => act('attach', { n: s.n, fileId })} onDetach={(fileId) => act('detach', { n: s.n, fileId })} />
                    </div>
                ))}
            </div>

            <details className={styles.bbBlock}>
                <summary><h4>Pitch page</h4> {data.pitchUrl && <a href={data.pitchUrl.replace(/^https?:\/\/[^/]+/, '')} target="_blank" rel="noopener" data-transition="manual">{p.published ? 'Open the live page' : 'Preview'}</a>}</summary>
                <p className={styles.bbNote}>{p.published ? 'Live: linked from the first email. Visits show above.' : 'Goes live when you approve. Only staff can see it before.'}</p>
                <Field label="Headline" value={p.headline} onSave={savePitch('headline')} disabled={!canEdit || !!busy} max={160} />
                <Field label="Introduction" value={p.intro} rows={3} onSave={savePitch('intro')} disabled={!canEdit || !!busy} max={1200} />
                {(p.ideas || []).map((x, i) => (
                    <div key={i} className={styles.bbIdea}>
                        <Field label={`Idea ${i + 1}`} value={x.title} onSave={saveIdea(i, 'title')} disabled={!canEdit || !!busy} max={120} />
                        <Field label="" value={x.body} rows={3} onSave={saveIdea(i, 'body')} disabled={!canEdit || !!busy} max={1200} />
                    </div>
                ))}
                <Field label="Our result (from the playbook)" value={p.proof} rows={2} onSave={savePitch('proof')} disabled={!canEdit || !!busy} max={1200} hint="Leave empty if none fits." />
                <Field label="Closing line" value={p.closing} onSave={savePitch('closing')} disabled={!canEdit || !!busy} max={400} />
            </details>
            </>}

            {rec.stage !== 'review' && actions}
            {err && <p className={styles.workErr} role="alert">{err}</p>}

            {rec.log?.length > 0 && (
                <details className={styles.bbLog}>
                    <summary>History</summary>
                    <ul>{[...rec.log].reverse().slice(0, 12).map((l, i) => <li key={i}>{when(l.at)} · {l.by}: {l.what}</li>)}</ul>
                </details>
            )}
        </div>
    );
}

function Actions({ rec, data, busy, act, me, sentAny }) {
    return (
            <div className={styles.bbActions}>
                {rec.stage === 'review' && (
                    <button type="button" className={styles.bbBtn} disabled={!!busy || !data.mailbox}
                        title={data.mailbox ? undefined : 'Connect your Outlook on Staff › BeeBird first'}
                        onClick={() => act('approve', {}, `Send these 3 emails to ${rec.contact?.email || 'this contact'} from your Outlook (${me.email})? The first goes now (in office hours), the follow-ups on day 3 and 7 unless they reply.`)}>
                        {busy === 'approve' ? 'Approving…' : 'Approve and send from my Outlook'}
                    </button>
                )}
                {['review', 'error', 'stopped', 'finished'].includes(rec.stage) && !sentAny && (
                    <button type="button" className={styles.bbBtnGhost} onClick={() => act('again', {}, 'Have BeeBird write the brief, emails and page again? Your edits will be replaced.')} disabled={!!busy}>
                        {busy === 'again' ? 'Starting…' : 'Write again'}
                    </button>
                )}
                {['approved', 'running', 'review'].includes(rec.stage) && (
                    <button type="button" className={styles.bbBtnGhost} onClick={() => act('stop', {}, rec.stage === 'review' ? 'Drop these drafts?' : 'Stop the emails that haven’t gone yet?')} disabled={!!busy}>
                        {rec.stage === 'review' ? 'Drop' : 'Stop follow-ups'}
                    </button>
                )}
                {!data.mailbox && rec.stage === 'review' && <a className={styles.linkBtn} href="/staff/beebird">Connect your Outlook</a>}
            </div>
    );
}
