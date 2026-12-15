'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import styles from './NewsTicker.module.css';
import { whenIntroDone } from '../Motion/gsap';

/*
 * A thin line of the latest marketing and brand headlines from our News page, along the
 * bottom of the hero. It scrolls slowly, pauses on hover or keyboard focus, and each
 * headline opens its story. Reduced motion: it stays put and can be scrolled sideways.
 * Nothing shows if the news can't be read.
 */
const COUNT = 10;

export default function NewsTicker({ className = '' }) {
    const [items, setItems] = useState([]);

    // after the intro, so it doesn't compete with the page's first load
    useEffect(() => whenIntroDone(() => {
        fetch(`/api/news?limit=${COUNT}`)
            .then((r) => (r.ok ? r.json() : null))
            .then((d) => setItems((d?.items || []).filter((s) => s.title && /^https?:\/\//.test(s.link || ''))))
            .catch(() => {});
    }), []);

    if (items.length < 3) return null;
    const list = (copy) => items.map((s) => (
        <li key={`${copy}${s.id || s.link}`}>
            <a href={s.link} target="_blank" rel="noopener noreferrer" tabIndex={copy ? -1 : undefined}>
                {s.title}
                {s.source && <span className={styles.source}>{s.source}</span>}
            </a>
        </li>
    ));
    return (
        <aside className={`${styles.ticker} ${className}`} aria-label="Latest marketing news">
            <Link href="/news" className={styles.label}>Latest news</Link>
            <div className={styles.window}>
                <div className={styles.track} style={{ '--n': items.length }}>
                    <ul>{list('')}</ul>
                    {/* the same list again, so the loop has no gap */}
                    <ul aria-hidden="true">{list('b')}</ul>
                </div>
            </div>
        </aside>
    );
}
