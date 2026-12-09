/*
 * BeeBird deal score: how worth working a lead is right now, 0–100, from four parts.
 * Pure functions, shared by the server and the Lead Radar page.
 *
 *   Timing      up to 45   the news score (already weighs how strong and how fresh the signs are)
 *   Reach       up to 30   a decision-maker's email on file beats a name, which beats nothing
 *   Fit         up to 15   company size and a known Indian office
 *   Momentum    up to 10   someone is working it, or it's already in talks
 *
 * Won and "not a fit" leads keep their score but never make anyone's top 10.
 */

// Titles of people who can hire an agency
const DECIDER = /\b(cmo|chief (?:marketing|brand|growth|business|executive)|ceo|founder|co-?founder|managing director|\bmd\b|head of (?:marketing|brand|growth|communications)|(?:marketing|brand) (?:head|director)|director of marketing|vp[ -]+marketing|vice president)/i;

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

function timing(lead) {
    // a news score of 8 or more (a fresh pitch plus a new CMO, say) is full marks
    return Math.round(clamp((lead.score || 0) / 8, 0, 1) * 45);
}

function reach(record) {
    if (!record) return { pts: 0, text: 'no contacts yet' };
    const people = record.people || [];
    const withEmail = people.filter((p) => p.revealed?.emails?.length);
    const decider = withEmail.find((p) => DECIDER.test(p.title || ''));
    let pts = 0, text;
    if (decider) { pts = 22; text = `${decider.title || 'decision-maker'}'s email`; }
    else if (withEmail.length) { pts = 14; text = 'a named email'; }
    else if (people.some((p) => DECIDER.test(p.title || ''))) { pts = 8; text = 'a decision-maker named, no email yet'; }
    else if (people.length) { pts = 5; text = 'people named, no email yet'; }
    else text = 'no people found';
    const c = record.company || {};
    const general = (record.general?.length || 0) + (record.site?.emails?.length || 0);
    if (c.website || c.domain) pts += 3;
    if (c.phone || record.site?.phones?.length) pts += 3;
    if (general) pts += 2;
    return { pts: clamp(pts, 0, 30), text };
}

function fit(lead, record) {
    const c = record?.company || {};
    const n = Number(c.employees) || 0;
    // mid-sized companies buy agency work most readily
    let pts = !n ? 5 : n < 20 ? 4 : n <= 2000 ? 10 : n <= 20000 ? 7 : 4;
    const size = !n ? '' : `${n.toLocaleString('en-IN')} people`;
    if (lead.states?.length || lead.cities?.length || c.city || c.state) pts += 5;
    return { pts: clamp(pts, 0, 15), text: size };
}

function momentum(state) {
    const st = state?.status || 'new';
    if (st === 'talks' || st === 'won') return 10;
    if (st === 'contacted') return 6;
    return state?.owner ? 3 : 0;
}

/** { score, parts: [{ label, pts, max, text }] } for one lead */
export function dealScore(lead, record, state) {
    const r = reach(record), f = fit(lead, record);
    const parts = [
        { label: 'Timing', pts: timing(lead), max: 45, text: lead.quiet ? 'no recent news' : '' },
        { label: 'Reach', pts: r.pts, max: 30, text: r.text },
        { label: 'Fit', pts: f.pts, max: 15, text: f.text },
        { label: 'Momentum', pts: momentum(state), max: 10, text: '' },
    ];
    return { score: parts.reduce((a, p) => a + p.pts, 0), parts };
}

/** "Timing 34/45 · Reach 22/30 (CMO's email) · …", for a tooltip or a line under the lead */
export const dealScoreText = ({ score, parts }) =>
    `Deal score ${score}/100: ${parts.map((p) => `${p.label} ${p.pts}/${p.max}${p.text ? ` (${p.text})` : ''}`).join(' · ')}`;

/** Hot, warm or cool, for the score's colour */
export const dealBand = (score) => (score >= 60 ? 'high' : score >= 35 ? 'mid' : 'low');

/** What staff type for a deal's worth: "450000", "4,50,000", "4.5 L", "12 lakh", "1.2 cr", "₹80k". null if empty, NaN if unreadable. */
export function parseRupees(text) {
    const t = String(text ?? '').toLowerCase().replace(/[₹,\s]|rs\.?|inr/g, '');
    if (!t) return null;
    const m = t.match(/^(\d+(?:\.\d+)?)(k|thousand|l|lac|lakh|lakhs|cr|crore|crores)?$/);
    if (!m) return NaN;
    const mult = { k: 1e3, thousand: 1e3, l: 1e5, lac: 1e5, lakh: 1e5, lakhs: 1e5, cr: 1e7, crore: 1e7, crores: 1e7 }[m[2]] || 1;
    return Math.round(Number(m[1]) * mult);
}

/** ₹ in Indian style: "₹4,50,000", or short: "₹4.5 L", "₹1.2 Cr" */
export function rupees(n, { short = false } = {}) {
    if (n == null || Number.isNaN(Number(n))) return '';
    const v = Number(n);
    if (short && v >= 1e7) return `₹${+(v / 1e7).toFixed(v >= 1e8 ? 0 : 1)} Cr`;
    if (short && v >= 1e5) return `₹${+(v / 1e5).toFixed(v >= 1e6 ? 0 : 1)} L`;
    return `₹${v.toLocaleString('en-IN')}`;
}
