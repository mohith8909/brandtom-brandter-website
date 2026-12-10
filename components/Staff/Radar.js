'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { STATUSES, statusLabel, isOpen, okKey, NOTE_MAX, NEXT_STEP_MAX } from '@/lib/staff/statuses';
import { companyKey } from '@/lib/news/leads';
import { dealScore, dealScoreText, dealBand, parseRupees, rupees } from '@/lib/beebird/score';
import BeeBirdPanel from './BeeBirdPanel';
import styles from './Staff.module.css';

/*
 * The Lead Radar list: filter by heat, kind of sign, South India, where we are with
 * the lead and name; each lead shows its signs, the stories behind them, its status,
 * owner and notes (shared by all staff), and one-click ways to find the company's
 * contacts (searches only: nothing is scraped).
 */

const LEVELS = [
    { id: 'all', label: 'All leads' },
    { id: 'hot', label: 'Hot' },
    { id: 'warm', label: 'Warm' },
];
const PIPES = [
    { id: 'open', label: 'Open' },
    ...STATUSES,
    { id: 'any', label: 'Everything' },
];
const COLORS = {
    pitch: 'var(--c-coral)', 'cmo-new': 'var(--c-magenta)', 'cmo-exit': 'var(--c-plum)', funding: 'var(--c-lime)',
    rebrand: 'var(--c-blue)', entry: 'var(--c-royal)', stores: '#e08a1e', ipo: '#5b616d', launch: 'var(--c-lime)',
};

const ERRORS = {
    nothing_new: 'Nothing new in the last 24 hours, so there’s nothing to send.',
    not_configured: 'Apollo isn’t connected yet (APOLLO_API_KEY on the server).',
};

const fmt = (ms) => new Date(ms).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });
const fmtTime = (ms) => new Date(ms).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
const ago = (ms) => {
    const d = Math.floor((Date.now() - ms) / 86400000);
    return d <= 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`;
};
const first = (name) => String(name || '').split(' ')[0];
// "ajay.jaison@…" -> "Ajay Jaison", for colleagues who haven't signed in yet
const nameFromEmail = (email) => String(email || '').split('@')[0].replace(/[._-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());


const dayStart = (ms = Date.now()) => { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); };
const toInput = (ms) => { if (!ms) return ''; const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const fromInput = (v) => { if (!v) return null; const [y, m, d] = v.split('-').map(Number); return new Date(y, m - 1, d, 10).getTime(); };
const followUpText = (ms) => {
    const days = Math.round((dayStart(ms) - dayStart()) / 86400000);
    return days < 0 ? `Follow-up overdue (${-days} ${days === -1 ? 'day' : 'days'})` : days === 0 ? 'Follow up today' : days === 1 ? 'Follow up tomorrow' : `Follow up ${fmt(ms)}`;
};

async function post(url, body) {
    const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) throw new Error('Your sign-in has expired. Refresh the page to sign in again.');
    if (!res.ok || !data.ok) {
        const e = new Error(ERRORS[data.error] || (data.error === 'provider' && data.message) || 'Couldn’t save that. Please try again.');
        e.code = data.error;
        throw e;
    }
    return data;
}

/* ---------- the morning email switch ---------- */

function DailyEmail({ me }) {
    const [on, setOn] = useState(me.digest);
    const [msg, setMsg] = useState('');
    const [busy, setBusy] = useState(false);
    const toggle = async () => {
        const next = !on;
        setOn(next); setMsg('');
        try { await post('/api/staff/digest', { digest: next }); } catch (e) { setOn(!next); setMsg(e.message); }
    };
    const test = async () => {
        setBusy(true); setMsg('');
        try { await post('/api/staff/digest', { test: true }); setMsg(`Sent to ${me.email}.`); } catch (e) { setMsg(e.message); }
        setBusy(false);
    };
    return (
        <div className={styles.daily}>
            <label className={styles.switch}>
                <input type="checkbox" checked={on} onChange={toggle} />
                <span className={styles.switchTrack} aria-hidden="true" />
                <span>Email me new leads every morning <small>(9 am, not Sundays)</small></span>
            </label>
            <a className={styles.dailyLink} href="/api/staff/digest" target="_blank" rel="noopener" data-transition="manual">Preview</a>
            <button type="button" className={styles.dailyLink} onClick={test} disabled={busy}>{busy ? 'Sending…' : 'Send me a test'}</button>
            {msg && <span className={styles.dailyMsg} role="status">{msg}</span>}
        </div>
    );
}

/* ---------- contacts for one lead ---------- */

const telHref = (n) => `tel:${String(n).replace(/[^\d+]/g, '')}`;
const linkOf = (u) => (String(u).startsWith('http') ? u : `https://${u}`);

// what the background lookup is doing for one lead that has no contacts yet
function lookupText(lead, lookup) {
    if (lookup.failed?.[lead.key]) return { failed: true, text: `Couldn’t look this up: ${lookup.failed[lead.key].message}. ` };
    if (lookup.current === lead.key) return { text: 'Looking up now… ' };
    const i = lookup.queued?.indexOf(lead.key) ?? -1;
    if (i >= 0) {
        const wait = i === 0 ? 'next in line' : `${i} ${i === 1 ? 'company' : 'companies'} ahead`;
        return { text: `Queued for a free lookup (${wait}${lookup.paused ? ', paused until the next hour' : ''}). ` };
    }
    return { text: 'Not looked up yet. ' };
}

function Contacts({ lead, record, providers, onRecord, lookup }) {
    const paid = [providers.apollo && 'Apollo company details', providers.hunter && 'a Hunter email search'].filter(Boolean);
    const [busy, setBusy] = useState('');
    const [err, setErr] = useState('');
    const fetchNow = async () => {
        setBusy('fetch'); setErr('');
        try { const { contacts } = await post('/api/staff/contacts', { key: lead.key, company: lead.company }); onRecord(lead.key, contacts); } catch (e) { setErr(e.message); }
        setBusy('');
    };
    const reveal = async (id) => {
        setBusy(String(id)); setErr('');
        try { const { contacts } = await post('/api/staff/contacts', { key: lead.key, reveal: id }); onRecord(lead.key, contacts); } catch (e) { setErr(e.message); }
        setBusy('');
    };

    if (!record) {
        const state = busy === 'fetch' ? { text: 'Looking up now… ' } : lookupText(lead, lookup);
        return (
            <div className={styles.contactsBox}>
                <span className={styles.contactsLabel}>Contacts</span>
                <p className={`${styles.contactsWait} ${state.failed ? styles.workErr : ''}`}>
                    {state.text}
                    {busy !== 'fetch' && lookup.current !== lead.key && (
                        <button type="button" className={styles.linkBtn} onClick={fetchNow}
                            title={paid.length ? `Also uses ${paid.join(' and ')} (1 credit each). Saved for everyone.` : undefined}>
                            {state.failed ? 'Try again' : 'Get contacts now'}
                        </button>
                    )}
                </p>
                {err && <p className={styles.workErr} role="alert">{err}</p>}
            </div>
        );
    }

    const c = record.company || {};
    const phones = [...new Set([c.phone, ...(record.site?.phones || [])].filter(Boolean))];
    const emails = [...new Set([...(record.general || []), ...(record.site?.emails || [])])].slice(0, 6);
    const place = [c.city, c.state].filter(Boolean).join(', ');
    const facts = [c.industry, c.employees && `${Number(c.employees).toLocaleString('en-IN')} people`, c.founded && `since ${c.founded}`].filter(Boolean).join(' · ');
    return (
        <div className={styles.contactsBox}>
            <span className={styles.contactsLabel}>Contacts</span>
            <div className={styles.companyRow}>
                {c.website && <a className={styles.contact} href={linkOf(c.website)} target="_blank" rel="noopener noreferrer" data-transition="manual">{c.domain || 'Website'}</a>}
                {c.linkedin && <a className={styles.contact} href={linkOf(c.linkedin)} target="_blank" rel="noopener noreferrer" data-transition="manual">LinkedIn page</a>}
                {phones.map((p) => <a key={p} className={styles.contact} href={telHref(p)}>{p}</a>)}
                {emails.map((e) => <a key={e} className={styles.contact} href={`mailto:${e}`}>{e}</a>)}
                {!c.website && !phones.length && !emails.length && <span className={styles.muted}>No website or office contacts found.</span>}
            </div>
            {(place || facts || c.address) && <p className={styles.muted}>{[c.address || place, facts].filter(Boolean).join(' · ')}</p>}

            {record.people?.length > 0 ? (
                <ul className={styles.people}>
                    {record.people.map((p) => (
                        <li key={p.id}>
                            <div className={styles.person}>
                                <b>{p.name}</b>
                                <span>{p.title}{p.city ? ` · ${p.city}` : ''}{p.source ? ` · via ${p.source}` : ''}</span>
                            </div>
                            <div className={styles.personWays}>
                                {p.linkedin && <a className={styles.contact} href={linkOf(p.linkedin)} target="_blank" rel="noopener noreferrer" data-transition="manual">LinkedIn</a>}
                                {p.revealed ? (
                                    <>
                                        {p.revealed.emails.map((e) => <a key={e.email} className={styles.contact} href={`mailto:${e.email}`} title={[e.type, e.grade].filter(Boolean).join(', ')}>{e.email}</a>)}
                                        {p.revealed.phones.map((ph) => <a key={ph.number} className={styles.contact} href={telHref(ph.number)}>{ph.number}</a>)}
                                        {!p.revealed.emails.length && !p.revealed.phones.length && <span className={styles.muted}>No email on record</span>}
                                    </>
                                ) : providers.apollo && p.source === 'Apollo' && p.canReveal ? (
                                    <button type="button" className={styles.reveal} onClick={() => reveal(p.id)} disabled={busy === String(p.id)} title="Uses 1 Apollo credit (none if nothing is found). Saved for everyone.">
                                        {busy === String(p.id) ? 'Getting…' : 'Get email · 1 credit'}
                                    </button>
                                ) : p.source === 'Apollo' ? <span className={styles.muted}>No email listed</span> : null}
                            </div>
                        </li>
                    ))}
                </ul>
            ) : (
                <p className={styles.muted}>
                    {providers.apollo || providers.hunter
                        ? (c.domain ? 'No marketing people listed for this company yet.' : 'Couldn’t find this company’s website, so people can’t be looked up. Try “Refresh”.')
                        : 'Connect Apollo (APOLLO_API_KEY) and Hunter (HUNTER_API_KEY) to see the marketing people and founders to contact.'}
                </p>
            )}
            <p className={styles.sourceLine}>
                {record.sources?.length ? `From ${record.sources.join(' and ')}` : 'Nothing found'} · {ago(record.fetchedAt)}
                {' · '}<button type="button" className={styles.linkBtn} onClick={fetchNow} disabled={busy === 'fetch'}>{busy === 'fetch' ? 'Refreshing…' : paid.length ? 'Refresh with full details' : 'Refresh'}</button>
                {record.errors?.length > 0 && <span className={styles.workErr}> · {record.errors[0]}</span>}
            </p>
            {err && <p className={styles.workErr} role="alert">{err}</p>}
        </div>
    );
}

/* ---------- status, owner and notes on one lead ---------- */

export function Work({ lead, state, notes, staff, me, onState, onNote }) {
    const [open, setOpen] = useState(false);
    const [draft, setDraft] = useState('');
    const [err, setErr] = useState('');
    const [saving, setSaving] = useState(false);
    const status = state?.status || 'new';
    const owner = state?.owner || '';
    const followUp = state?.followUp || null;
    const value = state?.value ?? null;
    const nextStep = state?.nextStep || '';
    const [valueText, setValueText] = useState(value != null ? rupees(value).slice(1) : '');
    const [stepText, setStepText] = useState(nextStep);
    useEffect(() => { setValueText(value != null ? rupees(value).slice(1) : ''); }, [value]);
    useEffect(() => { setStepText(nextStep); }, [nextStep]);
    const people = useMemo(() => {
        const list = staff.filter((p) => p.email !== me.email);
        if (owner && owner !== me.email && !list.some((p) => p.email === owner)) list.push({ email: owner, name: nameFromEmail(owner) });
        return list;
    }, [staff, me.email, owner]);

    const change = async (patch) => {
        const before = state;
        setErr('');
        onState(lead.key, { ...(state || {}), status, owner: owner || null, followUp, value, nextStep: nextStep || null, ...patch, updatedBy: me.name, updatedAt: Date.now() });
        try {
            const { state: saved } = await post('/api/staff/leads', { key: lead.key, company: lead.company, ...patch });
            onState(lead.key, saved);
        } catch (e) { onState(lead.key, before); setErr(e.message); }
    };
    const save = async (e) => {
        e.preventDefault();
        if (!draft.trim()) return;
        setSaving(true); setErr('');
        try {
            const { note } = await post('/api/staff/leads', { key: lead.key, company: lead.company, note: draft });
            onNote(lead.key, note);
            setDraft('');
        } catch (e2) { setErr(e2.message); }
        setSaving(false);
    };
    const nameOf = (email) => (email === me.email ? 'you' : first(staff.find((p) => p.email === email)?.name || nameFromEmail(email)));
    const saveValue = () => {
        const v = parseRupees(valueText);
        if (Number.isNaN(v)) { setErr('Type the deal value as a number, like 450000, 4.5 L or 1.2 Cr.'); return; }
        if (v !== value) change({ value: v });
    };
    const saveStep = () => { if (stepText.trim() !== nextStep) change({ nextStep: stepText.trim() }); };
    const onEnter = (fn) => (e) => { if (e.key === 'Enter') { e.preventDefault(); fn(); e.currentTarget.blur(); } };

    return (
        <div className={styles.work}>
            <div className={styles.workRow}>
                <label className={styles.field}>
                    <span>Status</span>
                    <select value={status} onChange={(e) => change({ status: e.target.value })} data-status={status}>
                        {STATUSES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                    </select>
                </label>
                <label className={styles.field}>
                    <span>Owner</span>
                    <select value={owner} onChange={(e) => change({ owner: e.target.value })}>
                        <option value="">Nobody yet</option>
                        <option value={me.email}>Me ({first(me.name)})</option>
                        {people.map((p) => <option key={p.email} value={p.email}>{p.name}</option>)}
                    </select>
                </label>
                {!owner && (
                    <button type="button" className={styles.claim} onClick={() => change({ owner: me.email })}>I’ll take it</button>
                )}
                <label className={styles.field}>
                    <span>Follow up</span>
                    <input type="date" value={toInput(followUp)} onChange={(e) => change({ followUp: fromInput(e.target.value) })} />
                </label>
                <button type="button" className={styles.notesBtn} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
                    {notes.length ? `Notes (${notes.length})` : 'Add a note'}
                </button>
                <button type="button" className={styles.notesBtn}
                    onClick={() => window.dispatchEvent(new CustomEvent('bb-chat', { detail: { to: owner && owner !== me.email ? owner : 'team', leadKey: lead.key } }))}>
                    Message
                </button>
                {followUp && isOpen(status) && <span className={`${styles.due} ${dayStart(followUp) <= dayStart() ? styles.dueNow : ''}`}>{followUpText(followUp)}</span>}
            </div>
            <div className={styles.workRow}>
                <label className={`${styles.field} ${styles.valueField}`}>
                    <span>Deal value</span>
                    <span className={styles.rupeeInput}>
                        <span aria-hidden="true">₹</span>
                        <input type="text" inputMode="decimal" value={valueText} placeholder="e.g. 4.5 L"
                            onChange={(e) => setValueText(e.target.value)} onBlur={saveValue} onKeyDown={onEnter(saveValue)} />
                    </span>
                </label>
                <label className={`${styles.field} ${styles.stepField}`}>
                    <span>Next step</span>
                    <input type="text" value={stepText} maxLength={NEXT_STEP_MAX} placeholder="e.g. Send credentials deck to the CMO"
                        onChange={(e) => setStepText(e.target.value)} onBlur={saveStep} onKeyDown={onEnter(saveStep)} />
                </label>
                {isOpen(status) && (owner || status !== 'new') && !nextStep && <span className={`${styles.due} ${styles.dueNow}`}>No next step</span>}
                {state?.updatedAt && (state.status !== 'new' || state.owner) && (
                    <span className={styles.updated}>
                        {owner ? `${nameOf(owner) === 'you' ? 'Yours' : `${nameOf(owner)}’s`} · ` : ''}updated by {state.updatedBy === me.name ? 'you' : first(state.updatedBy)}, {ago(state.updatedAt)}
                    </span>
                )}
            </div>
            {open && (
                <div className={styles.notes}>
                    {notes.length > 0 && (
                        <ul className={styles.noteList}>
                            {notes.map((n) => (
                                <li key={n.id}>
                                    <p>{n.body}</p>
                                    <small>{n.author === me.email ? 'You' : n.authorName || n.author} · {fmtTime(n.at)}</small>
                                </li>
                            ))}
                        </ul>
                    )}
                    <form className={styles.noteForm} onSubmit={save}>
                        <label className="sr-only" htmlFor={`note-${lead.key}`}>Note about {lead.company}</label>
                        <textarea id={`note-${lead.key}`} value={draft} maxLength={NOTE_MAX} rows={2} onChange={(e) => setDraft(e.target.value)}
                            placeholder="Who you spoke to, what they need, when to follow up…" />
                        <button type="submit" disabled={saving || !draft.trim()}>{saving ? 'Saving…' : 'Save note'}</button>
                    </form>
                </div>
            )}
            {err && <p className={styles.workErr} role="alert">{err}</p>}
        </div>
    );
}

/* ---------- the list ---------- */

const PAGE = 30;
const SORTS = [
    { id: 'deal', label: 'Best deals first' },
    { id: 'score', label: 'Strongest news first' },
    { id: 'newest', label: 'Newest news first' },
    { id: 'followup', label: 'Follow-up date' },
    { id: 'company', label: 'Company A–Z' },
];

// "Raised funding +3 · South India +2 · more stories +1.5", from the server's score breakdown
function whyText(lead, signals) {
    const w = lead.why;
    if (!w) return lead.quiet ? 'Kept on the list because the team is working on it; no recent news.' : '';
    const bits = w.parts.map((p) => `${signals[p.type] || p.type} +${p.pts}`);
    if (w.south) bits.push(`South India +${w.south}`);
    if (w.extra) bits.push(`more stories +${w.extra}`);
    return `Score ${lead.score}: ${bits.join(' · ')}. Fresher news counts for more.`;
}

// the BeeBird chip on a lead's title line
const BEE_CHIP = { researching: 'BeeBird writing', review: 'BeeBird: approve', approved: 'BeeBird: sending', running: 'BeeBird: following up', finished: 'BeeBird: no reply', stopped: 'BeeBird stopped', error: 'BeeBird: check' };
const beeChip = (b) => {
    if (!b) return null;
    if (b.reply) return b.reply.kind === 'interested' ? 'Replied: interested' : b.reply.kind === 'opt_out' ? 'Replied: no' : 'Replied';
    return BEE_CHIP[b.stage] || null;
};

export default function Radar({ leads, signals, pipeline, contacts: savedContacts, providers, lookup: savedLookup, me, storage, beebird: savedBee }) {
    const [level, setLevel] = useState('all');
    const [type, setType] = useState('');
    const [south, setSouth] = useState(false);
    const [pipe, setPipe] = useState('open');
    const [mine, setMine] = useState(false);
    const [q, setQ] = useState('');
    const [sort, setSort] = useState('deal');
    const [top10, setTop10] = useState(false);
    const [showQuiet, setShowQuiet] = useState(false);
    const [limit, setLimit] = useState(PAGE);
    const [rows, setRows] = useState(() => new Set());     // leads opened up
    const [seen, setSeen] = useState(() => new Set());     // opened at least once (kept mounted so drafts survive)
    const [stories, setStories] = useState(() => new Set());
    const [states, setStates] = useState(pipeline.states);
    const [notes, setNotes] = useState(pipeline.notes);
    const [contacts, setContacts] = useState(savedContacts || {});
    // "Find contacts": any company by name, listed here or not (same key as a lead, so a listed one shows its saved contacts)
    const [finder, setFinder] = useState(null);
    const findKey = q.trim() ? companyKey(q.trim()) : '';
    const [bee, setBee] = useState(savedBee || {});
    const onBee = useMemo(() => (key, sum) => setBee((b) => { const n = { ...b }; if (sum) n[key] = sum; else delete n[key]; return n; }), []);
    const [lookup, setLookup] = useState(savedLookup || { queued: [], current: null, failed: {}, paused: false });
    const [region, setRegion] = useState('');
    const [city, setCity] = useState('');
    const since = useRef(Math.max(0, ...Object.values(savedContacts || {}).map((r) => r?.fetchedAt || 0)));

    const openRow = (key, on) => {
        setRows((s) => { const n = new Set(s); if (on ?? !n.has(key)) n.add(key); else n.delete(key); return n; });
        setSeen((s) => (s.has(key) ? s : new Set(s).add(key)));
    };

    // links from the morning email open the radar on one company
    useEffect(() => {
        const openMatches = (company) => {
            const c = company.toLowerCase();
            leads.filter((l) => l.company.toLowerCase() === c).forEach((l) => openRow(l.key, true));
        };
        const fromUrl = new URLSearchParams(window.location.search).get('q');
        if (fromUrl) { setQ(fromUrl); setPipe('any'); openMatches(fromUrl); }
        // a lead mentioned in the team chat
        const onFind = (e) => {
            const company = e.detail?.company;
            if (!company) return;
            setQ(company); setPipe('any'); setLevel('all'); setType(''); setSouth(false); setMine(false); setRegion(''); setCity('');
            openMatches(company);
            setTimeout(() => document.querySelector('ol[data-leads] > li')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
        };
        window.addEventListener('bb-radar-find', onFind);
        return () => window.removeEventListener('bb-radar-find', onFind);
    }, [leads]);

    // while background lookups are running, pick up their results and progress
    const lookupBusy = Boolean(lookup.queued?.length || lookup.current);
    useEffect(() => {
        if (!lookupBusy) return undefined;
        const t = setInterval(async () => {
            if (document.hidden) return;
            try {
                const res = await fetch(`/api/staff/contacts?since=${since.current}`, { cache: 'no-store' });
                if (!res.ok) return;
                const data = await res.json();
                if (!data.ok) return;
                const recs = data.contacts || {};
                if (Object.keys(recs).length) {
                    since.current = Math.max(since.current, ...Object.values(recs).map((r) => r?.fetchedAt || 0));
                    setContacts((c) => ({ ...c, ...recs }));
                }
                setLookup(data.state);
            } catch { /* try again next time */ }
        }, 15000);
        return () => clearInterval(t);
    }, [lookupBusy]);

    // states and their cities, busiest first, for the place filters
    const places = useMemo(() => {
        const st = {}, ct = {};
        for (const l of leads) {
            for (const x of l.states || []) st[x] = (st[x] || 0) + 1;
            for (const x of l.cities || []) ct[x] = (ct[x] || 0) + 1;
        }
        const byCount = (o) => Object.entries(o).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
        return { states: byCount(st), cities: byCount(ct) };
    }, [leads]);
    const cityOptions = useMemo(() => (region
        ? places.cities.filter(([c]) => leads.some((l) => l.cities?.includes(c) && l.states?.includes(region)))
        : places.cities), [places, region, leads]);

    const statusOf = (key) => states[key]?.status || 'new';
    // BeeBird deal score for every lead, from its news, contacts and where we are with it
    const deals = useMemo(() => Object.fromEntries(leads.map((l) => [l.key, dealScore(l, contacts[l.key], states[l.key])])), [leads, contacts, states]);
    // your top 10: open leads that are yours or nobody's, best deals first
    const topKeys = useMemo(() => new Set(leads
        .filter((l) => isOpen(states[l.key]?.status || 'new') && (!states[l.key]?.owner || states[l.key].owner === me.email))
        .sort((a, b) => deals[b.key].score - deals[a.key].score || b.score - a.score)
        .slice(0, 10).map((l) => l.key)), [leads, states, deals, me.email]);
    const nameOf = (email) => (email === me.email ? 'You' : first(pipeline.staff.find((p) => p.email === email)?.name || nameFromEmail(email)));

    const counts = useMemo(() => ({
        hot: leads.filter((l) => l.level === 'hot').length,
        warm: leads.filter((l) => l.level === 'warm').length,
        mine: leads.filter((l) => states[l.key]?.owner === me.email && isOpen(states[l.key]?.status || 'new')).length,
        talks: leads.filter((l) => states[l.key]?.status === 'talks').length,
        due: leads.filter((l) => { const s = states[l.key]; return s?.owner === me.email && s.followUp && isOpen(s.status) && dayStart(s.followUp) <= dayStart(); }).length,
        // money: open deals with a value, and what's been won
        pipeline: Object.values(states).filter((s) => s.value && isOpen(s.status)).reduce((a, s) => a + s.value, 0),
        won: Object.values(states).filter((s) => s.value && s.status === 'won').reduce((a, s) => a + s.value, 0),
    }), [leads, states, me.email]);

    // a "watch" lead nobody is working on: weak or old signs, hidden unless asked for
    const isQuiet = (l) => {
        if (l.level !== 'watch') return false;
        const s = states[l.key];
        return !(s && (s.status !== 'new' || s.owner)) && !notes[l.key]?.length;
    };

    const { shown, hiddenQuiet } = useMemo(() => {
        const needle = q.trim().toLowerCase();
        const base = leads.filter((l) => {
            const st = states[l.key]?.status || 'new';
            return (level === 'all' || l.level === level)
                && (!type || l.types.includes(type))
                && (!south || l.south)
                && (!region || l.states?.includes(region))
                && (!city || l.cities?.includes(city))
                && (pipe === 'any' || (pipe === 'open' ? isOpen(st) : st === pipe))
                && (!mine || states[l.key]?.owner === me.email)
                && (!top10 || topKeys.has(l.key))
                && (!needle || l.company.toLowerCase().includes(needle) || l.signals.some((s) => s.title.toLowerCase().includes(needle)));
        });
        // a search finds every company, quiet or not
        const list = showQuiet || needle || top10 ? base : base.filter((l) => !isQuiet(l));
        const fu = (l) => states[l.key]?.followUp || Infinity;
        if (sort === 'newest') list.sort((a, b) => b.latest - a.latest);
        else if (sort === 'company') list.sort((a, b) => a.company.localeCompare(b.company));
        else if (sort === 'followup') list.sort((a, b) => fu(a) - fu(b) || b.score - a.score);
        else if (sort === 'deal' || top10) list.sort((a, b) => deals[b.key].score - deals[a.key].score || b.score - a.score);
        // 'score': the server's order (strongest, then newest)
        return { shown: list, hiddenQuiet: base.length - list.length };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [leads, level, type, south, region, city, pipe, mine, top10, topKeys, deals, q, states, notes, me.email, showQuiet, sort]);

    // a new filter starts from the top of the list
    useEffect(() => { setLimit(PAGE); }, [level, type, south, region, city, pipe, mine, top10, q, showQuiet, sort]);

    // which kinds of sign actually appear, for the filter chips
    const presentTypes = useMemo(() => Object.keys(signals).filter((t) => leads.some((l) => l.types.includes(t))), [leads, signals]);

    const toggleStories = (key) => setStories((s) => { const n = new Set(s); if (n.has(key)) n.delete(key); else n.add(key); return n; });
    const onState = (key, st) => setStates((s) => { const n = { ...s }; if (st) n[key] = st; else delete n[key]; return n; });
    const onRecord = (key, rec) => {
        setContacts((c) => ({ ...c, [key]: rec }));
        setLookup((lk) => { if (!lk.failed?.[key]) return lk; const failed = { ...lk.failed }; delete failed[key]; return { ...lk, failed }; });
    };
    const onNote = (key, note) => setNotes((s) => ({ ...s, [key]: [note, ...(s[key] || [])] }));

    const page = shown.slice(0, limit);
    const allOpen = page.length > 0 && page.every((l) => rows.has(l.key));

    return (
        <div className={styles.radar}>
            <DailyEmail me={me} />

            <div className={styles.stats}>
                <div className={`${styles.stat} ${styles.statHot}`}><b>{counts.hot}</b><span>hot leads</span></div>
                <div className={styles.stat}><b>{counts.warm}</b><span>warm leads</span></div>
                <div className={styles.stat}><b>{counts.talks}</b><span>in talks</span></div>
                <div className={`${styles.stat} ${counts.due ? styles.statDue : ''}`}><b>{counts.due}</b><span>follow-ups due</span></div>
                <button type="button" className={`${styles.stat} ${styles.statBtn} ${mine ? styles.statOn : ''}`} aria-pressed={mine} onClick={() => setMine((m) => !m)}>
                    <b>{counts.mine}</b><span>assigned to you</span>
                </button>
                <button type="button" className={`${styles.stat} ${styles.statBtn} ${styles.statTop} ${top10 ? styles.statOn : ''}`} aria-pressed={top10}
                    title="Open leads that are yours or nobody’s, with the best BeeBird deal scores" onClick={() => { setTop10((t) => !t); setPipe('open'); }}>
                    <b>{topKeys.size}</b><span>your top {topKeys.size === 1 ? 'deal' : 'deals'} today</span>
                </button>
                <div className={styles.stat} title="Total value of open deals that have a value"><b>{rupees(counts.pipeline, { short: true }) || '₹0'}</b><span>open pipeline</span></div>
                <div className={`${styles.stat} ${counts.won ? styles.statWon : ''}`}><b>{rupees(counts.won, { short: true }) || '₹0'}</b><span>won</span></div>
            </div>

            <div className={styles.filters}>
                <div className={styles.levels} role="group" aria-label="Lead heat">
                    {LEVELS.map((l) => (
                        <button key={l.id} type="button" aria-pressed={level === l.id} className={`${styles.chip} ${level === l.id ? styles.chipOn : ''}`} onClick={() => setLevel(l.id)}>
                            {l.label}
                        </button>
                    ))}
                    <button type="button" aria-pressed={south} className={`${styles.chip} ${south ? styles.chipOn : ''}`} onClick={() => setSouth((s) => !s)}>
                        South India only
                    </button>
                </div>
                <div className={styles.placeFilters}>
                    <label className={styles.field}>
                        <span className="sr-only">State</span>
                        <select value={region} onChange={(e) => { setRegion(e.target.value); setCity(''); }}>
                            <option value="">All states</option>
                            {places.states.map(([st, n]) => <option key={st} value={st}>{st} ({n})</option>)}
                        </select>
                    </label>
                    <label className={styles.field}>
                        <span className="sr-only">City</span>
                        <select value={city} onChange={(e) => setCity(e.target.value)}>
                            <option value="">All cities</option>
                            {cityOptions.map(([c, n]) => <option key={c} value={c}>{c} ({n})</option>)}
                        </select>
                    </label>
                </div>
                <label className={styles.search}>
                    <span className="sr-only">Search companies</span>
                    <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a company…" />
                </label>
                <button type="button" className={styles.findBtn} disabled={!okKey(findKey)}
                    title="Look up this company’s website, people and emails, even if it isn’t on the radar"
                    onClick={() => setFinder({ key: findKey, company: q.trim().slice(0, 200) })}>
                    Find contacts
                </button>
            </div>
            {finder && (
                <section className={styles.finder} aria-label={`Contacts for ${finder.company}`}>
                    <div className={styles.finderHead}>
                        <b>{finder.company}</b>
                        <button type="button" className={styles.linkBtn} onClick={() => setFinder(null)}>Close</button>
                    </div>
                    <Contacts key={finder.key} lead={finder} record={contacts[finder.key]} providers={providers} onRecord={onRecord} lookup={lookup} />
                </section>
            )}
            <div className={styles.types} role="group" aria-label="Where we are with the lead">
                <span className={styles.rowLabel}>Our progress</span>
                {PIPES.map((p) => (
                    <button key={p.id} type="button" aria-pressed={pipe === p.id} className={`${styles.type} ${pipe === p.id ? styles.typeOn : ''}`} onClick={() => setPipe(p.id)}>
                        {p.label}
                    </button>
                ))}
            </div>
            <div className={styles.types} role="group" aria-label="Kind of sign">
                <span className={styles.rowLabel}>Sign</span>
                <button type="button" aria-pressed={!type} className={`${styles.type} ${!type ? styles.typeOn : ''}`} onClick={() => setType('')}>Every sign</button>
                {presentTypes.map((t) => (
                    <button key={t} type="button" aria-pressed={type === t} className={`${styles.type} ${type === t ? styles.typeOn : ''}`} style={{ '--c': COLORS[t] }} onClick={() => setType(type === t ? '' : t)}>
                        <span className={styles.dot} aria-hidden="true" />{signals[t]}
                    </button>
                ))}
            </div>

            <div className={styles.listBar}>
                <p className={styles.count} aria-live="polite">
                    {shown.length} {shown.length === 1 ? 'company' : 'companies'}{mine ? ' assigned to you' : ''}{top10 ? ' in your top 10' : ''}
                    {top10 && <> · <button type="button" className={styles.linkBtn} onClick={() => setTop10(false)}>show all</button></>}
                    {hiddenQuiet > 0 && <> · <button type="button" className={styles.linkBtn} onClick={() => setShowQuiet(true)}>show {hiddenQuiet} quiet {hiddenQuiet === 1 ? 'lead' : 'leads'}</button></>}
                    {showQuiet && !q.trim() && <> · <button type="button" className={styles.linkBtn} onClick={() => setShowQuiet(false)}>hide quiet leads</button></>}
                </p>
                <div className={styles.listTools}>
                    {page.length > 0 && (
                        <button type="button" className={styles.linkBtn}
                            onClick={() => page.forEach((l) => openRow(l.key, !allOpen))}>
                            {allOpen ? 'Close all' : 'Open all'}
                        </button>
                    )}
                    <label className={styles.field}>
                        <span className="sr-only">Sort leads</span>
                        <select value={sort} onChange={(e) => setSort(e.target.value)}>
                            {SORTS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                        </select>
                    </label>
                </div>
            </div>

            {shown.length === 0 ? (
                <p className={styles.empty}>
                    {!leads.length ? 'No leads yet. They appear as the news comes in.'
                        : hiddenQuiet ? 'Only quiet leads match these filters.' : 'No leads match these filters.'}
                    {hiddenQuiet > 0 && <> <button type="button" className={styles.linkBtn} onClick={() => setShowQuiet(true)}>Show them</button></>}
                </p>
            ) : (
                <ol className={styles.leads} data-leads>
                    {page.map((l) => {
                        const opened = rows.has(l.key);
                        const [top, ...more] = l.signals;
                        const st = statusOf(l.key);
                        const s = states[l.key];
                        const due = s?.followUp && isOpen(st) ? dayStart(s.followUp) <= dayStart() : false;
                        const why = whyText(l, signals);
                        const deal = deals[l.key];
                        return (
                            <li key={l.key} className={`${styles.lead} ${styles[l.level]} ${opened ? styles.leadOpen : ''} ${st === 'nofit' ? styles.dim : ''} ${st === 'won' ? styles.wonLead : ''}`}>
                                <h2 className={styles.leadTitle}>
                                    <button type="button" className={styles.leadToggle} aria-expanded={opened} aria-controls={`lead-${l.key}`} onClick={() => openRow(l.key)}>
                                        <span className={styles.dealScore} data-band={dealBand(deal.score)} title={dealScoreText(deal)}>
                                            <b>{deal.score}</b><span className="sr-only"> deal score out of 100</span>
                                        </span>
                                        <span className="sr-only">{l.level === 'hot' ? 'Hot' : l.level === 'warm' ? 'Warm' : 'Watch'}, </span>
                                        <span className={styles.company}>{l.company}</span>
                                        {/* where, what happened and the region: one quiet line, so the BeeBird status stands out */}
                                        <span className={styles.leadMeta}>
                                            {[
                                                (l.cities?.length > 0 || l.states?.length > 0) && `${[...new Set([l.cities?.[0], l.states?.[0]].filter(Boolean))].join(', ')}${(l.cities?.length || 0) > 1 ? ` +${l.cities.length - 1}` : ''}`,
                                                l.types[0] && `${signals[l.types[0]]}${l.types.length > 1 ? ` +${l.types.length - 1}` : ''}`,
                                                l.south && 'South India',
                                            ].filter(Boolean).join(' · ')}
                                        </span>
                                        {st !== 'new' && <span className={styles.statusTag} data-status={st}>{statusLabel(st)}</span>}
                                        {s?.owner && <span className={styles.ownerTag}>{nameOf(s.owner)}</span>}
                                        {s?.value ? <span className={styles.valueTag}>{rupees(s.value, { short: true })}</span> : null}
                                        {beeChip(bee[l.key]) && <span className={styles.beeTag} data-stage={bee[l.key].reply ? `reply-${bee[l.key].reply.kind}` : bee[l.key].stage}>{beeChip(bee[l.key])}</span>}
                                        {s?.followUp && isOpen(st) && <span className={`${styles.due} ${due ? styles.dueNow : ''}`}>{followUpText(s.followUp)}</span>}
                                        <span className={styles.when}>{l.quiet ? `no news lately · ${ago(l.latest)}` : ago(l.latest)}</span>
                                        <span className={styles.chev} aria-hidden="true" />
                                    </button>
                                </h2>
                                {seen.has(l.key) && (
                                    <div id={`lead-${l.key}`} className={`${styles.leadBody} ${styles.leadGrid}`} hidden={!opened}>
                                        <aside className={styles.leadWhy} aria-label={`Why ${l.company}`}>
                                        <h3 className={styles.whyHead}>Why this lead <span>Deal score {deal.score}/100</span></h3>
                                        <ul className={styles.dealBars}>
                                            {deal.parts.map((p) => (
                                                <li key={p.label}>
                                                    <span className={styles.dealBarLabel}>{p.label}</span>
                                                    <span className={styles.dealBar} aria-hidden="true"><i style={{ '--w': p.max ? p.pts / p.max : 0 }} /></span>
                                                    <span className={styles.dealBarPts}>{p.pts}/{p.max}</span>
                                                    {p.text && <small>{p.text}</small>}
                                                </li>
                                            ))}
                                        </ul>
                                        <ul className={styles.signs}>
                                            {l.types.map((t) => (
                                                <li key={t} className={styles.sign} style={{ '--c': COLORS[t] }}><span className={styles.dot} aria-hidden="true" />{signals[t]}</li>
                                            ))}
                                        </ul>
                                        {why && <p className={styles.why}>{why}</p>}
                                        {top && (
                                            <a className={styles.story} href={top.link} target="_blank" rel="noopener noreferrer" data-transition="manual">
                                                <span>{top.title}</span>
                                                <small>{top.source} · {fmt(top.date)}</small>
                                                <span className="sr-only"> (opens in a new tab)</span>
                                            </a>
                                        )}
                                        {more.length > 0 && (
                                            <>
                                                <button type="button" className={styles.more} aria-expanded={stories.has(l.key)} onClick={() => toggleStories(l.key)}>
                                                    {stories.has(l.key) ? 'Hide' : `${more.length} more ${more.length === 1 ? 'story' : 'stories'}`}
                                                </button>
                                                {stories.has(l.key) && (
                                                    <ul className={styles.moreList}>
                                                        {more.map((x) => (
                                                            <li key={x.link}>
                                                                <a href={x.link} target="_blank" rel="noopener noreferrer" data-transition="manual">{x.title}</a>
                                                                <small> · {x.source} · {fmt(x.date)}</small>
                                                            </li>
                                                        ))}
                                                    </ul>
                                                )}
                                            </>
                                        )}
                                        </aside>
                                        <div className={styles.leadWork}>
                                            <BeeBirdPanel lead={l} summary={bee[l.key]} me={me} onSummary={onBee} />
                                            <Work lead={l} state={s} notes={notes[l.key] || []} staff={pipeline.staff} me={me} onState={onState} onNote={onNote} />
                                            <Contacts lead={l} record={contacts[l.key]} providers={providers} onRecord={onRecord} lookup={lookup} />
                                        </div>
                                    </div>
                                )}
                            </li>
                        );
                    })}
                </ol>
            )}

            {shown.length > limit && (
                <button type="button" className={styles.showMore} onClick={() => setLimit((n) => n + PAGE)}>
                    Show {Math.min(PAGE, shown.length - limit)} more <small>({shown.length - limit} left)</small>
                </button>
            )}

            <p className={styles.note}>
                Leads are read automatically from public news headlines, so check the story before reaching out. Contacts come from
                Apollo, Hunter and the companies’ own websites; please use work contacts only, and respect anyone who asks not to be contacted.
                Status, owners and notes are shared with all staff{storage?.kind ? ` and saved in the ${storage.kind}` : ''}.
                {storage?.note ? ` (${storage.note})` : ''}
            </p>
        </div>
    );
}
