/*
 * The Opportunities list (staff only): what the news turned up (lib/news/opportunities.js)
 * plus links staff add themselves, such as a tender found on a government portal or
 * an event page. Server only.
 *
 * Status, owner, follow-up and notes use the same shared list as the Lead Radar
 * (lib/staff/pipeline.js); opportunity keys start with "opp" so they never clash
 * with a company's key. Opportunities someone is working on stay listed after they
 * drop out of the news.
 */
import crypto from 'crypto';
import { getOpportunities } from '@/lib/news/store';
import { KINDS } from '@/lib/news/opportunities';
import { placesIn, SOUTH_STATES } from '@/lib/news/places';
import { getPipeline, kvPrefix, kvSet, kvGet } from './pipeline';

const PREFIX = 'opp:added:';
const MAX_TITLE = 160;
const MAX_ORG = 100;
const DAY = 24 * 60 * 60 * 1000;

export const okOppKey = (k) => typeof k === 'string' && /^opp[a-z0-9]{6,40}$/.test(k);
const clip = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

function shapeAdded(a) {
    const where = placesIn(`${a.title} ${a.place || ''}`);
    const date = a.date ? { start: a.date, end: a.dateEnd || a.date } : null;
    let host = '';
    try { host = new URL(a.url).hostname.replace(/^www\./, ''); } catch { /* kept as is */ }
    return {
        key: a.key,
        kind: a.kind,
        name: a.title,
        org: a.org || null,
        upcoming: !date || date.end >= Date.now() - DAY / 2,
        seeking: false,
        date,
        south: where.states.some((s) => SOUTH_STATES.has(s)),
        cities: where.cities.map((c) => c.city),
        states: where.states,
        latest: a.addedAt,
        // added by a person, so it is worth more than a headline
        score: KINDS[a.kind].weight + 3,
        sources: [{ title: a.title, link: a.url, source: host || 'Link', date: a.addedAt, via: null }],
        added: { by: a.addedBy, name: a.addedByName, at: a.addedAt },
    };
}

async function addedList() {
    const rows = await kvPrefix(PREFIX).catch(() => []);
    const out = [];
    for (const [, v] of rows) {
        try {
            const a = JSON.parse(v);
            if (a && !a.removed && KINDS[a.kind]) out.push(shapeAdded(a));
        } catch { /* skip a broken entry */ }
    }
    return out;
}

/** Everything for the Opportunities page: the list, best first, and the shared pipeline */
export async function getOppRadar() {
    const [found, added, pipeline] = await Promise.all([getOpportunities().catch(() => []), addedList(), getPipeline()]);
    const list = [...added, ...found];
    const seen = new Set(list.map((o) => o.key));
    // being worked on but no longer in the news (an event that has passed, say)
    const kept = Object.values(pipeline.states)
        .filter((s) => s.key.startsWith('opp') && !seen.has(s.key) && (s.status !== 'new' || s.owner || pipeline.notes[s.key]?.length))
        .map((s) => ({ key: s.key, kind: 'event', name: s.company, org: null, upcoming: false, date: null, south: false, cities: [], states: [], latest: s.updatedAt, score: 0, sources: [], quiet: true }));
    return { opportunities: [...list, ...kept], pipeline };
}

/** A staff member adds a link: { url, title, kind, org?, place?, date?, dateEnd? } */
export async function addOpportunity(user, body) {
    let url;
    try { url = new URL(String(body.url || '').trim()); } catch { throw new Error('bad_url'); }
    if (!/^https?:$/.test(url.protocol)) throw new Error('bad_url');
    const title = clip(body.title, MAX_TITLE);
    if (title.length < 4) throw new Error('bad_title');
    if (!KINDS[body.kind]) throw new Error('bad_kind');
    const num = (v) => (v == null || v === '' ? null : Number(v));
    const date = num(body.date), dateEnd = num(body.dateEnd);
    if ((date != null && !Number.isFinite(date)) || (dateEnd != null && (!Number.isFinite(dateEnd) || (date && dateEnd < date)))) throw new Error('bad_date');
    const key = `oppm${crypto.createHash('sha1').update(url.href).digest('hex').slice(0, 14)}`;
    if (await kvGet(PREFIX + key).then((v) => v && !JSON.parse(v).removed).catch(() => false)) throw new Error('exists');
    const entry = {
        key, kind: body.kind, url: url.href, title, org: clip(body.org, MAX_ORG) || null, place: clip(body.place, 60) || null,
        date, dateEnd, addedBy: user.email.toLowerCase(), addedByName: user.name, addedAt: Date.now(),
    };
    await kvSet(PREFIX + key, JSON.stringify(entry));
    return shapeAdded(entry);
}

/** Take a link someone added off the list */
export async function removeOpportunity(user, key) {
    if (!okOppKey(key)) throw new Error('bad_key');
    const v = await kvGet(PREFIX + key);
    if (!v) throw new Error('bad_key');
    await kvSet(PREFIX + key, JSON.stringify({ key, removed: true, by: user.email.toLowerCase(), at: Date.now() }));
}
