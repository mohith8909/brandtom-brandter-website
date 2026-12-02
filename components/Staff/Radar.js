'use client';
import { useMemo, useState } from 'react';
import styles from './Staff.module.css';

/*
 * The Lead Radar list: filter by heat, kind of sign, South India and name; each lead
 * shows its signs, the stories behind them, and one-click ways to find the company's
 * contacts (searches only: nothing is scraped).
 */

const LEVELS = [
    { id: 'all', label: 'All leads' },
    { id: 'hot', label: 'Hot' },
    { id: 'warm', label: 'Warm' },
];
const COLORS = {
    pitch: 'var(--c-coral)', 'cmo-new': 'var(--c-magenta)', 'cmo-exit': 'var(--c-plum)', funding: 'var(--c-lime)',
    rebrand: 'var(--c-blue)', entry: 'var(--c-royal)', stores: '#e08a1e', ipo: '#5b616d', launch: 'var(--c-lime)',
};

const fmt = (ms) => new Date(ms).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });
const ago = (ms) => {
    const d = Math.floor((Date.now() - ms) / 86400000);
    return d <= 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`;
};

// Searches that help find the right person and contact details
function contactLinks(company) {
    const q = encodeURIComponent(company);
    return [
        { label: 'Website', href: `https://www.google.com/search?q=${encodeURIComponent(`"${company}" official website`)}` },
        { label: 'LinkedIn page', href: `https://www.linkedin.com/search/results/companies/?keywords=${q}` },
        { label: 'Marketing people', href: `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(`${company} marketing`)}` },
        { label: 'Contact page', href: `https://www.google.com/search?q=${encodeURIComponent(`"${company}" contact us email`)}` },
        { label: 'Company record', href: `https://www.google.com/search?q=${encodeURIComponent(`"${company}" CIN registered office`)}` },
    ];
}

export default function Radar({ leads, signals }) {
    const [level, setLevel] = useState('all');
    const [type, setType] = useState('');
    const [south, setSouth] = useState(false);
    const [q, setQ] = useState('');
    const [open, setOpen] = useState(() => new Set());

    const counts = useMemo(() => ({
        hot: leads.filter((l) => l.level === 'hot').length,
        warm: leads.filter((l) => l.level === 'warm').length,
        south: leads.filter((l) => l.south).length,
    }), [leads]);

    const shown = useMemo(() => {
        const needle = q.trim().toLowerCase();
        return leads.filter((l) => (level === 'all' || l.level === level)
            && (!type || l.types.includes(type))
            && (!south || l.south)
            && (!needle || l.company.toLowerCase().includes(needle) || l.signals.some((s) => s.title.toLowerCase().includes(needle))));
    }, [leads, level, type, south, q]);

    // which kinds of sign actually appear, for the filter chips
    const presentTypes = useMemo(() => Object.keys(signals).filter((t) => leads.some((l) => l.types.includes(t))), [leads, signals]);

    const toggle = (key) => setOpen((s) => { const n = new Set(s); if (n.has(key)) n.delete(key); else n.add(key); return n; });

    return (
        <div className={styles.radar}>
            <div className={styles.stats}>
                <div className={`${styles.stat} ${styles.statHot}`}><b>{counts.hot}</b><span>hot leads</span></div>
                <div className={styles.stat}><b>{counts.warm}</b><span>warm leads</span></div>
                <div className={styles.stat}><b>{counts.south}</b><span>in South India</span></div>
                <div className={styles.stat}><b>{leads.length}</b><span>companies watched</span></div>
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
                <label className={styles.search}>
                    <span className="sr-only">Search companies</span>
                    <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a company…" />
                </label>
            </div>
            <div className={styles.types} role="group" aria-label="Kind of sign">
                <button type="button" aria-pressed={!type} className={`${styles.type} ${!type ? styles.typeOn : ''}`} onClick={() => setType('')}>Every sign</button>
                {presentTypes.map((t) => (
                    <button key={t} type="button" aria-pressed={type === t} className={`${styles.type} ${type === t ? styles.typeOn : ''}`} style={{ '--c': COLORS[t] }} onClick={() => setType(type === t ? '' : t)}>
                        <span className={styles.dot} aria-hidden="true" />{signals[t]}
                    </button>
                ))}
            </div>

            <p className={styles.count} aria-live="polite">{shown.length} {shown.length === 1 ? 'company' : 'companies'}</p>

            {shown.length === 0 ? (
                <p className={styles.empty}>{leads.length ? 'No leads match these filters.' : 'No leads yet. They appear as the news comes in.'}</p>
            ) : (
                <ol className={styles.leads}>
                    {shown.map((l) => {
                        const isOpen = open.has(l.key);
                        const [first, ...more] = l.signals;
                        return (
                            <li key={l.key} className={`${styles.lead} ${styles[l.level]}`}>
                                <div className={styles.leadHead}>
                                    <span className={styles.level}>{l.level === 'hot' ? 'Hot' : l.level === 'warm' ? 'Warm' : 'Watch'}</span>
                                    <h2 className={styles.company}>{l.company}</h2>
                                    {l.south && <span className={styles.south}>South India</span>}
                                    <span className={styles.when}>{ago(l.latest)}</span>
                                </div>
                                <ul className={styles.signs}>
                                    {l.types.map((t) => (
                                        <li key={t} className={styles.sign} style={{ '--c': COLORS[t] }}><span className={styles.dot} aria-hidden="true" />{signals[t]}</li>
                                    ))}
                                </ul>
                                <a className={styles.story} href={first.link} target="_blank" rel="noopener noreferrer" data-transition="manual">
                                    <span>{first.title}</span>
                                    <small>{first.source} · {fmt(first.date)}</small>
                                    <span className="sr-only"> (opens in a new tab)</span>
                                </a>
                                {more.length > 0 && (
                                    <>
                                        <button type="button" className={styles.more} aria-expanded={isOpen} onClick={() => toggle(l.key)}>
                                            {isOpen ? 'Hide' : `${more.length} more ${more.length === 1 ? 'story' : 'stories'}`}
                                        </button>
                                        {isOpen && (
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
                                <div className={styles.contacts}>
                                    <span className={styles.contactsLabel}>Find contacts</span>
                                    {contactLinks(l.company).map((c) => (
                                        <a key={c.label} href={c.href} target="_blank" rel="noopener noreferrer" className={styles.contact} data-transition="manual">{c.label}</a>
                                    ))}
                                </div>
                            </li>
                        );
                    })}
                </ol>
            )}

            <p className={styles.note}>
                Leads are read automatically from public news headlines, so check the story before reaching out. The contact links are
                searches; please use company and work contacts only, and respect anyone who asks not to be contacted.
            </p>
        </div>
    );
}
