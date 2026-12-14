/*
 * What BeeBird keeps, in the shared key-value table (bb_kv). Server only.
 *
 *   beebird:lead:<leadKey>      one lead's outreach: brief, contact, emails, pitch page, replies
 *   beebird:slug:<slug>         a pitch page's address -> its lead
 *   beebird:playbook            what we sell and how we sound (edited on Staff › BeeBird)
 *   beebird:optout:<email>      people who asked not to be emailed again (never emailed)
 *   beebird:paused              "1" stops every send at once
 *   beebird:sent:<mailbox>:<day> emails BeeBird sent from a mailbox that day (India time)
 */
import crypto from 'node:crypto';
import { kvGet, kvSet, kvPrefix } from '@/lib/staff/pipeline';

const LEAD = 'beebird:lead:';
const parse = (v) => { try { return v ? JSON.parse(v) : null; } catch { return null; } };

const g = globalThis.__bbBeeBird || (globalThis.__bbBeeBird = { locks: new Map() });

/* ---------- one lead at a time ---------- */

/**
 * Reads a lead's record, lets fn change it, saves it. Changes to the same lead run one
 * after another (staff clicks and the background tick never overwrite each other).
 * fn gets the record (or null) and returns the record to save (changed or new), or
 * nothing to leave it as it was. withLead resolves to the record as it now stands.
 */
export function withLead(key, fn) {
    const prev = g.locks.get(key) || Promise.resolve();
    const job = prev.catch(() => {}).then(async () => {
        const rec = parse(await kvGet(LEAD + key));
        const out = await fn(rec);
        if (!out) return rec;
        out.updatedAt = Date.now();
        await kvSet(LEAD + key, JSON.stringify(out));
        return out;
    });
    g.locks.set(key, job);
    job.finally(() => { if (g.locks.get(key) === job) g.locks.delete(key); }).catch(() => {});
    return job;
}

export async function getLead(key) { return parse(await kvGet(LEAD + key)); }

export async function allLeads() {
    const rows = await kvPrefix(LEAD);
    return rows.map(([, v]) => parse(v)).filter(Boolean);
}

/** A short line in the lead's history, newest last (kept to the last 60) */
export function logTo(rec, by, what) {
    rec.log ||= [];
    rec.log.push({ at: Date.now(), by, what: String(what).slice(0, 300) });
    if (rec.log.length > 60) rec.log.splice(0, rec.log.length - 60);
}

/* ---------- pitch page addresses ---------- */

const slugBase = (company) => String(company || 'for-you').normalize('NFKD').replace(/[^\w\s-]/g, '').trim().toLowerCase().replace(/[\s_]+/g, '-').replace(/-+/g, '-').slice(0, 40) || 'for-you';

/** A pitch page address nobody can guess: "navi-k3x9q" */
export async function newSlug(company, leadKey) {
    for (let n = 0; n < 5; n++) {
        const slug = `${slugBase(company)}-${crypto.randomBytes(4).toString('base64url').replace(/[^a-z0-9]/gi, '').toLowerCase().slice(0, 5)}`;
        if (!(await kvGet(`beebird:slug:${slug}`))) { await kvSet(`beebird:slug:${slug}`, leadKey); return slug; }
    }
    throw new Error('slug');
}

export const okSlug = (s) => typeof s === 'string' && /^[a-z0-9-]{3,60}$/.test(s);
export async function leadForSlug(slug) { return okSlug(slug) ? kvGet(`beebird:slug:${slug}`) : null; }

/* ---------- the playbook ---------- */

export const PLAYBOOK_FIELDS = [
    { id: 'services', label: 'What we sell, with price ranges', max: 4000, rows: 7,
        hint: 'One line each: the service, a typical package and its price range, and the smallest job we take. BeeBird never invents prices: it only uses what is here.',
        example: 'Brand identity (logo, colours, type, guidelines): ₹1.5–4 L\nSocial media retainer (3 platforms, 20 posts a month): ₹60k–1.2 L a month\nPerformance ads (Meta + Google), management fee: ₹40k–1 L a month\nSmallest project we take: ₹50,000' },
    { id: 'proof', label: 'Results and case studies', max: 5000, rows: 7,
        hint: 'One per paragraph: the kind of client, the problem, what we did, the result (numbers if you have them). Only facts we can stand behind.',
        example: 'D2C skincare brand, Chennai: launch campaign and social. 3x Instagram followers in 4 months, ₹18 lakh first-quarter online sales.' },
    { id: 'ideal', label: 'Our ideal client', max: 2000, rows: 4,
        hint: 'Industries, cities, company size, typical budget, and who we turn down.',
        example: 'Funded startups and growing D2C, real estate, education and healthcare brands in South India, ₹50 L+ yearly marketing budget. Not: political work, tobacco, betting.' },
    { id: 'voice', label: 'How we sound', max: 1000, rows: 3,
        hint: 'A few words on tone. BeeBird writes short, plain, personal emails; add anything to always or never say.',
        example: 'Warm, direct and confident, never pushy. Indian English. No buzzwords, no "hope this finds you well".' },
    { id: 'signoff', label: 'Email sign-off', max: 400, rows: 3,
        hint: 'Added under every email. {name} becomes the sender’s name.',
        example: '{name}\nBrandtom & Brandter · Chennai\n+91 95850 50047 · brandtomandbrandter.com' },
];

export const DEFAULT_SIGNOFF = '{name}\nBrandtom & Brandter · Chennai\n+91 95850 50047 · brandtomandbrandter.com';

export async function getPlaybook() {
    const p = parse(await kvGet('beebird:playbook')) || {};
    return Object.fromEntries(PLAYBOOK_FIELDS.map((f) => [f.id, String(p[f.id] || '')]).concat([['updatedAt', p.updatedAt || 0], ['updatedBy', p.updatedBy || '']]));
}

export async function savePlaybook(user, values) {
    const out = { updatedAt: Date.now(), updatedBy: user.name || user.email };
    for (const f of PLAYBOOK_FIELDS) out[f.id] = String(values?.[f.id] ?? '').replace(/\r\n/g, '\n').trim().slice(0, f.max);
    await kvSet('beebird:playbook', JSON.stringify(out));
    return out;
}

/** True once the parts BeeBird can't sell without are filled in */
export const playbookReady = (p) => Boolean(p?.services?.trim() && p?.proof?.trim());

/* ---------- opt-outs, pause, daily count ---------- */

const emailKey = (e) => String(e || '').trim().toLowerCase();

export async function isOptedOut(email) { return Boolean(await kvGet(`beebird:optout:${emailKey(email)}`)); }
export async function optOut(email, by, why) {
    await kvSet(`beebird:optout:${emailKey(email)}`, JSON.stringify({ at: Date.now(), by, why: String(why || '').slice(0, 200) }));
}

// once the staff area moved to the CRM (STAFF_MOVED_TO), BeeBird never sends from here
export async function isPaused() { return Boolean(process.env.STAFF_MOVED_TO) || (await kvGet('beebird:paused')) === '1'; }
export async function setPaused(on) { await kvSet('beebird:paused', on ? '1' : '0'); }

export const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
export const dailyCap = () => Math.max(1, Number(process.env.BEEBIRD_DAILY_CAP) || 25);
const sentKey = (mailbox) => `beebird:sent:${emailKey(mailbox)}:${today()}`;
export async function sentToday(mailbox) { return Number(await kvGet(sentKey(mailbox))) || 0; }
export async function countSent(mailbox) { await kvSet(sentKey(mailbox), String((await sentToday(mailbox)) + 1)); }

/**
 * Indian office hours, when BeeBird sends: Monday to Saturday, 10 am to 6 pm.
 * BEEBIRD_ANY_HOUR=1 lifts this (for testing only).
 */
export function inOfficeHours(at = Date.now()) {
    if (process.env.BEEBIRD_ANY_HOUR === '1') return true;
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', weekday: 'short', hour: 'numeric', hourCycle: 'h23' })
        .formatToParts(new Date(at)).map((p) => [p.type, p.value]));
    const h = Number(parts.hour);
    return parts.weekday !== 'Sun' && h >= 10 && h < 18;
}
