'use client';
import { useMemo, useState } from 'react';
import styles from './Trackers.module.css';

/*
 * The searchable table behind the Brand ambassador and Agency mandate trackers.
 * kind: 'ambassadors' (brand, face) or 'mandates' (agency, client, work).
 */

const fmt = (ms) => new Date(ms).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });

const COLUMNS = {
    ambassadors: [
        { key: 'brand', label: 'Brand' },
        { key: 'person', label: 'New face', strong: true },
    ],
    mandates: [
        { key: 'agency', label: 'Agency', strong: true },
        { key: 'brand', label: 'Client' },
        { key: 'kind', label: 'Work' },
    ],
};

function Sources({ sources }) {
    const [first, ...rest] = sources;
    return (
        <span className={styles.sources}>
            <a href={first.link} target="_blank" rel="noopener noreferrer" title={first.title}>
                {first.source}<span className="sr-only"> (opens in a new tab)</span>
            </a>
            {rest.length > 0 && <span className={styles.more}> +{rest.length}</span>}
        </span>
    );
}

export default function TrackerTable({ kind, entries }) {
    const [q, setQ] = useState('');
    const cols = COLUMNS[kind];
    const shown = useMemo(() => {
        const needle = q.trim().toLowerCase();
        if (!needle) return entries;
        return entries.filter((e) => cols.some((c) => (e[c.key] || '').toLowerCase().includes(needle)));
    }, [q, entries, cols]);

    const placeholder = kind === 'ambassadors' ? 'Search a brand or a name…' : 'Search an agency or a client…';

    return (
        <div className={styles.tableWrap}>
            <div className={styles.searchRow}>
                <label className={styles.search}>
                    <span className="sr-only">{placeholder}</span>
                    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                        <circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" strokeWidth="2" />
                        <path d="M20 20l-3.5-3.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                    </svg>
                    <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} />
                </label>
                <p className={styles.count} aria-live="polite">
                    {q ? `${shown.length} of ${entries.length}` : `${entries.length} ${entries.length === 1 ? 'entry' : 'entries'}`}
                </p>
            </div>

            {shown.length === 0 ? (
                <p className={styles.empty}>
                    {entries.length ? <>Nothing matches “{q}”.</> : 'Nothing tracked yet. New entries appear here as the news comes in.'}
                </p>
            ) : (
                <table className={styles.table}>
                    <thead>
                        <tr>
                            {cols.map((c) => <th key={c.key} scope="col">{c.label}</th>)}
                            <th scope="col">Date</th>
                            <th scope="col">Reported by</th>
                        </tr>
                    </thead>
                    <tbody>
                        {shown.map((e) => (
                            <tr key={`${e[cols[0].key]}|${e[cols[1].key]}|${e.date}`}>
                                {cols.map((c) => (
                                    <td key={c.key} data-label={c.label} className={c.strong ? styles.strong : ''}>
                                        {e[c.key] ? <span className={c.key === 'kind' ? styles.kind : ''}>{e[c.key]}</span> : <span className={styles.dim}>–</span>}
                                    </td>
                                ))}
                                <td data-label="Date" className={styles.date}>
                                    <time dateTime={new Date(e.date).toISOString()}>{fmt(e.date)}</time>
                                </td>
                                <td data-label="Reported by"><Sources sources={e.sources} /></td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            )}
        </div>
    );
}
