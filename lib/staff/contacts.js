/*
 * Contact details for Lead Radar companies, fetched and saved for all staff. Server only.
 *
 * Free, automatic (in the background for hot and warm leads):
 *   - the company's web address: Hunter's Domain Finder (free), else common addresses
 *     (company.co.in, .in, .com…) kept only if the page is that Indian company
 *   - Apollo people search (no credits): the marketing heads, brand managers and
 *     founders at that address, with their titles (surnames are hidden until revealed)
 *   - the company's own website: home and contact pages, for public emails and phones
 *
 * Uses credits, only when someone clicks:
 *   - "Get contacts now" / "Refresh": Apollo company details (1 credit: office phone,
 *     address, size, industry, LinkedIn) and Hunter's email list for the company
 *     (1 Hunter search: named people with work emails and roles)
 *   - "Get email" on a person: Apollo reveals their full name, work email and LinkedIn
 *     (1 credit; no credit if nothing is found)
 *
 * Everything is saved for everyone, so nobody pays twice for the same thing.
 * Settings: APOLLO_API_KEY, HUNTER_API_KEY, CONTACT_SEARCHES_PER_HOUR (default 60).
 */
import { kvGet, kvSet, kvPrefix } from './pipeline';
import { stateName, stateOfCity } from '@/lib/news/places';
import { guessDomain, websiteContacts, indianPhone, pretty } from './website';

const APOLLO = 'https://api.apollo.io/api/v1';
const HUNTER = 'https://api.hunter.io/v2';
const STALE_MS = 30 * 24 * 60 * 60 * 1000;

const TITLES = ['chief marketing officer', 'cmo', 'head of marketing', 'marketing head', 'vp marketing', 'marketing director', 'director of marketing',
    'head of brand', 'brand head', 'brand manager', 'chief growth officer', 'head of growth', 'marketing manager', 'head of communications',
    'founder', 'co-founder', 'ceo', 'managing director', 'chief business officer'];

const g = globalThis.__bbContacts || (globalThis.__bbContacts = { queue: [], running: false, hour: 0, used: 0, inFlight: new Map() });
g.failed ||= {}; // leadKey -> { message, at } for background lookups that went wrong
g.current ??= null;

export const apolloReady = () => Boolean(process.env.APOLLO_API_KEY);
export const hunterReady = () => Boolean(process.env.HUNTER_API_KEY);
/** Which services are connected, for the page */
export const providers = () => ({ apollo: apolloReady(), hunter: hunterReady() });

class ApiError extends Error {
    constructor(service, status, code, message) { super(`${service} ${status}${code ? ` ${code}` : ''}${message ? `: ${message}` : ''}`); this.service = service; this.status = status; this.code = code; }
}

/* ---------- Apollo ---------- */

// Apollo takes its options in the address, with [] after list names
function apolloQuery(params) {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
        if (v == null) continue;
        if (Array.isArray(v)) for (const x of v) q.append(`${k}[]`, x);
        else q.set(k, String(v));
    }
    return q.toString();
}

async function apollo(path, { method = 'POST', params = {} } = {}) {
    const res = await fetch(`${APOLLO}${path}?${apolloQuery(params)}`, {
        method,
        headers: { 'x-api-key': process.env.APOLLO_API_KEY, 'content-type': 'application/json', accept: 'application/json', 'cache-control': 'no-cache' },
        cache: 'no-store',
        signal: AbortSignal.timeout(20000),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new ApiError('Apollo', res.status, data?.error_details?.code, data?.error_details?.message || data?.error || data?.message);
    return data;
}

async function apolloPeople(domain) {
    const data = await apollo('/mixed_people/api_search', {
        params: { q_organization_domains_list: [domain], person_titles: TITLES, include_similar_titles: true, per_page: 15, page: 1 },
    });
    return (data?.people || []).map((p) => ({
        id: String(p.id),
        name: [p.first_name, p.last_name_obfuscated].filter(Boolean).join(' '),
        title: p.title || '',
        source: 'Apollo',
        canReveal: Boolean(p.has_email),
        hasPhone: p.has_direct_phone === 'Yes',
    }));
}

const orgDetails = (o) => o && {
    name: o.name || null,
    domain: o.primary_domain || null,
    website: o.website_url || null,
    linkedin: o.linkedin_url || null,
    phone: o.primary_phone?.sanitized_number || o.primary_phone?.number || o.phone || null,
    address: o.raw_address || null,
    city: o.city || null,
    state: stateName(o.state) || stateOfCity(o.city) || null,
    industry: o.industry || null,
    employees: o.estimated_num_employees || null,
    founded: o.founded_year || null,
    description: o.short_description ? String(o.short_description).slice(0, 400) : null,
};

// 1 credit: finds the company by name (used only when nothing free found its address)
async function apolloFindCompany(company) {
    const data = await apollo('/mixed_companies/search', { params: { q_organization_name: company, per_page: 5, page: 1 } });
    const orgs = data?.organizations || [];
    const n = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    return orgDetails(orgs.find((o) => n(o.name).startsWith(n(company)) || n(company).startsWith(n(o.name))) || null);
}

// 1 credit: the company's office phone, address, size and industry
async function apolloCompany(domain) {
    const data = await apollo('/organizations/enrich', { method: 'GET', params: { domain } });
    return orgDetails(data?.organization);
}

/* ---------- Hunter ---------- */

async function hunter(path, params) {
    const q = new URLSearchParams({ ...params, api_key: process.env.HUNTER_API_KEY });
    const res = await fetch(`${HUNTER}${path}?${q}`, { cache: 'no-store', signal: AbortSignal.timeout(20000), headers: { accept: 'application/json' } });
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new ApiError('Hunter', res.status, data?.errors?.[0]?.id, data?.errors?.[0]?.details);
    return data?.data;
}

// free: a company's web address from its name
async function hunterDomain(company) {
    try {
        const data = await hunter('/domain-finder', { company, limit: 3 });
        const list = Array.isArray(data) ? data : data ? [data] : [];
        return list[0]?.domain || null;
    } catch { return null; }
}

// 1 search: the people and addresses Hunter knows at a domain (free plan: up to 10)
async function hunterEmails(domain) {
    const data = await hunter('/domain-search', { domain, limit: 10 });
    const emails = data?.emails || [];
    const people = emails.filter((e) => e.type === 'personal' && (e.first_name || e.last_name)).map((e) => ({
        id: `h:${e.value}`,
        name: [e.first_name, e.last_name].filter(Boolean).join(' '),
        title: e.position || e.department || '',
        source: 'Hunter',
        linkedin: e.linkedin || null,
        revealed: {
            emails: [{ email: e.value, type: 'work', grade: e.confidence ? `${e.confidence}% sure` : '' }],
            phones: e.phone_number && indianPhone(e.phone_number) ? [{ number: pretty(e.phone_number), type: '' }] : [],
            at: Date.now(), by: 'Hunter',
        },
    }));
    const general = emails.filter((e) => e.type === 'generic').map((e) => e.value);
    return { people, general, organization: data?.organization || null };
}

/* ---------- putting it together ---------- */

const keyOf = (leadKey) => `contacts:${leadKey}`;

export async function getContacts(leadKey) {
    try { return JSON.parse((await kvGet(keyOf(leadKey))) || 'null'); } catch { return null; }
}

/** Every saved contact record: { leadKey: record } */
export async function allContacts() {
    const out = {};
    for (const [k, v] of await kvPrefix('contacts:')) { try { out[k.slice(9)] = JSON.parse(v); } catch { /* skip */ } }
    return out;
}

// people from each source, keeping anything already revealed
function mergePeople(prev, ...lists) {
    const out = [];
    for (const p of lists.flat()) {
        if (out.some((x) => x.id === p.id || (x.name && x.name === p.name))) continue;
        const before = prev.find((x) => x.id === p.id);
        out.push(before?.revealed ? { ...p, ...before, title: p.title || before.title } : p);
    }
    // people revealed earlier who no longer come up in the search stay listed
    for (const p of prev) if (p.revealed && !out.some((x) => x.id === p.id)) out.push(p);
    return out.slice(0, 20);
}

/**
 * Fetches (or refreshes) a company's contacts and saves them. manual = someone clicked,
 * so the steps that use credits run too. Returns the saved record.
 */
export async function fetchContacts(leadKey, company, { manual = false } = {}) {
    if (g.inFlight.has(leadKey)) return g.inFlight.get(leadKey);
    const job = (async () => {
        const prev = (await getContacts(leadKey)) || {};
        const out = { company: { ...(prev.company || {}), name: company }, people: prev.people || [], general: prev.general || [], site: null, sources: [], errors: [], fetchedAt: Date.now() };
        const fail = (err) => out.errors.push(friendly(err));

        // the web address: keep one a service gave us; check a guessed one again
        if (!['Apollo', 'Hunter'].includes(out.company.domainFrom)) { delete out.company.domain; delete out.company.website; delete out.company.domainFrom; }
        if (!out.company.domain && hunterReady()) {
            const d = await hunterDomain(company);
            if (d) Object.assign(out.company, { domain: d, domainFrom: 'Hunter' });
        }
        if (!out.company.domain) {
            const d = await guessDomain(company);
            if (d) Object.assign(out.company, { domain: d, domainFrom: 'guess' });
        }
        if (!out.company.domain && manual && apolloReady()) {
            try {
                const found = await apolloFindCompany(company);
                if (found?.domain) { Object.assign(out.company, clean(found), { domainFrom: 'Apollo' }); out.company.enriched = true; }
            } catch (err) { fail(err); }
        }
        const domain = out.company.domain;

        let apolloList = [];
        let hunterList = [];
        if (domain && apolloReady()) {
            try { apolloList = await apolloPeople(domain); out.sources.push('Apollo'); } catch (err) { fail(err); }
            if (manual && !out.company.enriched) {
                try {
                    const c = await apolloCompany(domain);
                    if (c) { Object.assign(out.company, clean(c)); out.company.enriched = true; }
                } catch (err) { fail(err); }
            }
        }
        // Hunter's free plan is small (about 50 searches a month), so only on a click
        if (domain && hunterReady() && manual && (!prev.hunterAt || Date.now() - prev.hunterAt > STALE_MS || prev.company?.domain !== domain)) {
            try {
                const h = await hunterEmails(domain);
                hunterList = h.people;
                out.general = h.general;
                out.hunterAt = Date.now();
                if (h.organization && !out.company.displayName) out.company.displayName = h.organization;
                out.sources.push('Hunter');
            } catch (err) { fail(err); }
        } else if (prev.hunterAt) {
            out.hunterAt = prev.hunterAt;
            hunterList = (prev.people || []).filter((p) => p.source === 'Hunter');
        }
        out.people = mergePeople(prev.people || [], hunterList, apolloList);

        if (domain) {
            out.site = await websiteContacts(domain);
            if (out.site.pages.length) out.sources.push('company website');
            out.company.website ||= `https://${domain}`;
        }
        await kvSet(keyOf(leadKey), JSON.stringify(out));
        delete g.failed[leadKey];
        return out;
    })();
    g.inFlight.set(leadKey, job);
    try { return await job; } finally { g.inFlight.delete(leadKey); }
}

const clean = (o) => Object.fromEntries(Object.entries(o || {}).filter(([, v]) => v != null && v !== ''));

function friendly(err) {
    if (!(err instanceof ApiError)) return String(err?.message || err);
    if (err.status === 401) return `${err.service} didn’t accept the API key`;
    if (err.status === 403 && err.code === 'AUTH.AUTHORIZATION.API_ACCESS_NOT_ENABLED') return `${err.service}: this plan doesn’t include API access`;
    if (err.status === 403) return `${err.service} refused this request on the current plan`;
    if (err.status === 429) return err.service === 'Hunter' ? 'Hunter: this month’s free searches are used up' : 'Apollo is busy, try again shortly';
    if (err.status === 402) return `${err.service}: no credits left`;
    return err.message;
}

/** Reveals one person's full name, work email and LinkedIn with Apollo (1 credit, saved for everyone) */
export async function revealPerson(leadKey, personId, user) {
    if (!apolloReady()) throw new Error('not_configured');
    const rec = await getContacts(leadKey);
    const person = rec?.people?.find((p) => String(p.id) === String(personId));
    if (!person) throw new Error('not_found');
    if (person.revealed) return person;
    let data;
    try {
        data = await apollo('/people/match', { params: { id: person.id, reveal_personal_emails: false } });
    } catch (err) {
        const e = new Error(friendly(err));
        e.status = err.status;
        throw e;
    }
    const p = data?.person || {};
    const phones = (p.contact?.phone_numbers || [])
        .map((ph) => ph.sanitized_number || ph.raw_number)
        .filter((n) => n && indianPhone(n))
        .map((n) => ({ number: pretty(n), type: '' }));
    person.name = p.name || person.name;
    person.title = p.title || person.title;
    person.linkedin = p.linkedin_url || person.linkedin || null;
    person.city = p.city || null;
    person.state = stateName(p.state) || stateOfCity(p.city) || null;
    person.revealed = {
        emails: p.email ? [{ email: p.email, type: 'work', grade: p.email_status || '' }] : [],
        phones,
        at: Date.now(), by: user.name || user.email,
    };
    if (!rec.company.linkedin && p.organization?.linkedin_url) rec.company.linkedin = p.organization.linkedin_url;
    await kvSet(keyOf(leadKey), JSON.stringify(rec));
    return person;
}

/* ---------- looking companies up in the background (free calls only) ---------- */

export function queueContacts(leads, saved) {
    const perHour = Number(process.env.CONTACT_SEARCHES_PER_HOUR) || 60;
    for (const l of leads) {
        if (l.level === 'watch' || l.quiet) continue;
        const have = saved[l.key];
        if (have && Date.now() - have.fetchedAt < STALE_MS) continue;
        if (!g.queue.some((q) => q.key === l.key)) g.queue.push({ key: l.key, company: l.company });
    }
    if (g.running) return;
    g.running = true;
    (async () => {
        while (g.queue.length) {
            const hour = Math.floor(Date.now() / 3600000);
            if (hour !== g.hour) { g.hour = hour; g.used = 0; }
            if (g.used >= perHour) { await new Promise((r) => setTimeout(r, 60000)); continue; }
            const job = g.queue.shift();
            g.used += 1;
            g.current = job.key;
            try {
                await fetchContacts(job.key, job.company);
                delete g.failed[job.key];
            } catch (err) {
                g.failed[job.key] = { message: friendly(err), at: Date.now() };
                console.warn(`[contacts] ${job.company}: ${err?.message || err}`);
            }
            g.current = null;
            await new Promise((r) => setTimeout(r, 3000));
        }
        g.running = false;
    })().catch(() => { g.running = false; g.current = null; });
}

/** Where the background lookups stand, for the page: what's queued, running, failed or waiting */
export function lookupState() {
    const perHour = Number(process.env.CONTACT_SEARCHES_PER_HOUR) || 60;
    const hour = Math.floor(Date.now() / 3600000);
    return {
        queued: g.queue.map((q) => q.key),
        current: g.current,
        failed: g.failed,
        // the hourly limit is used up: the queue waits for the next hour
        paused: g.queue.length > 0 && hour === g.hour && g.used >= perHour,
    };
}
