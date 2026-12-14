/*
 * The Lead Radar morning email. Server only.
 *
 * Every morning except Sunday, at 9 am India time, each staff member who has signed in
 * to the radar (and not switched the email off) gets:
 *   - new hot and warm leads since the last email that nobody has picked up yet
 *   - fresh news about the leads assigned to them
 * Nothing new means no email. It is sent once a day even if the site runs more than
 * one copy of itself (the first to claim the day sends it).
 *
 * Settings: STAFF_DIGEST=off stops it; STAFF_DIGEST_HOUR (default 9) changes the time.
 * It never runs on your own computer (npm run dev) unless STAFF_DIGEST_DEV=1.
 */
import { SITE_URL } from '@/components/site';
import { SIGNALS } from '@/lib/news/leads';
import { sendMail } from '@/lib/mail';
import { getRadar } from './radarData';
import { getOppRadar } from './opportunities';
import { KINDS } from '@/lib/news/opportunities';
import { getPipeline, kvGet, kvSet, kvClaim } from './pipeline';

const DAY = 24 * 60 * 60 * 1000;
const MAX_NEW = 12;
const RADAR_URL = `${SITE_URL}/staff/radar`;
const OPP_URL = `${SITE_URL}/staff/opportunities`;
const MAX_OPPS = 8;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const istParts = (ms = Date.now()) => {
    const d = new Date(ms + 5.5 * 3600 * 1000); // India time, no daylight saving
    return { day: d.toISOString().slice(0, 10), hour: d.getUTCHours(), weekday: d.getUTCDay() };
};
const dateLabel = (ms) => new Date(ms).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });
const shortDate = (ms) => new Date(ms).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });

async function lastSent() {
    try { return JSON.parse((await kvGet('digest:last')) || '{}').at || 0; } catch { return 0; }
}

/* ---------- what goes in it ---------- */

function pick(leads, states, email, since) {
    const fresh = (l) => l.signals.some((s) => s.date > since);
    const isNew = leads
        .filter((l) => l.level !== 'watch' && fresh(l))
        .filter((l) => { const st = states[l.key]; return !st || (st.status === 'new' && !st.owner); })
        .slice(0, MAX_NEW);
    const mine = leads.filter((l) => states[l.key]?.owner === email && fresh(l));
    // follow-ups due by the end of today (India time) on open leads this person owns
    const endOfToday = Date.parse(`${istParts().day}T23:59:59+05:30`);
    const due = leads.filter((l) => {
        const st = states[l.key];
        return st?.owner === email && st.followUp && st.followUp <= endOfToday && st.status !== 'won' && st.status !== 'nofit';
    });
    return { isNew, mine, due };
}

// Opportunities worth a look this morning: found since the last email, or happening in
// the next three weeks and found in the last week, that nobody has picked up
function pickOpps(opps, states, since) {
    const soon = Date.now() + 21 * DAY;
    return opps
        .filter((o) => !o.quiet && (!o.date || o.date.end >= Date.now()))
        .filter((o) => { const st = states[o.key]; return !st || (st.status === 'new' && !st.owner); })
        .filter((o) => o.latest > since || (o.date && o.date.start <= soon && o.latest > since - 7 * DAY))
        .sort((a, b) => b.score - a.score)
        .slice(0, MAX_OPPS);
}

function oppHtml(o) {
    const when = o.date ? `${shortDate(o.date.start)}${o.date.end !== o.date.start ? `–${shortDate(o.date.end)}` : ''}` : '';
    const place = [o.cities?.[0], o.states?.[0]].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).join(', ');
    const meta = [KINDS[o.kind]?.label, when, place].filter(Boolean).join(' · ');
    const title = o.kind === 'opening' || o.kind === 'brief' ? (o.org || o.name) : o.name;
    const sub = o.kind === 'sponsor' && o.org ? `Sponsor: ${o.org}` : o.kind === 'event' && o.org ? `By ${o.org}` : '';
    const s = o.sources[0];
    return `<div style="padding:10px 0;border-top:1px solid #eee">
  <div style="font-size:12px;color:#8a8f99;font-weight:700">${esc(meta)}</div>
  <div style="font-size:16px;font-weight:700;color:#0a0a0f;margin-top:2px">${esc(title)}</div>
  ${sub ? `<div style="font-size:13px;color:#5b616d">${esc(sub)}</div>` : ''}
  ${s ? `<div style="margin-top:4px"><a href="${esc(s.link)}" style="color:#0a0a0f;font-size:14px">${esc(s.title)}</a> <span style="font-size:12px;color:#8a8f99">· ${esc(s.source)}</span></div>` : ''}
</div>`;
}

function leadHtml(l, since, state) {
    const level = l.level === 'hot' ? 'HOT' : l.level === 'warm' ? 'WARM' : 'WATCH';
    const levelStyle = l.level === 'hot' ? 'background:#ff3325;color:#fff' : l.level === 'warm' ? 'background:#fdeed6;color:#9a5a00' : 'background:#eceef1;color:#5b616d';
    const stories = l.signals.filter((s) => s.date > since).slice(0, 2);
    const signs = l.types.map((t) => SIGNALS[t]?.label).filter(Boolean).join(' · ');
    const status = state && state.status !== 'new' ? ` · ${esc(state.status === 'talks' ? 'In talks' : state.status[0].toUpperCase() + state.status.slice(1))}` : '';
    return `
<tr><td style="padding:16px 18px;background:#fff;border-radius:14px;border-left:4px solid ${l.level === 'hot' ? '#ff3325' : '#f0a33a'}">
  <div style="font-size:12px;margin-bottom:6px">
    <span style="${levelStyle};padding:2px 8px;border-radius:10px;font-weight:700;letter-spacing:.08em">${level}</span>
    ${l.south ? '<span style="background:#e6f6fd;color:#006c9c;padding:2px 8px;border-radius:10px;font-weight:700;margin-left:4px">South India</span>' : ''}
  </div>
  <div style="font-size:19px;font-weight:700;letter-spacing:-.02em;color:#0a0a0f">${esc(l.company)}</div>
  <div style="font-size:13px;color:#5b616d;margin:2px 0 10px">${esc(signs)}${status}</div>
  ${stories.map((s) => `<div style="margin-top:6px"><a href="${esc(s.link)}" style="color:#0a0a0f;font-weight:600;text-decoration:none">${esc(s.title)}</a><br><span style="font-size:12px;color:#8a8f99">${esc(s.source)} · ${shortDate(s.date)}</span></div>`).join('')}
  <div style="margin-top:10px"><a href="${RADAR_URL}?q=${encodeURIComponent(l.company)}" style="font-size:13px;color:#0a0a0f">Open in the radar →</a></div>
</td></tr><tr><td style="height:10px"></td></tr>`;
}

function render({ name, isNew, mine, due = [], opps = [], since, states }) {
    const hot = isNew.filter((l) => l.level === 'hot').length;
    const warm = isNew.length - hot;
    const today = dateLabel(Date.now());
    const parts = [];
    if (hot) parts.push(`${hot} hot`);
    if (warm) parts.push(`${warm} warm`);
    let subject = parts.length ? `Lead Radar: ${parts.join(', ')} new ${isNew.length === 1 ? 'lead' : 'leads'}` : 'Lead Radar';
    if (mine.length) subject += `${parts.length ? ',' : ':'} news on ${mine.length} of your leads`;
    if (due.length) subject += `${parts.length || mine.length ? ',' : ':'} ${due.length} ${due.length === 1 ? 'follow-up' : 'follow-ups'} due`;
    if (opps.length) subject += `${parts.length || mine.length || due.length ? ',' : ':'} ${opps.length} ${opps.length === 1 ? 'opportunity' : 'opportunities'}`;
    subject += ` · ${shortDate(Date.now())}`;

    const section = (title, list) => (list.length ? `
<tr><td style="padding:18px 0 10px;font-size:12px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:#8a8f99">${title}</td></tr>
${list.map((l) => leadHtml(l, since, states[l.key])).join('')}` : '');

    const html = `<!doctype html><html><body style="margin:0;background:#f3f1ec;font-family:'DM Sans',Segoe UI,Helvetica,Arial,sans-serif;color:#0a0a0f">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f1ec"><tr><td align="center" style="padding:28px 14px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px">
<tr><td style="font-size:12px;font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:#ff3325">Staff only · Lead Radar</td></tr>
<tr><td style="padding:6px 0 4px;font-size:28px;font-weight:700;letter-spacing:-.03em">Good morning${name ? `, ${esc(name.split(' ')[0])}` : ''}</td></tr>
<tr><td style="font-size:15px;color:#4b505b;line-height:1.5">${esc(today)}. ${isNew.length ? `${isNew.length} ${isNew.length === 1 ? 'company is' : 'companies are'} newly showing signs ${isNew.length === 1 ? 'it needs' : 'they need'} an agency, and nobody has picked ${isNew.length === 1 ? 'it' : 'them'} up yet.` : ''}${mine.length ? ` There’s fresh news on ${mine.length} of the leads assigned to you.` : ''}${due.length ? ` You have ${due.length} ${due.length === 1 ? 'follow-up' : 'follow-ups'} due.` : ''}</td></tr>
${due.length ? `
<tr><td style="padding:18px 0 10px;font-size:12px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:#b3261e">Follow-ups due</td></tr>
<tr><td style="padding:14px 18px;background:#fff;border-radius:14px">${due.map((l) => `<div style="padding:4px 0"><a href="${l.opp ? OPP_URL : RADAR_URL}?q=${encodeURIComponent(l.company)}" style="color:#0a0a0f;font-weight:700">${esc(l.company)}</a> <span style="color:#8a8f99;font-size:13px">· ${shortDate(states[l.key].followUp)}</span></div>`).join('')}</td></tr>` : ''}
${section('Your leads with news', mine)}
${section('New leads', isNew)}
${opps.length ? `
<tr><td style="padding:18px 0 10px;font-size:12px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:#8a8f99">Opportunities: briefs, sponsors, events, openings</td></tr>
<tr><td style="padding:6px 18px 12px;background:#fff;border-radius:14px">${opps.map(oppHtml).join('')}
  <div style="margin-top:10px"><a href="${OPP_URL}" style="font-size:13px;color:#0a0a0f">Open Opportunities →</a></div></td></tr>` : ''}
<tr><td style="padding:18px 0"><a href="${RADAR_URL}" style="display:inline-block;background:#0a0a0f;color:#fff;padding:13px 22px;border-radius:100px;font-weight:700;text-decoration:none">Open the Lead Radar</a></td></tr>
<tr><td style="font-size:12px;color:#8a8f99;line-height:1.5">Leads are read automatically from news headlines, so check the story before reaching out.<br>You get this because you use the Lead Radar. Switch it off at the top of the radar page.</td></tr>
</table></td></tr></table></body></html>`;

    const line = (l) => `- ${l.company}${l.south ? ' (South India)' : ''}: ${l.signals.filter((s) => s.date > since)[0]?.title || ''}`;
    const text = [
        `Lead Radar, ${today}`,
        due.length ? `\nFollow-ups due:\n${due.map((l) => `- ${l.company}`).join('\n')}` : '',
        mine.length ? `\nYour leads with news:\n${mine.map(line).join('\n')}` : '',
        isNew.length ? `\nNew leads:\n${isNew.map(line).join('\n')}` : '',
        opps.length ? `\nOpportunities:\n${opps.map((o) => `- ${KINDS[o.kind]?.label}: ${o.org && o.kind !== 'event' ? `${o.org}, ` : ''}${o.name}${o.date ? ` (${shortDate(o.date.start)})` : ''}`).join('\n')}\nOpen Opportunities: ${OPP_URL}` : '',
        `\nOpen the Lead Radar: ${RADAR_URL}`,
    ].join('\n');
    return { subject, html, text };
}

/**
 * Builds (and unless dryRun, sends) the email.
 * only: just this address. since: news after this time (default: the last email).
 * Returns [{ email, sent, subject, html, empty }].
 */
export async function runDigest({ only, since, dryRun = false, test = false } = {}) {
    const from = since ?? ((await lastSent()) || Date.now() - DAY);
    const [{ leads }, pipeline, { opportunities }] = await Promise.all([getRadar(), getPipeline(), getOppRadar().catch(() => ({ opportunities: [] }))]);
    const opps = pickOpps(opportunities, pipeline.states, from);
    // follow-ups on opportunities count like any lead's
    const asLeads = opportunities.map((o) => ({ key: o.key, company: o.org && o.kind !== 'event' ? `${o.org}: ${o.name}` : o.name, signals: [], level: 'watch', opp: true }));
    const people = pipeline.staff.filter((p) => (only ? p.email === only : p.digest));
    if (only && !people.length) people.push({ email: only, name: '' });
    const out = [];
    for (const p of people) {
        const { isNew, mine, due } = pick(leads, pipeline.states, p.email, from);
        const oppDue = pick(asLeads, pipeline.states, p.email, from).due;
        const allDue = [...due, ...oppDue];
        const msg = render({ name: p.name, isNew, mine, due: allDue, opps, since: from, states: pipeline.states });
        const empty = !isNew.length && !mine.length && !allDue.length && !opps.length;
        let sent = false;
        if (!dryRun && !empty) {
            try {
                await sendMail({ to: p.email, subject: test ? `Test: ${msg.subject}` : msg.subject, html: msg.html, text: msg.text, fromName: 'B&B Lead Radar' });
                sent = true;
            } catch (err) {
                console.error(`[staff] daily email to ${p.email} failed: ${err?.message || err}`);
            }
        }
        out.push({ email: p.email, sent, empty, ...msg });
    }
    return out;
}

/* ---------- the morning timer ---------- */

async function tick() {
    if (process.env.STAFF_DIGEST === 'off') return;
    const hourWanted = Number(process.env.STAFF_DIGEST_HOUR) || 9;
    const now = istParts();
    if (now.weekday === 0 || now.hour < hourWanted) return; // not on Sundays, not before 9
    if (!(await kvClaim(`digest:${now.day}`, String(Date.now())))) return; // already sent today
    const since = (await lastSent()) || Date.now() - DAY;
    const results = await runDigest({ since });
    await kvSet('digest:last', JSON.stringify({ at: Date.now() }));
    const sent = results.filter((r) => r.sent).length;
    console.info(`[staff] daily lead email: sent to ${sent} of ${results.length} staff (${results.filter((r) => r.empty).length} had nothing new)`);
}

/** Starts the once-a-day check (called when the server starts) */
export function startDigest() {
    const g = globalThis.__bbDigest || (globalThis.__bbDigest = {});
    if (g.timer) return;
    if (process.env.STAFF_MOVED_TO) return; // the CRM tells people about leads now
    if (process.env.NODE_ENV === 'development' && process.env.STAFF_DIGEST_DEV !== '1') return;
    const run = () => tick().catch((err) => console.error('[staff] daily lead email:', err?.message || err));
    g.timer = setInterval(run, 10 * 60 * 1000);
    g.timer.unref?.();
    setTimeout(run, 60 * 1000).unref?.(); // shortly after start, in case it restarted after 9
}
