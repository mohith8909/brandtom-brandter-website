'use client';
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import styles from './NewsHub.module.css';
import { TOPICS } from '@/lib/news/feeds';
import { FlapText, HeadlineTicker, useLandCards, useAutoGlide } from './NewsMotion';
import { prefersReducedMotion } from '../Motion/gsap';
import { ShareMenu } from './Share';

/*
 * The News page: topic tabs, a search box (any company or brand), the stories, and a
 * quiet check every 10 minutes for new ones.
 *
 * The first stories come from the server with the page. After that everything goes
 * through /api/news. The search and topic are kept in the address (/news?q=tata), so
 * results can be shared and survive a reload. Every story opens on the publisher's
 * own site.
 */

const useLayoutEffectSafe = typeof window !== 'undefined' ? useLayoutEffect : useEffect;
const PAGE = 24;
const CHECK_MS = 10 * 60 * 1000;
const TOPIC_BY_ID = Object.fromEntries(TOPICS.map((t) => [t.id, t]));

const rtf = typeof Intl !== 'undefined' ? new Intl.RelativeTimeFormat('en', { numeric: 'auto' }) : null;
function timeAgo(ms, now) {
    const s = Math.round((ms - now) / 1000);
    const abs = Math.abs(s);
    if (abs < 60) return 'just now';
    if (abs < 3600) return rtf.format(Math.round(s / 60), 'minute');
    if (abs < 86400) return rtf.format(Math.round(s / 3600), 'hour');
    return rtf.format(Math.round(s / 86400), 'day');
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Wrap the searched words in <mark> (same word-start rule as the server's search)
function highlight(text, query) {
    const terms = query.split(' ').filter(Boolean);
    if (!terms.length) return text;
    const re = new RegExp(`(^|[^\\p{L}\\p{N}])(${terms.map(escapeRe).join('|')})`, 'giu');
    const out = [];
    let last = 0, m;
    while ((m = re.exec(text))) {
        const start = m.index + m[1].length;
        out.push(text.slice(last, start), <mark key={start}>{m[2]}</mark>);
        last = start + m[2].length;
    }
    out.push(text.slice(last));
    return out;
}

function buildUrl(base, { q, topic, offset = 0, limit = PAGE }) {
    const p = new URLSearchParams();
    if (q) p.set('q', q);
    if (topic && topic !== 'all') p.set('topic', topic);
    if (offset) p.set('offset', String(offset));
    if (base === '/api/news') p.set('limit', String(limit));
    const s = p.toString();
    return s ? `${base}?${s}` : base;
}

function StoryImage({ src, alt, className }) {
    const [ok, setOk] = useState(Boolean(src));
    if (!ok) return <div className={`${className} ${styles.noImage}`} aria-hidden="true"><span /></div>;
    return (
        // eslint-disable-next-line @next/next/no-img-element -- images come from many publishers' servers
        <img src={src} alt={alt} className={className} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setOk(false)} />
    );
}

// The same news from other publishers: "Also covered by Mint, ET and 2 more"
function AlsoCovered({ also }) {
    const [open, setOpen] = useState(false);
    const shown = open ? also : also.slice(0, 2);
    const more = also.length - shown.length;
    return (
        <p className={styles.also}>
            <span className={styles.alsoStack} aria-hidden="true">
                {also.slice(0, 3).map((a, i) => <span key={a.source} style={{ '--i': i }}>{a.source.replace(/^(the|et)\s+/i, '').charAt(0)}</span>)}
            </span>
            <span>
                Also covered by{' '}
                {shown.map((a, i) => (
                    <Fragment key={a.link}>
                        {i > 0 && (i === shown.length - 1 && !more ? ' and ' : ', ')}
                        <a href={a.link} target="_blank" rel="noopener noreferrer" className={styles.alsoLink}>
                            {a.source}<span className="sr-only"> (opens in a new tab)</span>
                        </a>
                    </Fragment>
                ))}
                {more > 0 && (
                    <>
                        {' and '}
                        <button type="button" className={styles.alsoMore} onClick={() => setOpen(true)}>{more} more</button>
                    </>
                )}
            </span>
        </p>
    );
}

function Story({ story, query, now, activeTopic, lead = false }) {
    // label a story with the tab being viewed when it belongs to it, else its first topic
    const topic = TOPIC_BY_ID[story.topics.includes(activeTopic) ? activeTopic : story.topics[0]];
    return (
        <article className={`${styles.story} ${lead ? styles.lead : ''}`} style={{ '--c': topic?.color }} data-land>
            <a href={story.link} target="_blank" rel="noopener noreferrer" className={styles.storyLink}>
                <div className={styles.media}>
                    <StoryImage src={story.image} alt="" className={styles.img} />
                    {topic && <span className={styles.topicTag}>{topic.label}</span>}
                </div>
                <div className={styles.body}>
                    <p className={styles.meta}>
                        <span className={styles.source}>{story.source}</span>
                        <span aria-hidden="true">·</span>
                        <time dateTime={new Date(story.published).toISOString()} suppressHydrationWarning>
                            {timeAgo(story.published, now)}
                        </time>
                    </p>
                    <h3 className={styles.title}>{highlight(story.title, query)}</h3>
                    {story.summary && <p className={styles.summary}>{highlight(story.summary, query)}</p>}
                    <span className={styles.readMore}>
                        Read on {story.source} <span aria-hidden="true">↗</span>
                        <span className="sr-only"> (opens in a new tab)</span>
                    </span>
                </div>
            </a>
            {story.also?.length > 0 && <AlsoCovered also={story.also} />}
            <ShareMenu url={story.link} title={story.title} via="Brandtom & Brandter News" className={styles.shareSlot} />
        </article>
    );
}

// Search results: a news-style list, newest first, picture on the side when there is one
function SearchResult({ story, query, now, activeTopic }) {
    const topic = TOPIC_BY_ID[story.topics.includes(activeTopic) ? activeTopic : story.topics[0]];
    return (
        <article className={styles.row} style={{ '--c': topic?.color || 'var(--c-blue)' }} data-land>
            <a href={story.link} target="_blank" rel="noopener noreferrer" className={styles.rowLink}>
                <div className={styles.rowBody}>
                    <p className={styles.meta}>
                        <span className={styles.source}>{story.source}</span>
                        {story.via && <span className={styles.via}>via {story.via}</span>}
                        <span aria-hidden="true">·</span>
                        <time dateTime={new Date(story.published).toISOString()} suppressHydrationWarning>
                            {timeAgo(story.published, now)}
                        </time>
                        {topic && <span className={styles.rowTopic}>{topic.label}</span>}
                    </p>
                    <h3 className={styles.rowTitle}>{highlight(story.title, query)}</h3>
                    {story.summary && <p className={styles.rowSummary}>{highlight(story.summary, query)}</p>}
                    <span className="sr-only">(opens in a new tab)</span>
                </div>
                {story.image
                    ? <StoryImage src={story.image} alt="" className={styles.rowImg} />
                    : story.startup && <Monogram name={story.startup} className={styles.rowMono} />}
            </a>
            {story.also?.length > 0 && <AlsoCovered also={story.also} />}
            <ShareMenu url={story.link} title={story.title} via="Brandtom & Brandter News" className={styles.shareSlot} />
        </article>
    );
}

// A startup without a photo gets its initial in a hexagon, in the logo colours
const MONO_COLORS = ['var(--c-coral)', 'var(--c-blue)', 'var(--c-magenta)', 'var(--c-plum)', 'var(--c-royal)', 'var(--c-lime)'];
function Monogram({ name, className, assemble = false }) {
    const c = MONO_COLORS[[...name].reduce((n, ch) => n + ch.charCodeAt(0), 0) % MONO_COLORS.length];
    const mono = (
        <span className={`${styles.mono} ${assemble ? '' : className || ''}`} style={{ '--m': c }} aria-hidden="true">
            <span>{name.replace(/[^\p{L}\p{N}]/gu, '').slice(0, 1).toUpperCase()}</span>
        </span>
    );
    if (!assemble) return mono;
    // In the launch strip the hexagon builds itself from six small logo-coloured hexagons
    return (
        <span className={`${styles.monoWrap} ${className || ''}`} aria-hidden="true">
            {MONO_COLORS.map((bit, k) => <span key={k} className={styles.monoBit} style={{ '--b': bit, '--k': k }} />)}
            {mono}
        </span>
    );
}

// "Just launched in India": a strip of the newest startup launches on the main view.
// The hexagons build themselves as the strip comes into view, it drifts slowly until
// touched, and a newly arrived launch streaks in at the front.
function JustLaunched({ items, count, now, onSeeAll }) {
    const strip = useRef(null);
    const rail = useRef(null);
    const firstId = useRef(items[0]?.id);
    const [arrived, setArrived] = useState(null);

    useAutoGlide(rail);

    // play the assembly when the strip scrolls into view (set before paint, so the
    // hexagons never show finished first; without scripts they simply show)
    useLayoutEffectSafe(() => {
        const el = strip.current;
        if (!el || prefersReducedMotion() || document.visibilityState !== 'visible') return undefined;
        el.classList.add(styles.stripPending);
        let safety = 0;
        const play = () => {
            io.disconnect();
            clearInterval(safety);
            el.classList.remove(styles.stripPending);
            el.classList.add(styles.stripIn);
        };
        const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) play(); }, { rootMargin: '0px 0px -10% 0px' });
        io.observe(el);
        // never leave the strip hidden if the browser doesn't report (background tab):
        // once it's on screen by position, play it
        safety = setInterval(() => {
            const r = el.getBoundingClientRect();
            if (r.top < window.innerHeight && r.bottom > 0) play();
        }, 1500);
        return () => { io.disconnect(); clearInterval(safety); };
    }, []);

    // a new launch at the front: streak across and slide it in
    useEffect(() => {
        const id = items[0]?.id;
        if (!id || id === firstId.current) return undefined;
        firstId.current = id;
        if (prefersReducedMotion()) return undefined;
        setArrived(id);
        rail.current?.scrollTo({ left: 0, behavior: 'smooth' });
        const t = setTimeout(() => setArrived(null), 1600);
        return () => clearTimeout(t);
    }, [items]);

    return (
        <section ref={strip} className={`${styles.launchStrip} ${arrived ? styles.streak : ''}`} aria-labelledby="just-launched">
            <div className={styles.launchHead}>
                <h2 id="just-launched" className={styles.launchTitle}>
                    <span className={styles.launchPulse} aria-hidden="true" />
                    Just launched in India
                </h2>
                <button type="button" className={styles.launchAll} onClick={onSeeAll}>
                    See all {count} new startups →
                </button>
            </div>
            <ul ref={rail} className={styles.launchRail}>
                {items.map((s, i) => (
                    <li key={s.id} style={{ '--i': i }} className={s.id === arrived ? styles.arrive : ''}>
                        <a href={s.link} target="_blank" rel="noopener noreferrer" className={styles.launchCard}>
                            {s.image
                                ? <StoryImage src={s.image} alt="" className={styles.launchImg} />
                                : <Monogram name={s.startup || s.source} className={styles.launchMono} assemble />}
                            <span className={styles.launchName}>{s.startup || 'New startup'}</span>
                            <span className={styles.launchHeadline}>{s.title}</span>
                            <span className={styles.launchMeta}>
                                {s.source} · <time dateTime={new Date(s.published).toISOString()} suppressHydrationWarning>{timeAgo(s.published, now)}</time>
                            </span>
                            <span className="sr-only">(opens in a new tab)</span>
                        </a>
                    </li>
                ))}
            </ul>
        </section>
    );
}

// "The B&B Take": the agency's own comments, pinned above the news
function Takes({ takes }) {
    return (
        <section className={styles.takes} aria-labelledby="bb-take">
            <div className={styles.takesHead}>
                <h2 id="bb-take" className={styles.takesTitle}>
                    <span className={styles.takesMark} aria-hidden="true">“</span>The B&amp;B Take
                </h2>
                <p className={styles.takesLede}>Our view on the brand stories that matter this week.</p>
            </div>
            <div className={`${styles.takesGrid} ${takes.length === 1 ? styles.takesOne : ''}`}>
                {takes.map((t) => (
                    <article key={t.slug} className={styles.take}>
                        {t.source && <p className={styles.takeOn}>On {t.source}{t.storyTitle ? `: ${t.storyTitle}` : ''}</p>}
                        <h3 className={styles.takeTitle}>
                            <a href={`/news/take/${t.slug}`} className={styles.takeLink}>{t.title}</a>
                        </h3>
                        <p className={styles.takeExcerpt}>{t.excerpt}</p>
                        <p className={styles.takeBy}>
                            <span className={styles.takeAvatar} aria-hidden="true">{t.author.charAt(0)}</span>
                            <span>
                                <strong>{t.author}</strong>
                                <time dateTime={new Date(t.date).toISOString()}>
                                    {new Date(t.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' })}
                                </time>
                            </span>
                            <span className={styles.takeMore} aria-hidden="true">Read our take →</span>
                        </p>
                    </article>
                ))}
            </div>
        </section>
    );
}

// The newsroom's own features: weekly roundup and the two trackers
function Extras({ extras }) {
    const amb = extras.ambassadors.latest[0];
    const man = extras.mandates.latest[0];
    const cards = [
        {
            href: `/news/week/${extras.week.id}`,
            color: 'var(--c-coral)',
            kicker: 'Weekly roundup',
            title: 'This week in brands',
            text: `${extras.week.label}: campaigns, new faces, agency wins and launches`,
            go: 'Read the roundup',
        },
        {
            href: '/news/ambassadors',
            color: 'var(--c-magenta)',
            kicker: `Tracker${extras.ambassadors.count ? ` · ${extras.ambassadors.count}` : ''}`,
            title: 'Brand ambassadors',
            text: amb ? <>Latest: <b>{amb.person}</b> for {amb.brand}</> : 'Who is the new face of which brand',
            go: 'See the tracker',
        },
        {
            href: '/news/mandates',
            color: 'var(--c-blue)',
            kicker: `Tracker${extras.mandates.count ? ` · ${extras.mandates.count}` : ''}`,
            title: 'Agency mandates',
            text: man ? <>Latest: <b>{man.agency}</b> for {man.brand}</> : 'Which agency won which account',
            go: 'See the tracker',
        },
    ];
    return (
        <nav className={styles.extras} aria-label="Newsroom features">
            {cards.map((c) => (
                <a key={c.href} href={c.href} className={styles.extra} style={{ '--c': c.color }}>
                    <span className={styles.extraKicker}>{c.kicker}</span>
                    <span className={styles.extraTitle}>{c.title}</span>
                    <span className={styles.extraText}>{c.text}</span>
                    <span className={styles.extraGo}>{c.go} <span aria-hidden="true">→</span></span>
                </a>
            ))}
        </nav>
    );
}

export default function NewsHub({ initial, initialQuery = '', initialTopic = 'all', takes = [], extras = null }) {
    const [input, setInput] = useState(initialQuery);
    const [query, setQuery] = useState(initialQuery);
    const [topic, setTopic] = useState(initialTopic);
    const [data, setData] = useState(initial);
    const [items, setItems] = useState(initial?.items || []);
    const [loading, setLoading] = useState(!initial);
    const [loadingMore, setLoadingMore] = useState(false);
    const [error, setError] = useState(initial ? '' : 'load');
    const [fresh, setFresh] = useState(null);     // newer results found by the 10-minute check
    const [now, setNow] = useState(() => Date.now());
    const firstRun = useRef(true);
    const request = useRef(null);
    const listTop = useRef(null);
    const inputRef = useRef(null);
    const resultsRef = useRef(null);
    const [mounted, setMounted] = useState(false);
    // The ticker always shows the newest headlines overall, whatever is being searched
    const [ticker, setTicker] = useState(() => (initial && !initial.query && initial.topic === 'all' ? initial.items.slice(0, 14) : []));

    useEffect(() => { setMounted(true); }, []);

    // Opened on a search or a tab: fetch the newest headlines once for the ticker
    useEffect(() => {
        if (ticker.length) return;
        fetch(buildUrl('/api/news', { limit: 14 }))
            .then((r) => (r.ok ? r.json() : null))
            .then((d) => { if (d?.items) setTicker(d.items.slice(0, 14)); })
            .catch(() => {});
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Keep the ticker current whenever the main view's newest stories are known
    useEffect(() => {
        if (data && !data.query && data.topic === 'all' && !data.offset && data.items?.length) setTicker(data.items.slice(0, 14));
    }, [data]);

    const load = useCallback(async ({ q, topic: t, offset = 0 }) => {
        request.current?.abort();
        const ctrl = new AbortController();
        request.current = ctrl;
        const res = await fetch(buildUrl('/api/news', { q, topic: t, offset }), { signal: ctrl.signal });
        if (!res.ok) throw new Error('failed');
        return res.json();
    }, []);

    // Search / topic changed: fetch, and keep the address in step
    useEffect(() => {
        if (firstRun.current) { firstRun.current = false; if (initial) return undefined; }
        let alive = true;
        setLoading(true);
        setError('');
        setFresh(null);
        window.history.replaceState(window.history.state, '', buildUrl('/news', { q: query, topic }));
        load({ q: query, topic })
            .then((d) => { if (!alive) return; setData(d); setItems(d.items); setNow(Date.now()); })
            .catch((e) => { if (alive && e.name !== 'AbortError') setError('load'); })
            .finally(() => { if (alive) setLoading(false); });
        return () => { alive = false; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [query, topic, load]);

    // Typing: search after a short pause
    useEffect(() => {
        const q = input.replace(/\s+/g, ' ').trim();
        if (q === query) return undefined;
        const id = setTimeout(() => setQuery(q), 350);
        return () => clearTimeout(id);
    }, [input, query]);

    // Every 10 minutes (and when coming back to the tab after a while), look for new stories
    useEffect(() => {
        let lastCheck = Date.now();
        const check = async () => {
            lastCheck = Date.now();
            try {
                const res = await fetch(buildUrl('/api/news', { q: query, topic }));
                if (!res.ok) return;
                const d = await res.json();
                const known = new Set(items.map((s) => s.id));
                const count = d.items.filter((s) => !known.has(s.id) && s.published > (items[0]?.published || 0)).length;
                if (count > 0) setFresh({ data: d, count });
                // The strip of new startups and the ticker update straight away; the main
                // list waits for the "new stories" button so it never jumps while reading
                setData((old) => (old ? {
                    ...old,
                    updatedAt: d.updatedAt,
                    trending: d.trending,
                    justLaunched: d.justLaunched?.length ? d.justLaunched : old.justLaunched,
                    launchCount: d.launchCount ?? old.launchCount,
                } : d));
                if (!d.query && d.topic === 'all') setTicker(d.items.slice(0, 14));
            } catch { /* try again next time */ }
        };
        const id = setInterval(check, CHECK_MS);
        const onVisible = () => { if (document.visibilityState === 'visible' && Date.now() - lastCheck > CHECK_MS) check(); };
        document.addEventListener('visibilitychange', onVisible);
        return () => { clearInterval(id); document.removeEventListener('visibilitychange', onVisible); };
    }, [query, topic, items]);

    // "Updated 3 min ago" and story times stay current
    useEffect(() => {
        const id = setInterval(() => setNow(Date.now()), 30000);
        return () => clearInterval(id);
    }, []);

    const showFresh = () => {
        setData(fresh.data);
        setItems(fresh.data.items);
        setFresh(null);
        setNow(Date.now());
        const y = listTop.current.getBoundingClientRect().top + window.scrollY - 120;
        if (window.__lenis) window.__lenis.scrollTo(y, { duration: 1 }); else window.scrollTo({ top: y, behavior: 'smooth' });
    };

    const loadMore = async () => {
        setLoadingMore(true);
        try {
            const d = await load({ q: query, topic, offset: items.length });
            const known = new Set(items.map((s) => s.id));
            setItems((old) => [...old, ...d.items.filter((s) => !known.has(s.id))]);
            setData(d);
        } catch (e) {
            if (e.name !== 'AbortError') setError('more');
        } finally {
            setLoadingMore(false);
        }
    };

    const retry = () => {
        setError('');
        setLoading(true);
        load({ q: query, topic })
            .then((d) => { setData(d); setItems(d.items); setNow(Date.now()); })
            .catch((e) => { if (e.name !== 'AbortError') setError('load'); })
            .finally(() => setLoading(false));
    };

    const search = (q) => { setInput(q); setQuery(q.trim()); };
    const clear = () => { setInput(''); setQuery(''); inputRef.current?.focus(); };

    const total = data?.total ?? 0;
    // What is on screen belongs to the last answer, which can lag the box while a search runs
    const shownQuery = data?.query ?? query;
    const shownTopic = data?.topic ?? topic;
    // Searches and the New Startups tab read best as a list; browsing gets the picture grid
    const asList = Boolean(shownQuery) || shownTopic === 'launches';
    const lead = !asList && items[0]?.image ? items[0] : null;
    const rest = lead ? items.slice(1) : items;
    const showStrip = !shownQuery && shownTopic === 'all' && data?.justLaunched?.length > 0;
    const topicLabel = topic === 'all' ? 'stories' : `${TOPIC_BY_ID[topic].label.toLowerCase()} stories`;
    const status = useMemo(() => {
        if (loading) return query ? `Searching the latest news for “${query}”…` : 'Loading…';
        if (error === 'load') return 'News could not be loaded.';
        if (topic === 'launches') {
            return query
                ? `${total} new ${total === 1 ? 'startup' : 'startups'} matching “${query}”`
                : `${total} Indian startups launched or funded early in the last ${data?.archiveDays ?? 14} days`;
        }
        if (query) return `${total} latest ${total === 1 ? 'story' : 'stories'} about “${query}”${topic !== 'all' ? ` in ${TOPIC_BY_ID[topic].label}` : ''}`;
        return `${total} ${topicLabel} from the last ${data?.archiveDays ?? 14} days`;
    }, [loading, error, query, total, topicLabel, topic, data]);

    // Cards rise into place as they scroll in (again for each new search, tab or "Load more")
    useLandCards(resultsRef, `${shownQuery}|${shownTopic}|${items.length}|${items[0]?.id}`);

    const seeAllLaunches = () => {
        setTopic('launches');
        const y = listTop.current.getBoundingClientRect().top + window.scrollY - 120;
        if (window.__lenis) window.__lenis.scrollTo(y, { duration: 1 }); else window.scrollTo({ top: y, behavior: 'smooth' });
    };

    return (
        <>
            <section className={styles.intro} data-chapter="News">
                <div className="container">
                    <span className={styles.eyebrow}>Newsroom</span>
                    <h1 className={styles.heading}><FlapText text="News" scramble /></h1>
                    <p className={styles.lede}>
                        What&apos;s moving in brands, startups, companies and real estate, live from India&apos;s leading business publications.
                    </p>

                    <form className={styles.searchForm} role="search" onSubmit={(e) => { e.preventDefault(); setQuery(input.replace(/\s+/g, ' ').trim()); }}>
                        <svg className={styles.searchIcon} width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
                            <circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" strokeWidth="2" />
                            <path d="M20 20l-3.5-3.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                        </svg>
                        <label htmlFor="news-search" className="sr-only">Search news by company or brand</label>
                        <input
                            ref={inputRef}
                            id="news-search"
                            type="search"
                            className={styles.searchInput}
                            placeholder="Search a company, brand or startup…"
                            value={input}
                            onChange={(e) => setInput(e.target.value)}
                            onKeyDown={(e) => { if (e.key === 'Escape' && input) { e.preventDefault(); clear(); } }}
                            autoComplete="off"
                            enterKeyHint="search"
                            maxLength={80}
                        />
                        {input && (
                            <button type="button" className={styles.clear} onClick={clear} aria-label="Clear search">×</button>
                        )}
                        <button type="submit" className={styles.searchButton} aria-busy={loading && Boolean(query)}>
                            {loading && query ? <span className={styles.spinner} aria-hidden="true" /> : null}
                            Search
                        </button>
                    </form>

                    {data?.trending?.length > 0 && (
                        <div className={styles.trending}>
                            <span className={styles.trendingLabel}>In the news</span>
                            {data.trending.map((name) => (
                                <button
                                    key={name}
                                    type="button"
                                    className={`${styles.chip} ${query.toLowerCase() === name.toLowerCase() ? styles.chipOn : ''}`}
                                    onClick={() => search(name)}
                                >
                                    {name}
                                </button>
                            ))}
                        </div>
                    )}

                    <HeadlineTicker items={ticker} colorFor={(st) => TOPIC_BY_ID[st.topics[0]]?.color || 'var(--c-blue)'} />
                </div>
            </section>

            <section className={styles.feed} aria-labelledby="news-results" data-chapter="Stories">
                <div className="container">
                    <div className={styles.toolbar} ref={listTop}>
                        <div className={styles.tabs} role="group" aria-label="Topics">
                            {TOPICS.map((t) => (
                                <button
                                    key={t.id}
                                    type="button"
                                    className={`${styles.tab} ${topic === t.id ? styles.tabOn : ''}`}
                                    aria-pressed={topic === t.id}
                                    style={{ '--c': t.color || 'var(--c-ink)' }}
                                    onClick={() => setTopic(t.id)}
                                >
                                    {t.color && <span className={styles.tabHex} aria-hidden="true" />}
                                    {t.label}
                                    {t.isNew && <span className={styles.newBadge}>New</span>}
                                </button>
                            ))}
                        </div>
                        <p className={styles.updated}>
                            <span className={styles.liveDot} aria-hidden="true" />
                            {data?.updatedAt
                                ? <>Updated {mounted ? <FlapText text={timeAgo(data.updatedAt, now)} /> : <span suppressHydrationWarning>{timeAgo(data.updatedAt, now)}</span>}</>
                                : 'Live'}
                        </p>
                    </div>

                    {!shownQuery && shownTopic === 'all' && takes.length > 0 && <Takes takes={takes} />}

                    {!shownQuery && shownTopic === 'all' && extras && <Extras extras={extras} />}

                    {showStrip && (
                        <JustLaunched items={data.justLaunched} count={data.launchCount} now={now} onSeeAll={seeAllLaunches} />
                    )}

                    <h2 id="news-results" className={styles.status} aria-live="polite">{status}</h2>

                    {fresh && (
                        <button type="button" className={styles.freshPill} onClick={showFresh}>
                            ↑ {fresh.count} new {fresh.count === 1 ? 'story' : 'stories'}
                        </button>
                    )}

                    {error === 'load' && !loading && (
                        <div className={styles.empty}>
                            <p className={styles.emptyTitle}>We couldn&apos;t load the news just now.</p>
                            <button type="button" className={styles.retry} onClick={retry}>Try again</button>
                        </div>
                    )}

                    {loading && !items.length && (
                        <div className={styles.grid} aria-hidden="true">
                            {Array.from({ length: 6 }).map((_, i) => <div key={i} className={styles.skeleton} />)}
                        </div>
                    )}

                    {!loading && !error && items.length === 0 && (
                        <div className={styles.empty}>
                            <p className={styles.emptyTitle}>
                                {topic === 'launches' && !query
                                    ? 'No new startup launches found yet. Check back soon.'
                                    : query ? <>No news found about “{query}”</> : 'No stories in this topic yet.'}
                            </p>
                            <p className={styles.emptyText}>
                                {query
                                    ? <>We searched Google News and {data?.sources?.length ?? 'leading'} Indian business publications for headlines that name “{query}”. Check the spelling, or try the company&apos;s full or registered name.</>
                                    : <>We collect the last {data?.archiveDays ?? 14} days of headlines from {data?.sources?.length ?? 'leading'} Indian business publications.</>}
                                {query && topic !== 'all' && ' Searching All news may find more.'}
                            </p>
                            {topic !== 'all' && (
                                <div className={styles.emptyActions}>
                                    <button type="button" className={styles.retry} onClick={() => setTopic('all')}>Search all news</button>
                                </div>
                            )}
                        </div>
                    )}

                    {shownQuery && data?.live === false && !loading && (
                        <p className={styles.notice}>
                            Live search is unavailable right now, so these are matches from our own sources only. It will be back in a minute or two.
                        </p>
                    )}

                    {items.length > 0 && (
                        <div
                            // a new search or tab replaces the whole set, so the new cards land fresh
                            key={`${shownQuery}|${shownTopic}`}
                            ref={resultsRef}
                            className={`${styles.results} ${loading ? styles.dimmed : ''}`}
                            aria-busy={loading}
                        >
                            {asList ? (
                                <div className={styles.list}>
                                    {items.map((s) => <SearchResult key={s.id} story={s} query={shownQuery} now={now} activeTopic={shownTopic} />)}
                                </div>
                            ) : (
                                <>
                                    {lead && <Story story={lead} query="" now={now} activeTopic={topic} lead />}
                                    <div className={styles.grid}>
                                        {rest.map((s) => <Story key={s.id} story={s} query="" now={now} activeTopic={topic} />)}
                                    </div>
                                </>
                            )}
                        </div>
                    )}

                    {items.length > 0 && items.length < total && (
                        <div className={styles.more}>
                            <button type="button" className={styles.moreButton} onClick={loadMore} disabled={loadingMore}>
                                {loadingMore ? 'Loading…' : `Load more (${total - items.length} left)`}
                            </button>
                        </div>
                    )}

                    {data?.sources?.length > 0 && (
                        <p className={styles.credits}>
                            Headlines and summaries from {data.sources.join(', ')}.
                            {' '}Search results also include headlines found via Google News.
                            {' '}Every story opens on the publisher&apos;s own website.
                        </p>
                    )}
                </div>
            </section>
        </>
    );
}
