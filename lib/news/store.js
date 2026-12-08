/*
 * News collector. Server only.
 *
 * Every 10 minutes it reads all the publishers' RSS feeds (lib/news/feeds.js), turns
 * them into one clean list (headline, summary, image, source, time, topic), removes
 * duplicates, and keeps the last 14 days. The list is saved to a file so a restart
 * doesn't start from nothing.
 *
 * Requests never wait for the feeds once there is something to show: they get the
 * current list straight away and a refresh runs in the background when it is due
 * ("stale while revalidate").
 */
import { XMLParser } from 'fast-xml-parser';
import { promises as fs, accessSync, existsSync, mkdirSync, constants as FS } from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { FEEDS, TOPICS, TRENDING_CANDIDATES, LAUNCH_QUERIES, CAMPAIGN_SIGNAL, NOT_CAMPAIGN, BOOST_HOURS } from './feeds';
import { readAmbassador, readMandate, addSighting, sameAmbassador, sameMandate } from './trackers';
import { readLeadSignals, companyKey, okName, SOUTH, SIGNALS } from './leads';
import { LEAD_FEEDS, LEAD_QUERIES } from './leadSources';
import { placesIn, SOUTH_STATES } from './places';
import { OPP_QUERIES, OPP_FEEDS, readOpportunity, groupOpportunities } from './opportunities';

const REFRESH_MS = 10 * 60 * 1000;
const KEEP_MS = 14 * 24 * 60 * 60 * 1000;
const MAX_ITEMS = 5000;
const FETCH_TIMEOUT_MS = 10000;

// Where the collected news is saved between restarts. NEWS_DATA_DIR wins; otherwise a
// hosting "private storage" folder that survives redeploys (GoDaddy's /private) when the
// host already has one (Linux only, never created here), else the system's temp folder.
function pickDataDir() {
    const candidates = [process.env.NEWS_DATA_DIR];
    if (process.platform !== 'win32' && existsSync('/private')) candidates.push('/private');
    for (const dir of candidates) {
        if (!dir) continue;
        try {
            const d = path.join(dir, 'brandtom-news');
            mkdirSync(d, { recursive: true });
            accessSync(d, FS.W_OK);
            return d;
        } catch { /* not writable */ }
    }
    return os.tmpdir();
}
export const DATA_DIR = pickDataDir();
const CACHE_FILE = process.env.NEWS_CACHE_FILE || path.join(DATA_DIR, 'brandtom-news-cache.json');
const TRACKER_FILE = path.join(DATA_DIR, 'brandtom-news-trackers.json');
// Some publishers turn away unknown bots, so identify as a normal browser
const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

// Kept on globalThis so the development server's hot reload doesn't throw it away
const state = globalThis.__bbNews || (globalThis.__bbNews = {
    items: new Map(),   // id -> story
    sorted: [],         // newest first
    trending: [],
    updatedAt: 0,
    loaded: false,
    refreshing: null,
    timer: null,
    feedsOk: 0,
});
// Brand ambassadors and agency mandates, plus saved weekly roundups (kept far longer
// than the 14-day news archive)
if (!state.trackers) state.trackers = { ambassadors: [], mandates: [], seen: new Set(), at: 0, refreshing: null };
if (!state.weeks) state.weeks = new Map();

const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    textNodeName: '#text',
    processEntities: true,
    htmlEntities: true,
    trimValues: true,
    isArray: (name) => ['item', 'entry', 'media:content', 'media:thumbnail', 'enclosure', 'link'].includes(name),
});

/* ---------- cleaning ---------- */

const ENTITIES = {
    amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ldquo: '“', rdquo: '”',
    lsquo: '‘', rsquo: '’', hellip: '…', ndash: '–', mdash: '—', rupee: '₹', trade: '™', reg: '®', copy: '©',
};
const decode = (s) => s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m);

const text = (v) => {
    if (v == null) return '';
    if (Array.isArray(v)) return text(v[0]);
    if (typeof v === 'object') return text(v['#text'] ?? v['@_href'] ?? '');
    return String(v);
};

const stripHtml = (html) => decode(html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();

const clip = (s, n) => {
    if (s.length <= n) return s;
    const cut = s.slice(0, n);
    return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), n - 20)).replace(/[\s,;:.–—-]+$/, '')}…`;
};

const isHttp = (u) => /^https?:\/\//i.test(u || '');

function findImage(item, html) {
    for (const m of item['media:content'] || []) {
        const url = m?.['@_url'];
        if (isHttp(url) && (!m['@_medium'] || m['@_medium'] === 'image' || /\.(jpe?g|png|webp|gif)/i.test(url))) return url;
    }
    for (const m of item['media:thumbnail'] || []) {
        if (isHttp(m?.['@_url'])) return m['@_url'];
    }
    for (const e of item.enclosure || []) {
        const url = e?.['@_url'];
        if (isHttp(url) && (/^image\//.test(e['@_type'] || '') || /etimg|\.(jpe?g|png|webp)/i.test(url))) return url;
    }
    // first real <img> in the description / content (skip 1x1 tracking pixels)
    const re = /<img\b[^>]*>/gi;
    let tag;
    while ((tag = re.exec(html))) {
        if (/width=["']?1["'\s>]/i.test(tag[0]) || /analytics|pixel|tracking/i.test(tag[0])) continue;
        const src = tag[0].match(/\ssrc=["']([^"']+)["']/i)?.[1];
        if (isHttp(src)) return decode(src);
    }
    return null;
}

const linkKey = (url) => {
    try {
        const u = new URL(url);
        return `${u.hostname.replace(/^www\./, '')}${u.pathname.replace(/\/+$/, '')}`.toLowerCase();
    } catch { return url; }
};
const titleKey = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

function toStory(item, feed) {
    const title = clip(stripHtml(text(item.title)), 220);
    const linkField = item.link?.[0];
    let link = typeof linkField === 'object' ? (linkField['@_href'] || text(linkField)) : text(linkField);
    if (!isHttp(link) && isHttp(text(item.guid))) link = text(item.guid);
    const published = Date.parse(text(item.pubDate || item['dc:date'] || item.published || item.updated));
    if (!title || !isHttp(link) || Number.isNaN(published)) return null;

    const html = `${text(item.description)} ${text(item['content:encoded'])} ${text(item.summary)}`;
    let summary = clip(stripHtml(text(item.description) || text(item.summary) || text(item['content:encoded'])), 240);
    if (summary.toLowerCase() === title.toLowerCase()) summary = '';

    return {
        id: crypto.createHash('sha1').update(linkKey(link)).digest('hex').slice(0, 16),
        title,
        link,
        summary,
        image: findImage(item, html),
        source: feed.source,
        topics: [feed.topic],
        published: Math.min(published, Date.now()), // a few feeds post-date by a minute or two
    };
}

/* ---------- fetching ---------- */

async function fetchFeed(feed) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
    try {
        const res = await fetch(feed.url, {
            signal: ctrl.signal,
            headers: { 'User-Agent': USER_AGENT, Accept: 'application/rss+xml, application/xml, text/xml, */*' },
            cache: 'no-store',
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const xml = await res.text();
        const doc = parser.parse(xml);
        const raw = doc?.rss?.channel?.item || doc?.feed?.entry || doc?.['rdf:RDF']?.item || [];
        return raw.map((it) => toStory(it, feed)).filter(Boolean);
    } finally {
        clearTimeout(timer);
    }
}

/* ---------- grouping, ranking and balance ---------- */

// Words that say nothing about which story it is
const STOP = new Set(('the a an and or of to in on for with at by from as is are was were be been its it this that ' +
    'after over into amid about new says said will may can could up out than more most first india indian india’s ' +
    'rs crore crores cr per cent percent year years quarter fy25 fy26 fy27 q1 q2 q3 q4 report reports amp why how what ' +
    'his her their they you your top big set day week month today news latest update').split(' '));
const words = (title) => [...new Set((title.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [])
    .filter((w) => w.length > 2 && !STOP.has(w)))];
const GROUP_WINDOW_MS = 36 * 60 * 60 * 1000;

function similar(a, b) {
    let shared = 0;
    for (const w of a) if (b.includes(w)) shared++;
    const union = a.length + b.length - shared;
    const j = union ? shared / union : 0;
    return (shared >= 3 && j >= 0.4) || (shared >= 2 && j >= 0.6);
}

/**
 * The same news told by several publishers becomes one story with "also covered by"
 * links. `list` is newest first; the newest telling leads (and borrows a picture from
 * the others if it has none).
 */
export function groupStories(list) {
    const groups = [];
    for (const s of list) {
        const w = words(s.title);
        let home = null;
        for (let i = groups.length - 1; i >= 0; i--) {
            const g = groups[i];
            if (g.story.published - s.published > GROUP_WINDOW_MS) break;
            if (similar(g.words, w)) { home = g; break; }
        }
        if (home && home.story.link !== s.link) home.also.push(s);
        else if (!home) groups.push({ story: s, words: w, also: [] });
    }
    return groups.map(({ story, also }) => {
        if (!also.length) return story;
        const others = also.filter((a) => a.source !== story.source);
        return {
            ...story,
            image: story.image || also.find((a) => a.image)?.image || null,
            summary: story.summary || also.find((a) => a.summary)?.summary || '',
            topics: [...new Set([...story.topics, ...also.flatMap((a) => a.topics)])],
            also: others
                .filter((a, i) => others.findIndex((b) => b.source === a.source) === i) // one link per publisher
                .slice(0, 6)
                .map((a) => ({ source: a.source, link: a.link })),
        };
    });
}

/**
 * Keeps one publisher from taking over the page: at most `cap` of any publisher in
 * any run of `window` stories. Held-back stories go in as soon as there is room.
 * With `topicCap`, also no more than that many of one topic in the run (All news).
 */
const mainTopic = (s) => (s.topics.includes('campaigns') || s.topics.includes('brands') ? 'brands' : s.topics[0]);
function balance(list, cap = 3, window = 12, topicCap = Infinity) {
    const out = [], waiting = [];
    const fits = (s) => {
        let n = 0, t = 0;
        const topic = mainTopic(s);
        for (let i = Math.max(0, out.length - window + 1); i < out.length; i++) {
            if (out[i].source === s.source) n++;
            if (mainTopic(out[i]) === topic) t++;
        }
        return n < cap && t < topicCap;
    };
    const flush = () => {
        for (let i = 0; i < waiting.length; i++) {
            if (fits(waiting[i])) { out.push(waiting.splice(i, 1)[0]); i = -1; }
        }
    };
    for (const s of list) {
        flush();
        if (fits(s)) out.push(s); else waiting.push(s);
    }
    flush();
    return out.concat(waiting);
}

// "All news": newest first, with brand and campaign stories lifted a few hours
const boost = (s) => Math.max(0, ...s.topics.map((t) => BOOST_HOURS[t] || 0)) * 3600000;

function rebuild() {
    const cutoff = Date.now() - KEEP_MS;
    for (const [id, s] of state.items) if (s.published < cutoff) state.items.delete(id);
    // Campaigns & Ads: picked out of every feed by headline
    for (const s of state.items.values()) {
        if (!s.topics.includes('campaigns') && CAMPAIGN_SIGNAL.test(s.title) && !NOT_CAMPAIGN.test(s.title)) s.topics.push('campaigns');
    }
    state.sorted = [...state.items.values()].sort((a, b) => b.published - a.published).slice(0, MAX_ITEMS);
    if (state.sorted.length < state.items.size) state.items = new Map(state.sorted.map((s) => [s.id, s]));

    // What each tab shows: duplicates grouped, publishers balanced
    const grouped = groupStories(state.sorted);
    // brands lead, but at most 6 in any 12, so startups, companies and real estate keep a place
    state.views = { all: balance([...grouped].sort((a, b) => (b.published + boost(b)) - (a.published + boost(a))), 3, 12, 6) };
    for (const t of TOPICS) {
        if (t.id !== 'all' && t.id !== 'launches') state.views[t.id] = balance(grouped.filter((s) => s.topics.includes(t.id)));
    }

    // What's in the news over the last 3 days, for the quick-search chips
    const recent = state.sorted.filter((s) => s.published > Date.now() - 3 * 24 * 60 * 60 * 1000);
    state.trending = TRENDING_CANDIDATES
        .map((name) => {
            const re = termRegex(name);
            return { name, count: recent.filter((s) => re.test(s.title)).length };
        })
        .filter((t) => t.count > 0)
        .sort((a, b) => b.count - a.count)
        .slice(0, 8)
        .map((t) => t.name);

    collectTrackers(state.sorted);
    snapshotWeeks();
}

async function refreshNow() {
    const results = await Promise.allSettled(FEEDS.map(fetchFeed));
    const byTitle = new Map([...state.items.values()].map((s) => [titleKey(s.title), s]));
    let ok = 0;
    results.forEach((r) => {
        if (r.status !== 'fulfilled') return;
        ok++;
        for (const story of r.value) {
            const existing = state.items.get(story.id) || byTitle.get(titleKey(story.title));
            if (existing) {
                // Same story from another feed: remember the extra topic, fill gaps
                for (const t of story.topics) if (!existing.topics.includes(t)) existing.topics.push(t);
                if (!existing.image && story.image) existing.image = story.image;
                if (!existing.summary && story.summary) existing.summary = story.summary;
                continue;
            }
            state.items.set(story.id, story);
            byTitle.set(titleKey(story.title), story);
        }
    });
    state.feedsOk = ok;
    rebuild();
    if (ok > 0) {
        state.updatedAt = Date.now();
        saveToDisk();
    }
}

function saveToDisk() {
    const launches = state.launches || { at: 0, items: [] };
    fs.writeFile(CACHE_FILE, JSON.stringify({
        updatedAt: state.updatedAt,
        items: state.sorted,
        launches: { at: launches.at, items: launches.items },
    })).catch(() => {});
    saveTrackers();
}

async function loadFromDisk() {
    if (state.loaded) return;
    state.loaded = true;
    await loadTrackers();
    try {
        const saved = JSON.parse(await fs.readFile(CACHE_FILE, 'utf8'));
        for (const s of saved.items || []) state.items.set(s.id, s);
        state.updatedAt = saved.updatedAt || 0;
        if (saved.launches?.items) state.launches = { at: saved.launches.at || 0, items: saved.launches.items, refreshing: null };
        rebuild();
    } catch { /* first run: nothing saved yet */ }
}

function refresh() {
    if (!state.refreshing) {
        state.refreshing = refreshNow().catch(() => {}).finally(() => { state.refreshing = null; });
    }
    return state.refreshing;
}

async function ensureFresh() {
    await loadFromDisk();
    // Keep collecting in the background while the server runs, so the 14-day archive
    // fills up even when nobody is reading
    if (!state.timer) {
        state.timer = setInterval(refresh, REFRESH_MS);
        state.timer.unref?.();
    }
    if (Date.now() - state.updatedAt > REFRESH_MS) {
        const pending = refresh();
        if (!state.sorted.length) await pending; // nothing to show yet: wait for the first batch
    }
    // ambassador and mandate news from all over (Google News), every 30 minutes
    if (Date.now() - state.trackers.at > TRACKER_REFRESH_MS) refreshTrackers();
}

/* ---------- search ---------- */

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Matches at the start of a word, so "tata" finds "Tata Motors" but not "data"
function termRegex(term) {
    return new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRe(term)}`, 'iu');
}

export function normaliseQuery(q) {
    return (q || '').replace(/\s+/g, ' ').trim().slice(0, 80);
}

/* ---------- live search (Google News) ---------- */

/*
 * A search also asks Google News for the latest coverage of the name across every
 * publisher, so brands our feeds don't cover still get results. Each answer is kept for
 * 10 minutes per search (so popular searches ask Google once), and merged with the
 * matching stories from our own feeds, which have pictures and summaries.
 * Google results are credited "via Google News", as Google asks.
 */
const LIVE_TTL_MS = 10 * 60 * 1000;
const LIVE_FAIL_RETRY_MS = 60 * 1000;
const LIVE_MAX_QUERIES = 200;
const live = state.live || (state.live = new Map()); // query -> { at, ok, items, pending }

async function fetchGoogleNews(query, days) {
    const q = days ? `${query} when:${days}d` : query;
    const url = `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=en-IN&gl=IN&ceid=IN:en`;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
    try {
        const res = await fetch(url, { signal: ctrl.signal, headers: { 'User-Agent': USER_AGENT }, cache: 'no-store' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const doc = parser.parse(await res.text());
        return (doc?.rss?.channel?.item || []).map((item) => {
            let source = stripHtml(text(item.source)) || 'News';
            // a few publishers have no name in Google's data, only their address
            if (isHttp(source)) { try { source = new URL(source).hostname.replace(/^www\./, ''); } catch { /* keep */ } }
            let title = stripHtml(text(item.title));
            // Google adds " - Publisher" to every headline
            if (title.endsWith(` - ${source}`)) title = title.slice(0, -(source.length + 3));
            const link = text(item.link?.[0]);
            const published = Date.parse(text(item.pubDate));
            if (!title || !isHttp(link) || Number.isNaN(published)) return null;
            return {
                id: crypto.createHash('sha1').update(link).digest('hex').slice(0, 16),
                title: clip(title, 220),
                link,
                summary: '',
                image: null,
                source,
                topics: [],
                published: Math.min(published, Date.now()),
                via: 'Google News',
            };
        }).filter(Boolean);
    } finally {
        clearTimeout(timer);
    }
}

async function searchLive(query) {
    const key = query.toLowerCase();
    const hit = live.get(key);
    if (hit?.pending) return hit.pending;
    if (hit && Date.now() - hit.at < (hit.ok ? LIVE_TTL_MS : LIVE_FAIL_RETRY_MS)) return hit;

    // Google matches loosely ("Prestige Group" also finds national "prestige"), so ask for
    // a multi-word name as an exact phrase, and keep only stories whose headline names it
    const terms = query.split(' ').filter(Boolean).map(termRegex);
    const asked = query.includes(' ') ? `"${query}"` : query;
    // Trading sites list their live share-price pages as "news"; those aren't stories
    const notNews = /option chain|share price( today| live| -\s*live)|stock price (&|and) chart|stock price today/i;
    const relevant = (list) => list.filter((s) => terms.every((re) => re.test(s.title)) && !notNews.test(s.title));

    const pending = (async () => {
        let items = relevant(await fetchGoogleNews(asked, 14));
        // Little recent coverage: widen to any date so the page still shows the latest there is
        if (items.length < 5) {
            const older = relevant(await fetchGoogleNews(asked, null).catch(() => []));
            const seen = new Set(items.map((s) => s.id));
            items = items.concat(older.filter((s) => !seen.has(s.id)));
        }
        return { at: Date.now(), ok: true, items };
    })()
        .catch(() => ({ at: Date.now(), ok: false, items: hit?.items || [] }))
        .then((result) => {
            live.delete(key);
            live.set(key, result);
            // forget the oldest searches beyond the limit
            while (live.size > LIVE_MAX_QUERIES) live.delete(live.keys().next().value);
            return result;
        });

    live.set(key, { ...(hit || {}), pending });
    return pending;
}

/* ---------- newly launched Indian startups ---------- */

/*
 * Early-stage launch news: new startups, pre-seed / seed / angel rounds, companies
 * coming out of stealth. Collected every 30 minutes from Google News searches
 * (LAUNCH_QUERIES) plus our own startup feeds, then filtered hard, because those
 * searches also return VC funds launching, later-stage rounds and listicles.
 */
const LAUNCH_REFRESH_MS = 30 * 60 * 1000;
const LAUNCH_SIGNAL = /\b(pre-seed|seed (round|funding|capital)|angel (round|funding|investment)|out of stealth|emerges? from stealth|stealth mode|new startup|launch(es|ed)?|unveils?|debuts?|rolls out|introduces|founded|co-founded|bootstrapped)\b/i;
// Must be about a startup (not a big company launching a product)
const STARTUP_WORD = /\b(start-?ups?|founders?|co-founders?|founded by|d2c|stealth|pre-seed|seed|angel)\b/i;
const NOT_A_LAUNCH = new RegExp([
    // money managers launching funds, programmes and events are not startups
    '\\b(fund\\s*(i|ii|iii|iv|v)?\\b|fund of funds|corpus|accelerator|incubator|programme|program|initiative|scheme|summit|conclave|hackathon|award)',
    // later-stage companies
    '\\bseries\\s*[b-z]\\b|\\bipo\\b|\\bunicorn\\b|\\blisting\\b|\\bshares?\\b',
    // round-ups and opinion
    '\\btop\\s*\\d+|\\blist of\\b|\\bhow to\\b|\\bwhat it takes\\b|\\bweekly\\b|\\bfunding galore\\b|\\bthis week\\b',
    // investors and support programmes, not startups
    '\\b(investment firm|venture partners|ventures? capital|vc firm|family office)\\b|\\bto (boost|support|help)\\b',
    // clearly not Indian
    '[€£]|\\b(saudi|uae|dubai|uk|british|us-based|american|singapore|australian|sydney|european|europe|french|german|japan\'?s?|japanese|korean|chinese|israeli|canadian|african|nigerian|kenyan|egyptian|london|berlin|paris)\\b',
].join('|'), 'i');

// Google's results come from everywhere, so they must also show they are Indian:
// an Indian place, rupees, or an Indian publication
const INDIAN_SIGNAL = /\b(india|indian|bharat|rs\.?|inr|crores?|cr|lakhs?|bengaluru|bangalore|mumbai|delhi|chennai|hyderabad|pune|kolkata|gurugram|gurgaon|noida|ahmedabad|jaipur|kochi|kerala|karnataka|tamil nadu|maharashtra|gujarat|punjab|ludhiana|assam|nagaland|odisha|bihar|iit|iim)\b|₹/i;
const INDIAN_SOURCE = /india|indian|entrackr|inc42|yourstory|economic times|^et\b|business standard|mint|moneycontrol|cnbc|tribune|hindustan|times of india|ndtv|deccan|the hindu|businessline|financial express|^bw\b|techgig|techgraph|startup times|vccircle|medianama|news18|firstpost|outlook|zee|the print|scroll|hub news|startupstory|indianweb2/i;

export function isLaunchStory(story) {
    const t = story.title;
    if (!LAUNCH_SIGNAL.test(t) || !STARTUP_WORD.test(t) || NOT_A_LAUNCH.test(t)) return false;
    return !story.via || INDIAN_SIGNAL.test(t) || INDIAN_SOURCE.test(story.source);
}

if (!state.launches) state.launches = { at: 0, items: [], refreshing: null };

async function refreshLaunchesNow() {
    const results = await Promise.allSettled(LAUNCH_QUERIES.map((q) => fetchGoogleNews(q, 7)));
    if (!results.some((r) => r.status === 'fulfilled')) return;
    const byTitle = new Map(state.launches.items.map((s) => [titleKey(s.title), s]));
    for (const r of results) {
        if (r.status !== 'fulfilled') continue;
        for (const s of r.value) {
            if (!isLaunchStory(s) || byTitle.has(titleKey(s.title))) continue;
            byTitle.set(titleKey(s.title), { ...s, topics: ['launches'] });
        }
    }
    const cutoff = Date.now() - KEEP_MS;
    state.launches.items = [...byTitle.values()].filter((s) => s.published > cutoff).sort((a, b) => b.published - a.published).slice(0, 400);
    state.launches.at = Date.now();
    saveToDisk();
}

function refreshLaunches() {
    const L = state.launches;
    if (!L.refreshing) L.refreshing = refreshLaunchesNow().catch(() => {}).finally(() => { L.refreshing = null; });
    return L.refreshing;
}

// The same raise is usually covered by several outlets ("SUK-M raises pre-seed…" four
// times). Two headlines are the same story when they share the startup's name: a
// distinctive word like "SUK-M" or "OSSO", or two less distinctive ones.
const COMMON = new Set(('startup startups indian india raises raised secures bags gets seed pre-seed preseed round funding ' +
    'crore cr rs inr million mn led by the and for with from in to of a an its new launches launched unveils ai ' +
    'tech technologies platform extended angel stealth govt government university').split(' '));
const nameTokens = (title) => (title.match(/[\p{L}\p{N}][\p{L}\p{N}.-]*/gu) || [])
    .filter((w) => /\p{Lu}/u.test(w) && w.length >= 3 && !COMMON.has(w.toLowerCase()));
function sameStory(a, b) {
    const shared = a.filter((w) => b.includes(w));
    return shared.some((w) => /^[\p{Lu}\p{N}-]+$/u.test(w) || /[-\d]/.test(w)) || shared.length >= 2;
}

// The startup's name: the words just before the action ("SUK-M raises…",
// "Orthopaedic Startup OSSO Raises…" -> "OSSO"). Null when the headline has no clear name.
const ACTION = /\s(raises?|raised|secures?|bags?|gets?|launch(es|ed)?|unveils?|debuts?|emerges?|rolls out|closes|lands|nets|picks up)\b/i;
function startupName(title) {
    const m = title.match(ACTION);
    if (!m) return null;
    let subject = title.slice(0, m.index).replace(/^.*?:\s*/, '').replace(/\s+(has|have|had)$/i, '').trim();
    const after = subject.split(/\bstart-?ups?\b/i);
    subject = after[after.length - 1].trim();
    const words = subject.split(/\s+/).filter(Boolean);
    if (!words.length || !/^[\p{Lu}\p{N}]/u.test(words[0]) || /^\d/.test(words[0])) return null;
    return words.slice(0, words.length > 3 ? 2 : 3).join(' ');
}

// Launch stories from our own feeds (with pictures) plus Google's, newest first,
// one per startup
function launchList() {
    const ours = state.sorted
        .filter((s) => s.topics.includes('startups') && isLaunchStory(s))
        .map((s) => ({ ...s, topics: ['launches', ...s.topics] }));
    const titles = new Set(ours.map((s) => titleKey(s.title)));
    const theirs = state.launches.items.filter((s) => isLaunchStory(s) && !titles.has(titleKey(s.title)));
    // ours first so a story with a picture wins over the same story from Google
    const kept = [];
    for (const s of ours.concat(theirs.sort((a, b) => b.published - a.published))) {
        const tokens = nameTokens(s.title);
        if (kept.some((k) => sameStory(k.tokens, tokens))) continue;
        kept.push({ s, tokens });
    }
    // the startup's name (first distinctive word), for the monogram on its card
    const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };
    return kept
        .map((k) => ({ ...k.s, source: isHttp(k.s.source) ? host(k.s.source) : k.s.source, startup: startupName(k.s.title) }))
        .sort((a, b) => b.published - a.published);
}

/* ---------- the answer for the page ---------- */

export async function getNews({ q = '', topic = 'all', limit = 24, offset = 0 } = {}) {
    const query = normaliseQuery(q);
    const topicOk = TOPICS.some((t) => t.id === topic) ? topic : 'all';
    // Searching: ask Google News at the same time as our own list is made ready
    const [, liveResult] = await Promise.all([ensureFresh(), query && topicOk !== 'launches' ? searchLive(query) : null]);

    // New startups: refresh every 30 minutes in the background (wait only the first time)
    if (Date.now() - state.launches.at > LAUNCH_REFRESH_MS) {
        const pending = refreshLaunches();
        if (!state.launches.items.length && (topicOk === 'launches' || (!query && topicOk === 'all'))) await pending;
    }
    const launches = launchList();

    let list;
    if (topicOk === 'launches') {
        // New Startups tab (searching inside it filters the launch stories)
        const terms = query ? query.split(' ').filter(Boolean).map(termRegex) : [];
        list = launches.filter((s) => terms.every((re) => re.test(`${s.title} ${s.summary} ${s.source}`)));
    } else if (!query) {
        list = state.views?.[topicOk] || (topicOk === 'all' ? state.sorted : state.sorted.filter((s) => s.topics.includes(topicOk)));
    } else {
        // Our own matching stories first in the merge (they have pictures and summaries),
        // then Google's, skipping any headline we already have
        const terms = query.split(' ').filter(Boolean).map(termRegex);
        const ours = state.sorted.filter((s) => terms.every((re) => re.test(`${s.title} ${s.summary} ${s.source}`)));
        const titles = new Set(ours.map((s) => titleKey(s.title)));
        const ids = new Set(ours.map((s) => s.id));
        const merged = ours.concat((liveResult?.items || []).filter((s) => {
            const k = titleKey(s.title);
            if (titles.has(k) || ids.has(s.id)) return false;
            titles.add(k);
            return true;
        }));
        // Topic tabs still apply (Google's results have no topic, so they show under All news)
        list = groupStories((topicOk === 'all' ? merged : merged.filter((s) => s.topics.includes(topicOk)))
            .sort((a, b) => b.published - a.published)); // latest first, same story grouped
    }

    return {
        query,
        topic: topicOk,
        total: list.length,
        offset,
        items: list.slice(offset, offset + limit),
        updatedAt: query && liveResult?.ok ? Math.max(state.updatedAt, liveResult.at) : state.updatedAt,
        live: query && topicOk !== 'launches' ? Boolean(liveResult?.ok) : null,
        // "Just launched" strip on the main view
        justLaunched: !query && topicOk === 'all' ? launches.slice(0, 10) : [],
        launchCount: launches.length,
        trending: state.trending,
        sources: [...new Set(FEEDS.map((f) => f.source))],
        archiveDays: Math.round(KEEP_MS / 86400000),
    };
}

/* ---------- brand ambassador and agency mandate trackers ---------- */

/*
 * Every story (our feeds, plus Google News searches every 30 minutes) is read for
 * "X signs Y as brand ambassador" and "agency bags mandate for brand" (lib/news/trackers.js).
 * Entries are kept for a year, far longer than the news itself, so the tables grow.
 */
const TRACKER_REFRESH_MS = 30 * 60 * 1000;
const TRACKER_KEEP_MS = 365 * 24 * 60 * 60 * 1000;
const TRACKER_MAX = 600;
const TRACKER_QUERIES = [
    '"brand ambassador" India',
    '"as brand ambassador" OR "as its brand ambassador" OR "as the face of"',
    '"creative mandate" OR "digital mandate" OR "media mandate" OR "PR mandate"',
    'agency "bags" mandate India',
];
// Marketing trade publications, which Google lists under their own names
const TRADE_SOURCE = /samosa|afaqs|exchange4media|bestmediainfo|campaign india|adgully|medianews4u|storyboard18|brandequity|indiantelevision|marketing mind|passionate in marketing|impact|adageindia/i;

function collectTrackers(list, fromGoogle = false) {
    const T = state.trackers;
    for (const s of list) {
        if (T.seen.has(s.id)) continue;
        T.seen.add(s.id);
        // Google's results come from everywhere: keep Indian publications and trade press
        if (fromGoogle && !(INDIAN_SOURCE.test(s.source) || TRADE_SOURCE.test(s.source) || INDIAN_SIGNAL.test(s.title))) continue;
        const a = readAmbassador(s.title);
        if (a) addSighting(T.ambassadors, a, s, sameAmbassador);
        const m = readMandate(s.title);
        if (m) addSighting(T.mandates, m, s, sameMandate);
    }
    const cutoff = Date.now() - TRACKER_KEEP_MS;
    const tidy = (arr) => arr.filter((e) => e.date > cutoff).sort((a, b) => b.date - a.date).slice(0, TRACKER_MAX);
    T.ambassadors = tidy(T.ambassadors);
    T.mandates = tidy(T.mandates);
    if (T.seen.size > 50000) T.seen.clear(); // re-reading merges by link, so nothing doubles
}

async function refreshTrackersNow() {
    const results = await Promise.allSettled(TRACKER_QUERIES.map((q) => fetchGoogleNews(q, 14)));
    for (const r of results) if (r.status === 'fulfilled') collectTrackers(r.value, true);
    await Promise.all([refreshLeadStories().catch(() => {}), refreshOppStories().catch(() => {})]);
    state.trackers.at = Date.now();
    snapshotWeeks();
    saveTrackers();
}

function refreshTrackers() {
    const T = state.trackers;
    if (!T.refreshing) T.refreshing = refreshTrackersNow().catch(() => {}).finally(() => { T.refreshing = null; });
    return T.refreshing;
}

function saveTrackers() {
    const T = state.trackers;
    fs.writeFile(TRACKER_FILE, JSON.stringify({
        at: T.at,
        ambassadors: T.ambassadors,
        mandates: T.mandates,
        weeks: [...state.weeks.values()],
        leadStories: state.leadStories,
        oppStories: state.oppStories,
    })).catch(() => {});
}

async function loadTrackers() {
    try {
        const saved = JSON.parse(await fs.readFile(TRACKER_FILE, 'utf8'));
        // re-check saved entries against today's rules, so a tightened rule also cleans up
        state.trackers.ambassadors = (saved.ambassadors || []).filter((e) => e.sources?.some((s) => readAmbassador(s.title)));
        state.trackers.mandates = (saved.mandates || []).filter((e) => e.sources?.some((s) => readMandate(s.title)));
        state.trackers.at = saved.at || 0;
        for (const w of saved.weeks || []) state.weeks.set(w.id, w);
        state.leadStories = saved.leadStories || [];
        state.oppStories = (saved.oppStories || []).filter((s) => readOpportunity(s.title));
    } catch { /* first run */ }
}

/** All tracked ambassadors and mandates, newest first. */
export async function getTrackers() {
    await ensureFresh();
    if (!state.trackers.at) await refreshTrackers();
    const { ambassadors, mandates, at } = state.trackers;
    return { ambassadors, mandates, updatedAt: Math.max(at, state.updatedAt) };
}

/* ---------- "This week in brands" ---------- */

/*
 * One page per week (Monday to Sunday, India time): the week's top campaigns, new
 * brand ambassadors, agency wins, startup launches and biggest brand stories. Each
 * week is saved as it happens, so past weeks stay readable after their stories leave
 * the 14-day archive.
 */
const DAY = 24 * 60 * 60 * 1000;
const IST = 5.5 * 60 * 60 * 1000;
const WEEK_RE = /^(\d{4})-w(\d{2})$/;

const week1Monday = (year) => {
    const jan4 = new Date(Date.UTC(year, 0, 4));
    return Date.UTC(year, 0, 4 - ((jan4.getUTCDay() + 6) % 7));
};

/** "2026-w49" for the week a moment falls in (India time) */
export function weekId(ms = Date.now()) {
    const d = new Date(ms + IST);
    const day = (d.getUTCDay() + 6) % 7; // Monday = 0
    const thursday = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day + 3);
    const year = new Date(thursday).getUTCFullYear();
    const n = Math.floor((thursday - week1Monday(year)) / (7 * DAY)) + 1;
    return `${year}-w${String(n).padStart(2, '0')}`;
}

/** Start (Monday 00:00 India time) and end of a week, or null for a bad id */
export function weekRange(id) {
    const m = WEEK_RE.exec(id || '');
    if (!m) return null;
    const year = Number(m[1]), n = Number(m[2]);
    if (n < 1 || n > 53) return null;
    const start = week1Monday(year) + (n - 1) * 7 * DAY - IST;
    return { start, end: start + 7 * DAY };
}

const fmtDay = (ms, withYear) => new Date(ms).toLocaleDateString('en-IN', {
    day: 'numeric', month: 'short', ...(withYear && { year: 'numeric' }), timeZone: 'Asia/Kolkata',
});
/** "24 – 30 Nov 2026" */
export function weekLabel(id) {
    const r = weekRange(id);
    return r ? `${fmtDay(r.start)} – ${fmtDay(r.end - DAY, true)}` : '';
}

const slim = (s) => ({
    title: s.title, link: s.link, source: s.source, image: s.image || null, published: s.published,
    summary: s.summary ? clip(s.summary, 170) : '', ...(s.also?.length ? { also: s.also } : {}),
});
// coverage first (stories more outlets ran), then pictures, then newest
const rank = (a, b) => ((b.also?.length || 0) - (a.also?.length || 0)) || (Number(Boolean(b.image)) - Number(Boolean(a.image))) || (b.published - a.published);

function buildWeek(id) {
    const { start, end } = weekRange(id);
    const when = (x) => x.published ?? x.date;
    const inWeek = (x) => when(x) >= start && when(x) < end;
    const grouped = groupStories(state.sorted.filter(inWeek));
    const campaigns = grouped.filter((s) => s.topics.includes('campaigns'));
    return {
        id,
        start,
        end,
        built: Date.now(),
        counts: { stories: grouped.length, campaigns: campaigns.length },
        campaigns: [...campaigns].sort(rank).slice(0, 9).map(slim),
        brands: grouped.filter((s) => s.topics.includes('brands') && !s.topics.includes('campaigns')).sort(rank).slice(0, 6).map(slim),
        ambassadors: state.trackers.ambassadors.filter(inWeek),
        mandates: state.trackers.mandates.filter(inWeek),
        launches: launchList().filter(inWeek).slice(0, 8).map((s) => ({ ...slim(s), startup: s.startup })),
    };
}

// Save this week and last week while their stories are still in the archive
function snapshotWeeks() {
    if (!state.sorted.length) return;
    const oldest = state.sorted[state.sorted.length - 1].published;
    const now = weekId();
    const prev = weekId(Date.now() - 7 * DAY);
    for (const id of [now, prev]) {
        const r = weekRange(id);
        if (id === now || oldest <= r.start + DAY) state.weeks.set(id, buildWeek(id));
    }
    // keep two years of roundups
    const ids = [...state.weeks.keys()].sort().reverse();
    for (const id of ids.slice(104)) state.weeks.delete(id);
}

/** A week's roundup, or null when there is nothing saved for it */
export async function getWeek(id) {
    const r = weekRange(id);
    if (!r || r.start > Date.now()) return null;
    await ensureFresh();
    if (!state.trackers.at) await refreshTrackers();
    const current = weekId();
    if (id === current || id === weekId(Date.now() - 7 * DAY)) snapshotWeeks();
    const week = state.weeks.get(id) || null;
    return week && { ...week, label: weekLabel(id), current: id === current };
}

/** Every week with a roundup, newest first */
export async function listWeeks() {
    await ensureFresh();
    snapshotWeeks();
    const now = weekId();
    return [...state.weeks.keys()].sort().reverse().map((id) => ({ id, label: weekLabel(id), current: id === now }));
}

/** Small summary for the News page: counts, latest entries and this week's roundup */
export async function getExtras() {
    await ensureFresh();
    const T = state.trackers;
    const id = weekId();
    return {
        week: { id, label: weekLabel(id) },
        ambassadors: { count: T.ambassadors.length, latest: T.ambassadors.slice(0, 3).map((e) => ({ brand: e.brand, person: e.person })) },
        mandates: { count: T.mandates.length, latest: T.mandates.slice(0, 3).map((e) => ({ agency: e.agency, brand: e.brand })) },
    };
}

/* ---------- Lead Radar (staff only) ---------- */

/*
 * Companies showing signs they'll need a marketing or advertising agency (lib/news/leads.js),
 * from our feeds, the new-startup list, and Google News searches for marketing hires
 * and agency pitches (every 30 minutes, kept 30 days). Grouped by company and scored:
 * stronger and more recent signs, more of them, and South India first.
 */
const LEAD_KEEP_MS = 30 * 24 * 60 * 60 * 1000;
if (!state.leadStories) state.leadStories = [];

// a few at a time, so Google and the publishers aren't flooded
async function inBatches(list, size, fn) {
    const out = [];
    for (let i = 0; i < list.length; i += size) out.push(...await Promise.allSettled(list.slice(i, i + size).map(fn)));
    return out;
}

async function refreshLeadStories() {
    const [fromGoogle, fromFeeds] = await Promise.all([
        inBatches(LEAD_QUERIES, 4, (q) => fetchGoogleNews(q, 14)),
        inBatches(LEAD_FEEDS, 6, (feed) => fetchFeed(feed)),
    ]);
    const seen = new Set(state.leadStories.map((s) => s.link));
    const keep = (s, check) => {
        if (seen.has(s.link) || (check && !(INDIAN_SOURCE.test(s.source) || TRADE_SOURCE.test(s.source) || INDIAN_SIGNAL.test(s.title)))) return;
        if (!readLeadSignals(s.title).length) return;
        seen.add(s.link);
        state.leadStories.push({ title: s.title, link: s.link, source: s.source, published: s.published, via: s.via, summary: s.summary || '' });
    };
    // Google results: Indian publications and the trade press only
    for (const r of fromGoogle) if (r.status === 'fulfilled') for (const s of r.value) keep(s, true);
    for (const r of fromFeeds) if (r.status === 'fulfilled') for (const s of r.value) keep(s, false);
    const cutoff = Date.now() - LEAD_KEEP_MS;
    state.leadStories = state.leadStories.filter((s) => s.published > cutoff).slice(-4000);
    state.leadSourcesOk = { google: fromGoogle.filter((r) => r.status === 'fulfilled').length, feeds: fromFeeds.filter((r) => r.status === 'fulfilled').length, at: Date.now() };
}

const decay = (ms) => Math.max(0.3, 1 - (Date.now() - ms) / (21 * 24 * 60 * 60 * 1000));

/** Scored leads, best first. Staff only: call after checking the session. */
export async function getLeads() {
    await ensureFresh();
    if (!state.trackers.at) await refreshTrackers();
    const leads = new Map();
    const note = (type, company, s) => {
        const key = companyKey(company);
        if (!key) return;
        let lead = leads.get(key);
        if (!lead) leads.set(key, (lead = { key, names: {}, signals: [], south: false, topics: new Set(), cities: {}, states: {} }));
        lead.names[company] = (lead.names[company] || 0) + 1;
        if (!lead.signals.some((x) => x.link === s.link && x.type === type)) {
            lead.signals.push({ type, title: s.title, link: s.link, source: s.source, date: s.published, via: s.via || null });
        }
        if (SOUTH.test(`${s.title} ${s.summary || ''}`)) lead.south = true;
        // where it's happening: places in the story, else the city of a city news desk
        let where = placesIn(`${s.title} ${s.summary || ''}`);
        if (!where.cities.length && !where.states.length) where = placesIn(s.source);
        for (const c of where.cities) lead.cities[c.city] = (lead.cities[c.city] || 0) + 1;
        for (const st of where.states) lead.states[st] = (lead.states[st] || 0) + 1;
        for (const t of s.topics || []) lead.topics.add(t);
    };

    const cutoff = Date.now() - LEAD_KEEP_MS;
    const stories = [...state.sorted, ...state.leadStories].filter((s) => s.published > cutoff);
    for (const s of stories) for (const sig of readLeadSignals(s.title)) note(sig.type, sig.company, s);
    // new startups: a funding sign if the headline has one, otherwise "new startup"
    for (const s of launchList()) {
        const sigs = readLeadSignals(s.title);
        if (sigs.length) for (const sig of sigs) note(sig.type, sig.company, s);
        else if (okName(s.startup)) note('launch', s.startup, s);
    }

    // the same company under a longer name ("Sula" and "Sula Vineyards"): join them
    const keys = [...leads.keys()].sort((a, b) => a.length - b.length);
    for (const short of keys) {
        if (short.length < 4 || !leads.has(short)) continue;
        for (const long of keys) {
            if (long === short || !long.startsWith(short) || !leads.has(long)) continue;
            const a = leads.get(short), b = leads.get(long);
            for (const [n, c] of Object.entries(b.names)) a.names[n] = (a.names[n] || 0) + c;
            for (const sig of b.signals) if (!a.signals.some((x) => x.link === sig.link && x.type === sig.type)) a.signals.push(sig);
            a.south = a.south || b.south;
            for (const [k, v] of Object.entries(b.cities)) a.cities[k] = (a.cities[k] || 0) + v;
            for (const [k, v] of Object.entries(b.states)) a.states[k] = (a.states[k] || 0) + v;
            for (const t of b.topics) a.topics.add(t);
            leads.delete(long);
        }
    }

    return [...leads.values()].map((lead) => {
        // the strongest, most recent instance of each kind of sign
        const best = {};
        for (const sig of lead.signals) {
            const v = SIGNALS[sig.type].weight * decay(sig.date);
            if (!best[sig.type] || v > best[sig.type]) best[sig.type] = v;
        }
        const extra = Math.min(2, (lead.signals.length - Object.keys(best).length) * 0.5);
        const southPts = lead.south ? 2 : 0;
        const score = Object.values(best).reduce((a, b) => a + b, 0) + extra + southPts;
        const r1 = (n) => Math.round(n * 10) / 10;
        const name = Object.entries(lead.names).sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)[0][0];
        const signals = lead.signals.sort((a, b) => b.date - a.date);
        const ranked = (o) => Object.entries(o).sort((x, y) => y[1] - x[1]).map(([k]) => k);
        const states = ranked(lead.states);
        if (states.some((st) => SOUTH_STATES.has(st))) lead.south = true;
        return {
            key: lead.key,
            company: name,
            score: r1(score),
            // what the score is made of, so staff can see why a lead is hot
            why: {
                parts: Object.entries(best).map(([type, pts]) => ({ type, pts: r1(pts) })).sort((a, b) => b.pts - a.pts),
                extra: r1(extra),
                south: southPts,
            },
            // a fresh pitch, or a new CMO in South India, is hot; any one fresh sign is warm
            level: score >= 5 ? 'hot' : score >= 2.8 ? 'warm' : 'watch',
            south: lead.south,
            cities: ranked(lead.cities),
            states,
            types: Object.keys(best).sort((a, b) => SIGNALS[b].weight - SIGNALS[a].weight),
            latest: signals[0].date,
            signals: signals.slice(0, 8),
            topics: [...lead.topics],
        };
    }).sort((a, b) => b.score - a.score || b.latest - a.latest);
}

/* ---------- Opportunities (staff only) ---------- */

/*
 * Open briefs and tenders, event sponsors, events coming up and openings
 * (lib/news/opportunities.js), from Google News searches and event-industry news,
 * every 30 minutes with the lead sources; kept 45 days, since events are announced early.
 */
const OPP_KEEP_MS = 45 * 24 * 60 * 60 * 1000;
if (!state.oppStories) state.oppStories = [];

async function refreshOppStories() {
    const [fromGoogle, fromFeeds] = await Promise.all([
        inBatches(OPP_QUERIES, 4, (q) => fetchGoogleNews(q, 21)),
        inBatches(OPP_FEEDS, 4, (feed) => fetchFeed(feed)),
    ]);
    const seen = new Set(state.oppStories.map((s) => s.link));
    for (const r of [...fromGoogle, ...fromFeeds]) {
        if (r.status !== 'fulfilled') continue;
        for (const s of r.value) {
            if (seen.has(s.link) || !readOpportunity(s.title)) continue;
            seen.add(s.link);
            state.oppStories.push({ title: s.title, link: s.link, source: s.source, published: s.published, via: s.via, summary: s.summary || '' });
        }
    }
    const cutoff = Date.now() - OPP_KEEP_MS;
    state.oppStories = state.oppStories.filter((s) => s.published > cutoff).slice(-3000);
    state.oppSourcesOk = { google: fromGoogle.filter((r) => r.status === 'fulfilled').length, feeds: fromFeeds.filter((r) => r.status === 'fulfilled').length, at: Date.now() };
}

/** Opportunities found in the news, best first. Staff only: call after checking the session. */
export async function getOpportunities() {
    await ensureFresh();
    if (!state.trackers.at) await refreshTrackers();
    // never collected yet (first run after an update): collect now rather than in 30 minutes
    if (!state.oppSourcesOk && !state.oppStories.length) {
        state.oppFirst ||= refreshOppStories().then(saveTrackers).catch(() => {});
        await state.oppFirst;
    }
    const cutoff = Date.now() - OPP_KEEP_MS;
    // our own feeds and the lead sources (city news desks) carry some too
    const seen = new Set();
    const stories = [...state.oppStories, ...state.leadStories, ...state.sorted].filter((s) => {
        if (s.published <= cutoff || seen.has(s.link)) return false;
        seen.add(s.link);
        return true;
    });
    return groupOpportunities(stories);
}

/* ---------- always collecting ---------- */

/**
 * Starts collecting news and leads as soon as the server starts (called from
 * instrumentation.js), and keeps going whether or not anyone visits: feeds every
 * 10 minutes; lead sources, trackers and the new-startup list every 30 minutes.
 */
export function startCollecting() {
    if (state.collector) return;
    const tick = () => {
        ensureFresh().catch((err) => console.warn('[news] background refresh failed:', err?.message || err));
        if (Date.now() - state.launches.at > LAUNCH_REFRESH_MS) refreshLaunches();
    };
    state.collector = setInterval(tick, 5 * 60 * 1000);
    state.collector.unref?.();
    // shortly after start, once the server is serving pages
    setTimeout(tick, 15 * 1000).unref?.();
    console.info('[news] collecting news and leads in the background');
}
