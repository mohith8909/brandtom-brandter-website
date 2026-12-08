'use client';
import { useEffect, useMemo, useState } from 'react';
import { STATUSES, statusLabel, isOpen } from '@/lib/staff/statuses';
import { Work } from './Radar';
import styles from './Staff.module.css';

/*
 * The Opportunities list: open briefs, event sponsors, events coming up and openings.
 * Each shows when it happens, what to pitch, the stories behind it, a first email to
 * edit and send yourself, and the same status / owner / follow-up / notes as a lead.
 * Staff can add links the news doesn't carry (tender portals, event pages).
 */

const KIND_ORDER = ['brief', 'sponsor', 'event', 'opening'];
const COLORS = { brief: 'var(--c-coral)', sponsor: 'var(--c-magenta)', event: 'var(--c-blue)', opening: 'var(--c-lime)' };
const PIPES = [{ id: 'open', label: 'Open' }, ...STATUSES, { id: 'any', label: 'Everything' }];
const SORTS = [
    { id: 'score', label: 'Best first' },
    { id: 'date', label: 'Soonest date' },
    { id: 'newest', label: 'Newest news' },
];
const ERRORS = {
    bad_url: 'That link doesn’t look right. Paste the full address, starting with https://',
    bad_title: 'Give it a short title (what it is and who it’s for).',
    bad_kind: 'Pick what kind of opportunity it is.',
    bad_date: 'Check the dates: the end can’t be before the start.',
    exists: 'That link is already on the list.',
};
const PAGE = 30;
const DAY = 86400000;

const fmt = (ms) => new Date(ms).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });
const ago = (ms) => {
    const d = Math.floor((Date.now() - ms) / DAY);
    return d <= 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`;
};
const first = (name) => String(name || '').split(' ')[0];
const nameFromEmail = (email) => String(email || '').split('@')[0].replace(/[._-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
const dayStart = (ms = Date.now()) => { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); };
const fromInput = (v) => { if (!v) return null; const [y, m, d] = v.split('-').map(Number); return Date.UTC(y, m - 1, d, 6, 30); };

/** "18–20 Dec · in 10 days", "10 Dec · tomorrow", "Happened 3 Dec" */
function dateText(date) {
    if (!date) return null;
    const same = date.end === date.start;
    const s = new Date(date.start), e = new Date(date.end);
    const range = same ? fmt(date.start)
        : s.getUTCMonth() === e.getUTCMonth() ? `${s.getUTCDate()}–${fmt(date.end)}` : `${fmt(date.start)} – ${fmt(date.end)}`;
    const days = Math.round((dayStart(date.start) - dayStart()) / DAY);
    const endDays = Math.round((dayStart(date.end) - dayStart()) / DAY);
    if (endDays < 0) return { text: `${range} · over`, past: true };
    if (days <= 0) return { text: `${range} · on now`, soon: true };
    return { text: `${range} · ${days === 1 ? 'tomorrow' : `in ${days} days`}`, soon: days <= 14 };
}

async function post(url, body) {
    const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) throw new Error('Your sign-in has expired. Refresh the page to sign in again.');
    if (!res.ok || !data.ok) throw new Error(ERRORS[data.error] || 'Couldn’t save that. Please try again.');
    return data;
}

/* ---------- the first email, for staff to edit and send themselves ---------- */

function draftFor(o, me, phone) {
    const when = o.date ? ` on ${fmt(o.date.start)}` : '';
    const sign = `\n\nBest regards,\n${me.name}\nBrandtom & Brandter\n${phone}`;
    const who = o.org || '';
    if (o.kind === 'brief') {
        return {
            subject: `${who ? `${who}: ` : ''}agency brief`,
            body: `Hello,\n\nWe read that ${who || 'you'} ${who ? 'is' : 'are'} looking for an agency: “${o.name}”.\n\nWe’re Brandtom & Brandter, a marketing and branding agency with offices in Chennai and Kochi. We’d like to respond. Could you share the brief, the format you’d like and the deadline for responses?${sign}`,
        };
    }
    if (o.kind === 'sponsor') {
        return {
            subject: `Making the most of ${o.name}`,
            body: `Hello,\n\nCongratulations on ${who ? `${who}’s` : 'your'} sponsorship of ${o.name}.\n\nA sponsorship pays off when people remember the brand afterwards. We’re Brandtom & Brandter, a marketing and branding agency in Chennai and Kochi, and we can help with on-ground branding, the event film and social coverage, and creator posts around the day.\n\nWould you have 20 minutes this week to talk about your plans?${sign}`,
        };
    }
    if (o.kind === 'event') {
        return {
            subject: `${o.name}${when}`,
            body: `Hello,\n\nWe saw that ${o.name} is coming up${when}.\n\nWe’re Brandtom & Brandter, a marketing and branding agency in Chennai and Kochi. Whether you’re running it or exhibiting, we can help with stall and event branding, promotion before the day, and films and social content from it.\n\nWould a short call this week be useful?${sign}`,
        };
    }
    return {
        subject: `Your new ${o.cities?.[0] ? `${o.cities[0]} ` : ''}opening`,
        body: `Hello,\n\nCongratulations on the new opening${o.cities?.[0] ? ` in ${o.cities[0]}` : ''}${when}.\n\nWe’re Brandtom & Brandter, a marketing and branding agency in Chennai and Kochi. We can help make the launch count locally: an opening campaign, targeted ads and social media in the area, and a launch-day shoot.\n\nCould we set up a quick call?${sign}`,
    };
}

function Draft({ o, me, phone }) {
    const start = useMemo(() => draftFor(o, me, phone), [o, me, phone]);
    const [subject, setSubject] = useState(start.subject);
    const [body, setBody] = useState(start.body);
    const [copied, setCopied] = useState('');
    const copy = async () => {
        try { await navigator.clipboard.writeText(`Subject: ${subject}\n\n${body}`); setCopied('Copied.'); } catch { setCopied('Couldn’t copy: select the text and copy it.'); }
        setTimeout(() => setCopied(''), 2500);
    };
    return (
        <div className={styles.draft}>
            <label className={styles.draftField}>
                <span>Subject</span>
                <input value={subject} onChange={(e) => setSubject(e.target.value)} />
            </label>
            <label className={styles.draftField}>
                <span>Email</span>
                <textarea value={body} rows={9} onChange={(e) => setBody(e.target.value)} />
            </label>
            <div className={styles.draftTools}>
                <a className={styles.draftBtn} href={`mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`} data-transition="manual">Open in my email</a>
                <button type="button" className={styles.linkBtn} onClick={copy}>Copy</button>
                {copied && <span className={styles.dailyMsg} role="status">{copied}</span>}
            </div>
            <p className={styles.muted}>A starting point: check the story, add the person’s name and anything specific before you send it.</p>
        </div>
    );
}

/* ---------- adding a link ---------- */

function AddForm({ kinds, onAdded }) {
    const [open, setOpen] = useState(false);
    const [f, setF] = useState({ url: '', title: '', kind: 'brief', org: '', place: '', date: '', dateEnd: '' });
    const [err, setErr] = useState('');
    const [busy, setBusy] = useState(false);
    const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
    const submit = async (e) => {
        e.preventDefault();
        setBusy(true); setErr('');
        try {
            const { opportunity } = await post('/api/staff/opportunities', { add: { ...f, date: fromInput(f.date), dateEnd: fromInput(f.dateEnd) } });
            onAdded(opportunity);
            setF({ url: '', title: '', kind: f.kind, org: '', place: '', date: '', dateEnd: '' });
            setOpen(false);
        } catch (e2) { setErr(e2.message); }
        setBusy(false);
    };
    if (!open) {
        return <button type="button" className={styles.addOpp} onClick={() => setOpen(true)}>+ Add an opportunity</button>;
    }
    return (
        <form className={styles.addForm} onSubmit={submit}>
            <p className={styles.addTitle}>Add an opportunity</p>
            <div className={styles.addGrid}>
                <label className={`${styles.draftField} ${styles.addWide}`}>
                    <span>Link</span>
                    <input type="url" required value={f.url} onChange={set('url')} placeholder="https://… (tender notice, event page, news story)" />
                </label>
                <label className={`${styles.draftField} ${styles.addWide}`}>
                    <span>Title</span>
                    <input required maxLength={160} value={f.title} onChange={set('title')} placeholder="e.g. Kerala Tourism: event management agency for Nishagandhi festival" />
                </label>
                <label className={styles.draftField}>
                    <span>Kind</span>
                    <select value={f.kind} onChange={set('kind')}>
                        {KIND_ORDER.map((k) => <option key={k} value={k}>{kinds[k]}</option>)}
                    </select>
                </label>
                <label className={styles.draftField}>
                    <span>Organisation <small>(optional)</small></span>
                    <input maxLength={100} value={f.org} onChange={set('org')} placeholder="Who to talk to" />
                </label>
                <label className={styles.draftField}>
                    <span>City <small>(optional)</small></span>
                    <input maxLength={60} value={f.place} onChange={set('place')} placeholder="Chennai" />
                </label>
                <label className={styles.draftField}>
                    <span>{f.kind === 'brief' ? 'Deadline' : 'Date'} <small>(optional)</small></span>
                    <input type="date" value={f.date} onChange={set('date')} />
                </label>
                {f.kind !== 'brief' && (
                    <label className={styles.draftField}>
                        <span>Ends <small>(optional)</small></span>
                        <input type="date" value={f.dateEnd} min={f.date || undefined} onChange={set('dateEnd')} />
                    </label>
                )}
            </div>
            {err && <p className={styles.workErr} role="alert">{err}</p>}
            <div className={styles.draftTools}>
                <button type="submit" className={styles.draftBtn} disabled={busy}>{busy ? 'Adding…' : 'Add to the list'}</button>
                <button type="button" className={styles.linkBtn} onClick={() => { setOpen(false); setErr(''); }}>Cancel</button>
            </div>
        </form>
    );
}

/* ---------- the list ---------- */

export default function Opportunities({ items: initial, kinds, pitch, pipeline, me, storage, phone }) {
    const [items, setItems] = useState(initial);
    const [kind, setKind] = useState('');
    const [south, setSouth] = useState(false);
    const [pipe, setPipe] = useState('open');
    const [mine, setMine] = useState(false);
    const [showPast, setShowPast] = useState(false);
    const [q, setQ] = useState('');
    const [sort, setSort] = useState('score');
    const [limit, setLimit] = useState(PAGE);
    const [rows, setRows] = useState(() => new Set());
    const [seen, setSeen] = useState(() => new Set());
    const [drafts, setDrafts] = useState(() => new Set());
    const [states, setStates] = useState(pipeline.states);
    const [notes, setNotes] = useState(pipeline.notes);
    const [err, setErr] = useState('');

    const openRow = (key, on) => {
        setRows((s) => { const n = new Set(s); if (on ?? !n.has(key)) n.add(key); else n.delete(key); return n; });
        setSeen((s) => (s.has(key) ? s : new Set(s).add(key)));
    };

    // an opportunity mentioned in the team chat, or linked from the morning email (?q=)
    useEffect(() => {
        const fromUrl = new URLSearchParams(window.location.search).get('q');
        if (fromUrl) {
            setQ(fromUrl); setPipe('any'); setShowPast(true);
            const c = fromUrl.toLowerCase();
            items.filter((o) => (o.org && o.kind !== 'event' ? `${o.org}: ${o.name}` : o.name).toLowerCase() === c).forEach((o) => openRow(o.key, true));
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    useEffect(() => {
        const onFind = (e) => {
            const name = String(e.detail?.company || '').toLowerCase();
            if (!name) return;
            setQ(e.detail.company); setKind(''); setPipe('any'); setMine(false); setSouth(false); setShowPast(true);
            items.filter((o) => (o.org || o.name).toLowerCase() === name).forEach((o) => openRow(o.key, true));
        };
        window.addEventListener('bb-radar-find', onFind);
        return () => window.removeEventListener('bb-radar-find', onFind);
    }, [items]);

    const isPast = (o) => (o.date ? o.date.end < dayStart() : !o.upcoming);
    const nameOf = (email) => (email === me.email ? 'You' : first(pipeline.staff.find((p) => p.email === email)?.name || nameFromEmail(email)));

    const counts = useMemo(() => {
        const live = items.filter((o) => !o.quiet && !isPast(o));
        const c = Object.fromEntries(KIND_ORDER.map((k) => [k, live.filter((o) => o.kind === k).length]));
        c.soon = live.filter((o) => o.date && o.date.start - Date.now() < 14 * DAY).length;
        c.mine = items.filter((o) => states[o.key]?.owner === me.email && isOpen(states[o.key]?.status || 'new')).length;
        return c;
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [items, states, me.email]);

    const shown = useMemo(() => {
        const needle = q.trim().toLowerCase();
        const list = items.filter((o) => {
            const st = states[o.key]?.status || 'new';
            const worked = states[o.key] && (st !== 'new' || states[o.key].owner);
            return (!kind || o.kind === kind)
                && (!south || o.south)
                && (pipe === 'any' || (pipe === 'open' ? isOpen(st) : st === pipe))
                && (!mine || states[o.key]?.owner === me.email)
                && (showPast || needle || worked || !isPast(o))
                && (!needle || `${o.org && o.kind !== 'event' ? `${o.org}: ` : ''}${o.name}`.toLowerCase().includes(needle) || o.name.toLowerCase().includes(needle) || (o.org || '').toLowerCase().includes(needle) || o.sources.some((s) => s.title.toLowerCase().includes(needle)));
        });
        if (sort === 'date') list.sort((a, b) => (a.date?.start ?? Infinity) - (b.date?.start ?? Infinity) || b.score - a.score);
        else if (sort === 'newest') list.sort((a, b) => b.latest - a.latest);
        else list.sort((a, b) => b.score - a.score || b.latest - a.latest);
        return list;
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [items, kind, south, pipe, mine, showPast, q, sort, states, me.email]);
    const pastHidden = useMemo(() => (showPast ? 0 : items.filter((o) => isPast(o) && !(states[o.key]?.owner || (states[o.key]?.status && states[o.key].status !== 'new'))).length),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [items, showPast, states]);

    useEffect(() => { setLimit(PAGE); }, [kind, south, pipe, mine, showPast, q, sort]);

    const onState = (key, st) => setStates((s) => { const n = { ...s }; if (st) n[key] = st; else delete n[key]; return n; });
    const onNote = (key, note) => setNotes((s) => ({ ...s, [key]: [note, ...(s[key] || [])] }));
    const onAdded = (o) => { setItems((list) => [o, ...list]); setKind(''); setPipe('open'); setQ(''); openRow(o.key, true); };
    const remove = async (o) => {
        if (!window.confirm(`Take “${o.name}” off the list? Its notes and status are kept.`)) return;
        setErr('');
        try { await post('/api/staff/opportunities', { remove: o.key }); setItems((list) => list.filter((x) => x.key !== o.key)); } catch (e) { setErr(e.message); }
    };
    const toggleDraft = (key) => setDrafts((s) => { const n = new Set(s); if (n.has(key)) n.delete(key); else n.add(key); return n; });

    const page = shown.slice(0, limit);

    return (
        <div className={styles.radar}>
            <div className={styles.stats}>
                <div className={`${styles.stat} ${styles.statHot}`}><b>{counts.brief}</b><span>open briefs</span></div>
                <div className={styles.stat}><b>{counts.sponsor}</b><span>sponsors</span></div>
                <div className={styles.stat}><b>{counts.event}</b><span>events</span></div>
                <div className={styles.stat}><b>{counts.opening}</b><span>openings</span></div>
                <div className={`${styles.stat} ${counts.soon ? styles.statDue : ''}`}><b>{counts.soon}</b><span>in the next 2 weeks</span></div>
                <button type="button" className={`${styles.stat} ${styles.statBtn} ${mine ? styles.statOn : ''}`} aria-pressed={mine} onClick={() => setMine((m) => !m)}>
                    <b>{counts.mine}</b><span>assigned to you</span>
                </button>
            </div>

            <AddForm kinds={kinds} onAdded={onAdded} />

            <div className={styles.filters}>
                <div className={styles.levels} role="group" aria-label="Kind of opportunity">
                    <button type="button" aria-pressed={!kind} className={`${styles.chip} ${!kind ? styles.chipOn : ''}`} onClick={() => setKind('')}>All</button>
                    {KIND_ORDER.map((k) => (
                        <button key={k} type="button" aria-pressed={kind === k} className={`${styles.chip} ${kind === k ? styles.chipOn : ''}`} onClick={() => setKind(kind === k ? '' : k)}>
                            {kinds[k]}
                        </button>
                    ))}
                    <button type="button" aria-pressed={south} className={`${styles.chip} ${south ? styles.chipOn : ''}`} onClick={() => setSouth((s) => !s)}>South India only</button>
                </div>
                <label className={styles.search}>
                    <span className="sr-only">Search opportunities</span>
                    <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search an event or company…" />
                </label>
            </div>
            <div className={styles.types} role="group" aria-label="Where we are with it">
                <span className={styles.rowLabel}>Our progress</span>
                {PIPES.map((p) => (
                    <button key={p.id} type="button" aria-pressed={pipe === p.id} className={`${styles.type} ${pipe === p.id ? styles.typeOn : ''}`} onClick={() => setPipe(p.id)}>{p.label}</button>
                ))}
            </div>

            <div className={styles.listBar}>
                <p className={styles.count} aria-live="polite">
                    {shown.length} {shown.length === 1 ? 'opportunity' : 'opportunities'}{mine ? ' assigned to you' : ''}
                    {pastHidden > 0 && <> · <button type="button" className={styles.linkBtn} onClick={() => setShowPast(true)}>show {pastHidden} that {pastHidden === 1 ? 'has' : 'have'} passed</button></>}
                    {showPast && !q.trim() && <> · <button type="button" className={styles.linkBtn} onClick={() => setShowPast(false)}>hide past ones</button></>}
                </p>
                <div className={styles.listTools}>
                    <label className={styles.field}>
                        <span className="sr-only">Sort</span>
                        <select value={sort} onChange={(e) => setSort(e.target.value)}>
                            {SORTS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                        </select>
                    </label>
                </div>
            </div>
            {err && <p className={styles.workErr} role="alert">{err}</p>}

            {shown.length === 0 ? (
                <p className={styles.empty}>
                    {!items.length ? 'Nothing yet. Opportunities appear as the news comes in (it is checked every 30 minutes), or add one yourself.'
                        : kind === 'brief' ? 'No open briefs right now. They are rarely in the news, so add any you find on tender portals or hear about.'
                            : 'Nothing matches these filters.'}
                </p>
            ) : (
                <ol className={styles.leads} data-leads>
                    {page.map((o) => {
                        const opened = rows.has(o.key);
                        const st = states[o.key]?.status || 'new';
                        const s = states[o.key];
                        const d = dateText(o.date);
                        const place = [...new Set([o.cities?.[0], o.states?.[0]].filter(Boolean))].join(', ');
                        const lead = { key: o.key, company: (o.org && o.kind !== 'event' ? `${o.org}: ` : '') + o.name };
                        return (
                            <li key={o.key} className={`${styles.lead} ${o.kind === 'brief' ? styles.hot : ''} ${opened ? styles.leadOpen : ''} ${st === 'nofit' ? styles.dim : ''} ${st === 'won' ? styles.wonLead : ''}`} style={{ borderLeftColor: COLORS[o.kind] }}>
                                <h2 className={styles.leadTitle}>
                                    <button type="button" className={styles.leadToggle} aria-expanded={opened} aria-controls={`opp-${o.key}`} onClick={() => openRow(o.key)}>
                                        <span className={styles.topSign} style={{ '--c': COLORS[o.kind] }}><span className={styles.dot} aria-hidden="true" />{kinds[o.kind]}</span>
                                        <span className={`${styles.company} ${styles.oppName}`}>{o.kind === 'opening' || o.kind === 'brief' ? (o.org || o.name) : o.name}</span>
                                        {o.kind === 'sponsor' && o.org && <span className={styles.oppOrg}>sponsor: {o.org}</span>}
                                        {o.kind === 'sponsor' && o.seeking && <span className={styles.oppOrg}>looking for sponsors</span>}
                                        {o.kind === 'event' && o.org && <span className={styles.oppOrg}>by {o.org}</span>}
                                        {d && <span className={`${styles.oppDate} ${d.soon ? styles.oppSoon : ''} ${d.past ? styles.oppPast : ''}`}>{d.text}</span>}
                                        {o.kind === 'opening' && !d && <span className={styles.oppDate}>{o.upcoming ? 'Opening soon' : 'Just opened'}</span>}
                                        {place && <span className={styles.place}>{place}</span>}
                                        {o.added && <span className={styles.ownerTag}>added by {nameOf(o.added.by)}</span>}
                                        {st !== 'new' && <span className={styles.statusTag} data-status={st}>{statusLabel(st)}</span>}
                                        {s?.owner && <span className={styles.ownerTag}>{nameOf(s.owner)}</span>}
                                        <span className={styles.when}>{o.quiet ? 'no news lately' : ago(o.latest)}</span>
                                        <span className={styles.chev} aria-hidden="true" />
                                    </button>
                                </h2>
                                {seen.has(o.key) && (
                                    <div id={`opp-${o.key}`} className={styles.leadBody} hidden={!opened}>
                                        {(o.kind === 'opening' || o.kind === 'brief') && o.org && <p className={styles.oppHeadline}>{o.name}</p>}
                                        {pitch[o.kind] && !o.quiet && <p className={styles.oppPitch}><b>What to pitch:</b> {pitch[o.kind]}</p>}
                                        {o.sources.length > 0 && (
                                            <ul className={styles.oppSources}>
                                                {o.sources.map((x) => (
                                                    <li key={x.link}>
                                                        <a className={styles.story} href={x.link} target="_blank" rel="noopener noreferrer" data-transition="manual">
                                                            <span>{x.title}</span>
                                                            <small>{x.source} · {fmt(x.date)}</small>
                                                            <span className="sr-only"> (opens in a new tab)</span>
                                                        </a>
                                                    </li>
                                                ))}
                                            </ul>
                                        )}
                                        {!o.quiet && (
                                            <button type="button" className={styles.more} aria-expanded={drafts.has(o.key)} onClick={() => toggleDraft(o.key)}>
                                                {drafts.has(o.key) ? 'Hide the email' : 'Draft a first email'}
                                            </button>
                                        )}
                                        {drafts.has(o.key) && <Draft o={o} me={me} phone={phone} />}
                                        <Work lead={lead} state={s} notes={notes[o.key] || []} staff={pipeline.staff} me={me} onState={onState} onNote={onNote} />
                                        {o.added && (
                                            <button type="button" className={styles.linkBtn} onClick={() => remove(o)}>Take off the list</button>
                                        )}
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
                Read automatically from public news headlines, so check the story and the dates before reaching out. Open briefs and tenders
                are rarely in the news: tender portals block automatic reading, so add any you find there with “Add an opportunity”.
                Status, owners and notes are shared with all staff{storage?.kind ? ` and saved in the ${storage.kind}` : ''}.
            </p>
        </div>
    );
}
