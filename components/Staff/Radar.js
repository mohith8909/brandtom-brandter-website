'use client';
import { useEffect, useMemo, useState } from 'react';
import { STATUSES, statusLabel, isOpen, NOTE_MAX } from '@/lib/staff/statuses';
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

function Contacts({ lead, record, providers, onRecord }) {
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
        return (
            <div className={styles.contactsBox}>
                <span className={styles.contactsLabel}>Contacts</span>
                <p className={styles.contactsWait}>
                    {lead.level !== 'watch' && !lead.quiet ? 'Being looked up in the background… ' : 'Not looked up yet. '}
                    <button type="button" className={styles.linkBtn} onClick={fetchNow} disabled={busy === 'fetch'}
                        title={paid.length ? `Also uses ${paid.join(' and ')} (1 credit each). Saved for everyone.` : undefined}>
                        {busy === 'fetch' ? 'Looking up…' : 'Get contacts now'}
                    </button>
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

function Work({ lead, state, notes, staff, me, onState, onNote }) {
    const [open, setOpen] = useState(false);
    const [draft, setDraft] = useState('');
    const [err, setErr] = useState('');
    const [saving, setSaving] = useState(false);
    const status = state?.status || 'new';
    const owner = state?.owner || '';
    const followUp = state?.followUp || null;
    const people = useMemo(() => {
        const list = staff.filter((p) => p.email !== me.email);
        if (owner && owner !== me.email && !list.some((p) => p.email === owner)) list.push({ email: owner, name: nameFromEmail(owner) });
        return list;
    }, [staff, me.email, owner]);

    const change = async (patch) => {
        const before = state;
        setErr('');
        onState(lead.key, { ...(state || {}), status, owner: owner || null, followUp, ...patch, updatedBy: me.name, updatedAt: Date.now() });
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

export default function Radar({ leads, signals, pipeline, contacts: savedContacts, providers, me, storage }) {
    const [level, setLevel] = useState('all');
    const [type, setType] = useState('');
    const [south, setSouth] = useState(false);
    const [pipe, setPipe] = useState('open');
    const [mine, setMine] = useState(false);
    const [q, setQ] = useState('');
    const [open, setOpen] = useState(() => new Set());
    const [states, setStates] = useState(pipeline.states);
    const [notes, setNotes] = useState(pipeline.notes);
    const [contacts, setContacts] = useState(savedContacts || {});
    const [region, setRegion] = useState('');
    const [city, setCity] = useState('');

    // links from the morning email open the radar on one company
    useEffect(() => {
        const fromUrl = new URLSearchParams(window.location.search).get('q');
        if (fromUrl) { setQ(fromUrl); setPipe('any'); }
        // a lead mentioned in the team chat
        const onFind = (e) => {
            const company = e.detail?.company;
            if (!company) return;
            setQ(company); setPipe('any'); setLevel('all'); setType(''); setSouth(false); setMine(false); setRegion(''); setCity('');
            setTimeout(() => document.querySelector('ol[data-leads] > li')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
        };
        window.addEventListener('bb-radar-find', onFind);
        return () => window.removeEventListener('bb-radar-find', onFind);
    }, []);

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

    const counts = useMemo(() => ({
        hot: leads.filter((l) => l.level === 'hot').length,
        warm: leads.filter((l) => l.level === 'warm').length,
        mine: leads.filter((l) => states[l.key]?.owner === me.email && isOpen(states[l.key]?.status || 'new')).length,
        talks: leads.filter((l) => states[l.key]?.status === 'talks').length,
        due: leads.filter((l) => { const s = states[l.key]; return s?.owner === me.email && s.followUp && isOpen(s.status) && dayStart(s.followUp) <= dayStart(); }).length,
    }), [leads, states, me.email]);

    const shown = useMemo(() => {
        const needle = q.trim().toLowerCase();
        return leads.filter((l) => {
            const st = states[l.key]?.status || 'new';
            return (level === 'all' || l.level === level)
                && (!type || l.types.includes(type))
                && (!south || l.south)
                && (!region || l.states?.includes(region))
                && (!city || l.cities?.includes(city))
                && (pipe === 'any' || (pipe === 'open' ? isOpen(st) : st === pipe))
                && (!mine || states[l.key]?.owner === me.email)
                && (!needle || l.company.toLowerCase().includes(needle) || l.signals.some((s) => s.title.toLowerCase().includes(needle)));
        });
    }, [leads, level, type, south, region, city, pipe, mine, q, states, me.email]);

    // which kinds of sign actually appear, for the filter chips
    const presentTypes = useMemo(() => Object.keys(signals).filter((t) => leads.some((l) => l.types.includes(t))), [leads, signals]);

    const toggle = (key) => setOpen((s) => { const n = new Set(s); if (n.has(key)) n.delete(key); else n.add(key); return n; });
    const onState = (key, st) => setStates((s) => { const n = { ...s }; if (st) n[key] = st; else delete n[key]; return n; });
    const onRecord = (key, rec) => setContacts((c) => ({ ...c, [key]: rec }));
    const onNote = (key, note) => setNotes((s) => ({ ...s, [key]: [note, ...(s[key] || [])] }));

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
            </div>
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

            <p className={styles.count} aria-live="polite">{shown.length} {shown.length === 1 ? 'company' : 'companies'}{mine ? ' assigned to you' : ''}</p>

            {shown.length === 0 ? (
                <p className={styles.empty}>{leads.length ? 'No leads match these filters.' : 'No leads yet. They appear as the news comes in.'}</p>
            ) : (
                <ol className={styles.leads} data-leads>
                    {shown.map((l) => {
                        const isOpenList = open.has(l.key);
                        const [top, ...more] = l.signals;
                        const st = statusOf(l.key);
                        return (
                            <li key={l.key} className={`${styles.lead} ${styles[l.level]} ${st === 'nofit' ? styles.dim : ''} ${st === 'won' ? styles.wonLead : ''}`}>
                                <div className={styles.leadHead}>
                                    <span className={styles.level}>{l.level === 'hot' ? 'Hot' : l.level === 'warm' ? 'Warm' : 'Watch'}</span>
                                    <h2 className={styles.company}>{l.company}</h2>
                                    {l.south && <span className={styles.south}>South India</span>}
                                    {(l.cities?.length > 0 || l.states?.length > 0) && (
                                        <span className={styles.place}>{[...new Set([l.cities?.[0], l.states?.[0]].filter(Boolean))].join(', ')}{(l.cities?.length || 0) > 1 ? ` +${l.cities.length - 1}` : ''}</span>
                                    )}
                                    {st !== 'new' && <span className={styles.statusTag} data-status={st}>{statusLabel(st)}</span>}
                                    <span className={styles.when}>{l.quiet ? `no news lately · updated ${ago(l.latest)}` : ago(l.latest)}</span>
                                </div>
                                {l.types.length > 0 && (
                                    <ul className={styles.signs}>
                                        {l.types.map((t) => (
                                            <li key={t} className={styles.sign} style={{ '--c': COLORS[t] }}><span className={styles.dot} aria-hidden="true" />{signals[t]}</li>
                                        ))}
                                    </ul>
                                )}
                                {top && (
                                    <a className={styles.story} href={top.link} target="_blank" rel="noopener noreferrer" data-transition="manual">
                                        <span>{top.title}</span>
                                        <small>{top.source} · {fmt(top.date)}</small>
                                        <span className="sr-only"> (opens in a new tab)</span>
                                    </a>
                                )}
                                {more.length > 0 && (
                                    <>
                                        <button type="button" className={styles.more} aria-expanded={isOpenList} onClick={() => toggle(l.key)}>
                                            {isOpenList ? 'Hide' : `${more.length} more ${more.length === 1 ? 'story' : 'stories'}`}
                                        </button>
                                        {isOpenList && (
                                            <ul className={styles.moreList}>
                                                {more.map((s) => (
                                                    <li key={s.link}>
                                                        <a href={s.link} target="_blank" rel="noopener noreferrer" data-transition="manual">{s.title}</a>
                                                        <small> · {s.source} · {fmt(s.date)}</small>
                                                    </li>
                                                ))}
                                            </ul>
                                        )}
                                    </>
                                )}
                                <Work lead={l} state={states[l.key]} notes={notes[l.key] || []} staff={pipeline.staff} me={me} onState={onState} onNote={onNote} />
                                <Contacts lead={l} record={contacts[l.key]} providers={providers} onRecord={onRecord} />
                            </li>
                        );
                    })}
                </ol>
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
