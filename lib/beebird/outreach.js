/*
 * BeeBird outreach (Phase 2): from "Assign to BeeBird" to a reply. Server only.
 *
 *   assign    a staff member hands a lead to BeeBird; it researches in the background
 *   research  one AI request writes the lead brief, three emails and a pitch page, from
 *             public facts only (company, news, job titles) plus our playbook. People's
 *             names never go to the AI: emails say {first_name} until they are sent.
 *   approve   the staff member checks and edits everything, then approves. Nothing is
 *             sent before that. Their own Outlook mailbox sends it.
 *   tick      sends what is due (first email at once, follow-ups on day 3 and 7 in the
 *             same thread), reads replies and stops the sequence the moment anyone answers.
 *             It runs every few minutes while staff use the site, and from a free outside
 *             scheduler calling /api/beebird/tick (GoDaddy Apps has no cron jobs).
 *
 * Safety: office hours only (Mon-Sat 10-6 IST), at most BEEBIRD_DAILY_CAP (25) emails per
 * mailbox a day, only checked addresses, never anyone who opted out, and a pause switch.
 */
import { SITE_URL } from '@/components/site';
import { updateLead } from '@/lib/staff/pipeline';
import { aiGenerate, aiStatus } from './ai';
import { sendMail, replyInThread, repliesIn, mailboxReady } from './outlook';
import { checkEmail, canSend, okEmail } from './verify';
import { readFile, okFileId, FILES_PER_EMAIL } from './files';
import {
    withLead, getLead, allLeads, logTo, newSlug, getPlaybook, playbookReady, DEFAULT_SIGNOFF,
    isOptedOut, optOut, isPaused, sentToday, countSent, dailyCap, inOfficeHours,
} from './store';

const DAY = 24 * 3600 * 1000;
export const STEP_DAYS = [0, 3, 7];
const REPLY_WATCH_MS = 30 * DAY;   // keep reading replies this long after the last email
const SUBJECT_MAX = 150, BODY_MAX = 3000, PITCH_MAX = 1200;

const clip = (s, n) => String(s ?? '').replace(/\r\n/g, '\n').trim().slice(0, n);
const firstName = (name) => String(name || '').trim().split(/\s+/)[0]?.replace(/[^\p{L}'-]/gu, '') || '';
const by = (user) => user?.name || user?.email || 'BeeBird';
export const pitchUrl = (slug) => `${SITE_URL}/for/${slug}`;

/* ---------- the record ---------- */

// stages: researching -> review -> approved -> running -> finished | replied | stopped; error
export const STAGE_LABEL = {
    researching: 'Researching', review: 'Waiting for approval', approved: 'Approved, sending soon', running: 'Following up',
    finished: 'Sequence done, no reply', replied: 'Replied', stopped: 'Stopped', error: 'Needs attention',
};

/** What the Radar list shows for every lead, without the drafts */
export function summary(rec) {
    if (!rec) return null;
    return {
        stage: rec.stage,
        owner: rec.owner,
        sent: rec.steps?.filter((s) => s.status === 'sent').length || 0,
        views: rec.pitch?.views || 0,
        lastViewAt: rec.pitch?.lastViewAt || 0,
        reply: rec.reply ? { kind: rec.reply.kind, at: rec.reply.at, handled: Boolean(rec.reply.handled) } : null,
    };
}

/** The best person to write to from a lead's saved contacts: revealed work emails, marketing heads first */
export function pickContact(contactRecord) {
    const rank = (t) => {
        const s = String(t || '').toLowerCase();
        if (/chief marketing|cmo|head of marketing|marketing head|vp.?marketing|marketing director|director of marketing/.test(s)) return 0;
        if (/brand|growth|communications/.test(s)) return 1;
        if (/founder|ceo|managing director/.test(s)) return 2;
        return 3;
    };
    const people = (contactRecord?.people || [])
        .map((p) => ({ name: p.revealed?.name || p.name, title: p.title || '', email: p.revealed?.emails?.find((e) => okEmail(e.email))?.email || '' }))
        .filter((p) => p.email)
        .sort((a, b) => rank(a.title) - rank(b.title));
    return people[0] || null;
}

/** Everyone at the company we have an email for, for the contact picker */
export function contactChoices(contactRecord) {
    const out = [];
    for (const p of contactRecord?.people || []) {
        for (const e of p.revealed?.emails || []) if (okEmail(e.email)) out.push({ name: p.revealed?.name || p.name, title: p.title || '', email: e.email.toLowerCase() });
    }
    for (const e of [...(contactRecord?.general || []), ...(contactRecord?.site?.emails || [])]) {
        if (okEmail(e) && !out.some((o) => o.email === e.toLowerCase())) out.push({ name: '', title: 'Company inbox', email: e.toLowerCase() });
    }
    return out.slice(0, 12);
}

/* ---------- research: brief, emails and pitch page in one AI request ---------- */

const S = (props) => ({ type: 'object', properties: props, required: Object.keys(props), additionalProperties: false });
const str = { type: 'string' };
const SCHEMA = S({
    brief: S({ whyNow: str, decisionMaker: str, fit: str, offer: str, angle: str, risks: str, questions: { type: 'array', items: str } }),
    emails: { type: 'array', items: S({ subject: str, body: str }) },
    pitch: S({ headline: str, intro: str, ideas: { type: 'array', items: S({ title: str, body: str }) }, proof: str, closing: str }),
});

const SYSTEM = `You are BeeBird, the sales assistant of Brandtom & Brandter, a full-spectrum marketing, branding and advertising agency in Chennai, India (strategy, brand identity, films and content, social media, performance ads, campaigns).
You help staff win new clients from public news about companies. You write for a busy Indian marketing head or founder: short, specific, warm, never pushy, Indian English.
Rules you never break:
- Use only the facts given. Never invent results, clients, numbers, awards or news. Claims about our work come only from "Our results"; if none fits, don't claim any.
- Prices come only from "What we sell". If it gives none, never mention a price.
- Never use the contact's real name: write {first_name} where the greeting goes.
- No buzzwords, no "hope this finds you well", no "I came across", no exclamation marks, no emojis.`;

function leadFacts(lead, contactRecord, contact, signals) {
    const c = contactRecord?.company || {};
    const news = (lead.signals || []).slice(0, 6).map((s) => `- ${signals?.[s.type] || s.type}: "${s.title}" (${s.source}, ${new Date(s.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })})`).join('\n');
    const titles = [...new Set((contactRecord?.people || []).map((p) => p.title).filter(Boolean))].slice(0, 8);
    return [
        `Company: ${lead.company}`,
        c.industry && `Industry: ${c.industry}`,
        c.employees && `Size: about ${c.employees} people`,
        c.domain && `Website: ${c.domain}`,
        (lead.cities?.length || lead.states?.length) && `Where: ${[...(lead.cities || []).slice(0, 3), ...(lead.states || []).slice(0, 2)].join(', ')}`,
        `News (newest signs first):\n${news || '- none on file'}`,
        contact?.title ? `We will write to: their ${contact.title}` : 'We will write to: the marketing head (not chosen yet)',
        titles.length && `Marketing people we know of there (titles only): ${titles.join('; ')}`,
    ].filter(Boolean).join('\n');
}

function researchPrompt(lead, contactRecord, contact, signals, playbook) {
    return `${leadFacts(lead, contactRecord, contact, signals)}

What we sell:
${playbook.services || '(not filled in yet: pitch our services in general terms and mention no prices)'}

Our results:
${playbook.proof || '(none given: make no claims about past results)'}

Our ideal client:
${playbook.ideal || '(not given)'}

How we sound:
${playbook.voice || 'Warm, direct, confident, never pushy.'}

Write:
1. brief: for our staff, plain and honest.
   - whyNow: why this company may need an agency now, from the news (2-3 sentences).
   - decisionMaker: who decides and who to write to, by title.
   - fit: how well they fit our ideal client, and any reason they don't.
   - offer: the one service (and package, if listed) to pitch first, and why.
   - angle: the opening idea for the first email, tied to their news.
   - risks: what could make this a waste of time.
   - questions: 3 questions to ask on a first call.
2. emails: exactly 3, plain text, signed by nobody (we add the sign-off).
   - Email 1 (day 0): subject under 8 words, no clickbait. Start "Hi {first_name}," then up to 110 words: their news, one sharp idea for them, and an easy ask for a 20-minute call. Put {pitch_link} on its own line, introduced as a page of ideas we made for them.
   - Email 2 (day 3, sent as a reply in the same thread, so subject ""): up to 70 words, one new useful thought, the same ask.
   - Email 3 (day 7, same thread, subject ""): up to 50 words, a polite last note that leaves the door open.
3. pitch: a short web page made for this company, linked from email 1.
   - headline: up to 12 words, about them, not us.
   - intro: 2 sentences tying their news to what we could do.
   - ideas: exactly 3, each a title (up to 8 words) and 2-3 specific sentences.
   - proof: the one most relevant result from "Our results", in 1-2 sentences, or "" if none fits.
   - closing: 1 sentence inviting a 20-minute call.`;
}

async function research(key, user, lead, contactRecord, signals) {
    const playbook = await getPlaybook();
    const rec0 = await getLead(key);
    let out;
    try {
        out = await aiGenerate({ system: SYSTEM, prompt: researchPrompt(lead, contactRecord, rec0?.contact, signals, playbook), schema: SCHEMA, maxTokens: 4000 });
    } catch (err) {
        await withLead(key, (rec) => {
            if (!rec) return null;
            rec.stage = 'error';
            rec.error = err?.message || String(err);
            logTo(rec, 'BeeBird', `Research failed: ${rec.error}`);
            return rec;
        });
        console.error(`[beebird] research failed for ${key}:`, err?.message || err);
        return;
    }
    const j = out.json || {};
    const emails = (Array.isArray(j.emails) ? j.emails : []).slice(0, 3);
    while (emails.length < 3) emails.push({ subject: '', body: '' });
    const ideas = (Array.isArray(j.pitch?.ideas) ? j.pitch.ideas : []).slice(0, 3).map((i) => ({ title: clip(i?.title, 120), body: clip(i?.body, PITCH_MAX) }));
    await withLead(key, (rec) => {
        if (!rec) return null;
        const b = j.brief || {};
        rec.brief = {
            whyNow: clip(b.whyNow, 1200), decisionMaker: clip(b.decisionMaker, 600), fit: clip(b.fit, 800), offer: clip(b.offer, 800),
            angle: clip(b.angle, 800), risks: clip(b.risks, 800), questions: (Array.isArray(b.questions) ? b.questions : []).slice(0, 5).map((q) => clip(q, 300)),
            at: Date.now(), model: out.model,
        };
        // files staff attached stay on the same email when BeeBird writes again
        const kept = Object.fromEntries((rec.steps || []).map((s) => [s.n, s.attachments || []]));
        rec.steps = emails.map((e, i) => ({
            n: i + 1, day: STEP_DAYS[i],
            subject: i === 0 ? clip(e.subject, SUBJECT_MAX) : '',
            body: clip(e.body, BODY_MAX),
            status: 'draft',
            attachments: kept[i + 1] || [],
        }));
        rec.pitch = {
            ...(rec.pitch || {}),
            headline: clip(j.pitch?.headline, 160), intro: clip(j.pitch?.intro, PITCH_MAX), ideas,
            proof: clip(j.pitch?.proof, PITCH_MAX), closing: clip(j.pitch?.closing, 400),
            published: false,
        };
        rec.stage = 'review';
        rec.error = '';
        rec.playbookReady = playbookReady(playbook);
        logTo(rec, 'BeeBird', `Wrote the brief, 3 emails and a pitch page (${out.model})`);
        return rec;
    });
}

/** Hands a lead to BeeBird (or has it research again). Research runs in the background. */
export async function assign(user, { lead, leadState, contactRecord, signals, again = false }) {
    const me = user.email.toLowerCase();
    let started = false;
    const rec = await withLead(lead.key, async (cur) => {
        if (cur && !again && cur.stage !== 'error') return null;               // already assigned
        if (cur && ['approved', 'running'].includes(cur.stage)) throw new Error('busy');
        const next = cur ? { ...cur } : { key: lead.key, company: lead.company, owner: me, assignedBy: me, assignedAt: Date.now(), log: [] };
        next.company = lead.company;
        next.stage = 'researching';
        next.error = '';
        if (!next.contact) {
            const c = pickContact(contactRecord);
            if (c) next.contact = { ...c, check: null };
        }
        if (!next.pitch?.slug) next.pitch = { ...(next.pitch || {}), slug: await newSlug(lead.company, lead.key), views: 0, viewLog: [] };
        if (next.reply && again) next.reply = null;
        logTo(next, by(user), again ? 'Asked BeeBird to research again' : 'Assigned to BeeBird');
        started = true;
        return next;
    });
    if (!started) return rec;
    // the lead gets an owner if it has none
    if (!leadState?.owner) await updateLead(user, { key: lead.key, company: lead.company, owner: me }).catch(() => {});
    // check the address while the AI writes (it's saved, so it costs nothing twice)
    if (rec.contact?.email && !rec.contact.check) {
        checkEmail(rec.contact.email).then((check) => withLead(lead.key, (r) => {
            if (!r?.contact || r.contact.email !== check.email) return null;
            r.contact.check = check;
            return r;
        })).catch(() => {});
    }
    research(lead.key, user, lead, contactRecord, signals).catch((err) => console.error('[beebird] research crashed:', err));
    return rec;
}

/* ---------- edits while waiting for approval (or before a follow-up goes) ---------- */

const editable = (rec) => rec && ['review', 'approved', 'running', 'error'].includes(rec.stage);

export async function setContact(user, key, { email, name, title }) {
    const e = String(email || '').trim().toLowerCase();
    if (!okEmail(e)) throw new Error('bad_email');
    const check = await checkEmail(e);
    return withLead(key, (rec) => {
        if (!editable(rec)) throw new Error('not_editable');
        if (rec.steps?.some((s) => s.status === 'sent')) throw new Error('already_sent');
        rec.contact = { name: clip(name, 120), title: clip(title, 160), email: e, check };
        logTo(rec, by(user), `Contact set to ${title ? `${clip(title, 60)}, ` : ''}${e} (${check.verdict})`);
        return rec;
    });
}

export async function recheckContact(user, key) {
    const rec = await getLead(key);
    if (!rec?.contact?.email) throw new Error('no_contact');
    const check = await checkEmail(rec.contact.email, { fresh: true });
    return withLead(key, (r) => {
        if (!r?.contact || r.contact.email !== check.email) return null;
        r.contact.check = check;
        logTo(r, by(user), `Checked ${check.email}: ${check.verdict}`);
        return r;
    });
}

export async function editStep(user, key, n, { subject, body }) {
    return withLead(key, (rec) => {
        if (!editable(rec)) throw new Error('not_editable');
        const step = rec.steps?.find((s) => s.n === Number(n));
        if (!step) throw new Error('bad_step');
        if (step.status === 'sent') throw new Error('already_sent');
        if (subject !== undefined && step.n === 1) step.subject = clip(subject, SUBJECT_MAX);
        if (body !== undefined) step.body = clip(body, BODY_MAX);
        step.editedBy = by(user);
        return rec;
    });
}

/** Puts a file from the team's list on one email (it goes as an attachment) */
export async function attachFile(user, key, n, fileId) {
    const file = okFileId(fileId) ? await readFile(fileId) : null;
    if (!file) throw new Error('file_missing');
    return withLead(key, (rec) => {
        if (!editable(rec)) throw new Error('not_editable');
        const step = rec.steps?.find((s) => s.n === Number(n));
        if (!step) throw new Error('bad_step');
        if (['sent', 'skipped', 'failed'].includes(step.status)) throw new Error('already_sent');
        step.attachments ||= [];
        if (step.attachments.some((a) => a.id === file.id)) return null;
        if (step.attachments.length >= FILES_PER_EMAIL) throw new Error('too_many_files');
        step.attachments.push({ id: file.id, name: file.name, type: file.type, size: file.size });
        logTo(rec, by(user), `Attached ${file.name} to email ${step.n}`);
        return rec;
    });
}

export async function detachFile(user, key, n, fileId) {
    return withLead(key, (rec) => {
        if (!editable(rec)) throw new Error('not_editable');
        const step = rec.steps?.find((s) => s.n === Number(n));
        if (!step) throw new Error('bad_step');
        if (step.status === 'sent') throw new Error('already_sent');
        const gone = (step.attachments || []).find((a) => a.id === fileId);
        if (!gone) return null;
        step.attachments = step.attachments.filter((a) => a.id !== fileId);
        logTo(rec, by(user), `Removed ${gone.name} from email ${step.n}`);
        return rec;
    });
}

export async function editPitch(user, key, p) {
    return withLead(key, (rec) => {
        if (!editable(rec)) throw new Error('not_editable');
        const cur = rec.pitch || {};
        if (p.headline !== undefined) cur.headline = clip(p.headline, 160);
        if (p.intro !== undefined) cur.intro = clip(p.intro, PITCH_MAX);
        if (p.proof !== undefined) cur.proof = clip(p.proof, PITCH_MAX);
        if (p.closing !== undefined) cur.closing = clip(p.closing, 400);
        if (Array.isArray(p.ideas)) cur.ideas = p.ideas.slice(0, 3).map((i) => ({ title: clip(i?.title, 120), body: clip(i?.body, PITCH_MAX) }));
        rec.pitch = cur;
        return rec;
    });
}

/* ---------- approval ---------- */

/**
 * The staff member approves the whole sequence; it will go from their own mailbox
 * (whoever approves becomes the sender). Every check runs again just before each send.
 */
export async function approve(user, key) {
    const me = user.email.toLowerCase();
    if (!(await mailboxReady(me))) throw new Error('mailbox');
    const rec = await getLead(key);
    if (!rec || rec.stage !== 'review') throw new Error('not_ready');
    if (!rec.contact?.email) throw new Error('no_contact');
    if (await isOptedOut(rec.contact.email)) throw new Error('opted_out');
    let check = rec.contact.check;
    if (!check || check.verdict === 'unknown') check = await checkEmail(rec.contact.email, { fresh: check?.verdict === 'unknown' });
    if (!canSend(check)) throw new Error('bad_address');
    if (!rec.steps?.[0]?.subject || rec.steps.some((s) => !s.body.trim())) throw new Error('empty_email');
    if (/\{(?!first_name\}|pitch_link\})[^}]*\}/.test(rec.steps.map((s) => s.subject + s.body).join(' '))) throw new Error('placeholder');
    for (const s of rec.steps) for (const a of s.attachments || []) if (!(await readFile(a.id))) throw new Error('file_missing');
    const files = rec.steps.reduce((n, s) => n + (s.attachments?.length || 0), 0);
    const out = await withLead(key, (r) => {
        if (!r || r.stage !== 'review') throw new Error('not_ready');
        r.contact.check = check;
        r.owner = me;
        r.ownerName = clip(user.name, 120);
        r.approvedBy = me;
        r.approvedAt = Date.now();
        r.stage = 'approved';
        r.pitch.published = true;
        for (const s of r.steps) if (s.status === 'draft') s.status = 'approved';
        logTo(r, by(user), `Approved: 3 emails to ${r.contact.email} from ${me}${files ? ` with ${files} attachment${files > 1 ? 's' : ''}` : ''}, pitch page published`);
        return r;
    });
    // the first email goes now if it can (office hours, under the cap); otherwise at the next tick
    await sendDue(key).catch((err) => console.error('[beebird] send after approval failed:', err?.message || err));
    return getLead(key);
}

export async function stop(user, key, why = 'Stopped by staff') {
    return withLead(key, (rec) => {
        if (!rec) throw new Error('not_found');
        for (const s of rec.steps || []) if (s.status !== 'sent') s.status = 'skipped';
        if (rec.stage !== 'replied') rec.stage = 'stopped';
        logTo(rec, by(user), why);
        return rec;
    });
}

/** The contact asked not to be emailed: never again, by anyone, and the pitch page closes */
export async function optOutContact(user, key) {
    const rec = await getLead(key);
    if (!rec?.contact?.email) throw new Error('no_contact');
    await optOut(rec.contact.email, by(user), `Lead ${rec.company}`);
    return withLead(key, (r) => {
        for (const s of r.steps || []) if (s.status !== 'sent') s.status = 'skipped';
        if (r.pitch) r.pitch.published = false;
        r.stage = r.stage === 'replied' ? 'replied' : 'stopped';
        logTo(r, by(user), `${r.contact.email} won’t be emailed again`);
        return r;
    });
}

export async function markHandled(user, key) {
    return withLead(key, (rec) => {
        if (!rec?.reply) return null;
        rec.reply.handled = true;
        rec.reply.handledBy = by(user);
        logTo(rec, by(user), 'Took over the reply');
        return rec;
    });
}

/* ---------- sending ---------- */

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const linkify = (s) => s.replace(/https?:\/\/[^\s<]+[^\s<.,;:!?)]/g, (u) => `<a href="${u}">${u}</a>`);

/** The text staff approved, as the email that goes out */
export function renderEmail(rec, step, senderName, signoff) {
    const fill = (t) => t
        .replace(/\{first_name\}/g, firstName(rec.contact?.name) || 'there')
        .replace(/\{pitch_link\}/g, rec.pitch?.slug && rec.pitch.published ? pitchUrl(rec.pitch.slug) : '');
    const sign = (signoff || DEFAULT_SIGNOFF).replace(/\{name\}/g, senderName || '');
    const text = `${fill(step.body).trim()}\n\n${sign}`;
    const html = text.split(/\n{2,}/).map((p) => `<p style="margin:0 0 14px">${linkify(esc(p)).replace(/\n/g, '<br>')}</p>`).join('');
    const footer = '<p style="margin:18px 0 0;color:#8a8f99;font-size:12px">Not the right person, or not interested? Just reply and say so, and I won’t write again.</p>';
    return {
        subject: fill(step.subject || ''),
        text,
        html: `<div style="font-family:Segoe UI,Arial,sans-serif;font-size:15px;line-height:1.55;color:#0a0a0f">${html}${footer}</div>`,
    };
}

/** Why a send can't happen right now, or '' when it can */
async function blocker(rec) {
    if (await isPaused()) return 'paused';
    if (!inOfficeHours()) return 'hours';
    if (!(await mailboxReady(rec.owner))) return 'mailbox';
    if ((await sentToday(rec.owner)) >= dailyCap()) return 'cap';
    if (await isOptedOut(rec.contact?.email)) return 'opted_out';
    if (!canSend(rec.contact?.check)) return 'bad_address';
    return '';
}

export const WAIT_TEXT = {
    paused: 'BeeBird is paused', hours: 'waiting for office hours (Mon–Sat, 10 am–6 pm)', mailbox: 'the sender’s Outlook needs connecting again',
    cap: 'today’s limit for this mailbox is reached', opted_out: 'this person asked not to be emailed', bad_address: 'the address didn’t pass its check',
};

/** Sends the next email that's due for one lead, if any. One email per lead per call. */
export async function sendDue(key) {
    const rec = await getLead(key);
    if (!rec || !['approved', 'running'].includes(rec.stage)) return null;
    const first = rec.steps?.[0];
    const next = rec.steps?.find((s) => s.status === 'approved');
    if (!next) return null;
    const due = next.n === 1 ? rec.approvedAt : (first.sentAt || Infinity) + next.day * DAY;
    if (Date.now() < due) return null;
    // a follow-up waits for a fresh look at the inbox: anyone who answered gets no more
    if (next.n > 1 && (await checkReplies(key))?.stage === 'replied') return null;
    const why = await blocker(rec);
    if (why) {
        if (rec.waiting !== why) await withLead(key, (r) => { if (!r) return null; r.waiting = why; return r; });
        return { waiting: WAIT_TEXT[why] };
    }
    const playbook = await getPlaybook();
    const senderName = rec.ownerName || rec.owner.split('@')[0].replace(/[._-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    const mail = renderEmail(rec, next, senderName, playbook.signoff);
    let sent;
    try {
        // the attached files, read fresh; one that was removed stops the send and asks a person
        const files = [];
        for (const a of next.attachments || []) {
            const f = await readFile(a.id);
            if (!f) throw new Error(`the attachment ${a.name} was removed`);
            files.push({ name: a.name, type: f.type, data: f.data });
        }
        const fresh = () => sendMail(rec.owner, {
            to: { email: rec.contact.email, name: rec.contact.name || undefined },
            subject: next.n === 1 ? mail.subject : `Re: ${renderEmail(rec, first, senderName, playbook.signoff).subject}`,
            html: mail.html,
            files,
        });
        if (next.n === 1 || !first.internetMessageId) sent = await fresh();
        else {
            // the first email was deleted from Sent Items: the follow-up goes as a new email with "Re:"
            try { sent = await replyInThread(rec.owner, first.internetMessageId, { html: mail.html, files }); } catch (err) {
                if (err?.message !== 'thread_gone') throw err;
                sent = await fresh();
            }
        }
    } catch (err) {
        await withLead(key, (r) => {
            const s = r.steps.find((x) => x.n === next.n);
            s.error = err?.message || String(err);
            s.tries = (s.tries || 0) + 1;
            // three failures in a row: stop and ask a person
            if (s.tries >= 3) { s.status = 'failed'; r.stage = 'error'; r.error = `Email ${s.n} couldn’t be sent: ${s.error}`; }
            logTo(r, 'BeeBird', `Email ${s.n} didn’t send: ${s.error}`);
            return r;
        });
        throw err;
    }
    await countSent(rec.owner);
    const saved = await withLead(key, (r) => {
        const s = r.steps.find((x) => x.n === next.n);
        Object.assign(s, { status: 'sent', sentAt: sent.sentAt, conversationId: sent.conversationId, internetMessageId: sent.internetMessageId, error: '' });
        if (s.n === 1) r.conversationId = sent.conversationId;
        r.waiting = '';
        r.stage = r.steps.some((x) => x.status === 'approved') ? 'running' : 'finished';
        r.lastSentAt = sent.sentAt;
        logTo(r, 'BeeBird', `Sent email ${s.n} to ${r.contact.email}`);
        return r;
    });
    if (next.n === 1) {
        await updateLead({ name: 'BeeBird', email: rec.owner }, { key, company: rec.company, status: 'contacted', nextStep: 'BeeBird is following up; reply comes to your inbox' })
            .catch(() => {});
    }
    console.info(`[beebird] sent email ${next.n} for ${key} from ${rec.owner}`);
    return saved;
}

/* ---------- replies ---------- */

const RULES = [
    ['opt_out', /\b(unsubscribe|remove me|take me off|stop (emailing|writing|contacting)|do not (contact|email|write)|don'?t (contact|email|write)|not interested|no,? thanks?|no thank you|please stop)\b/i],
    ['not_now', /\b(not (right )?now|maybe later|next (quarter|year|month)|in a few (weeks|months)|after (diwali|pongal|the (launch|quarter|festive))|circle back|reach out (later|again)|not at the moment|no budget)\b/i],
    ['interested', /\b(interested|let'?s (talk|connect|discuss|meet|chat|speak)|call me|give me a call|schedule|set up (a )?(call|meeting)|book (a )?(call|slot)|send (me |us )?(the |your )?(details|proposal|deck|credentials|portfolio|pricing|rates|quote)|what (are|is|would be) your (rates|pricing|cost|fees?)|sounds (good|interesting)|happy to (talk|chat|connect|meet)|when are you (free|available))\b/i],
];
export const REPLY_LABEL = { interested: 'Interested', question: 'Has a question', not_now: 'Not now', opt_out: 'Don’t contact again', reply: 'Replied', auto: 'Automatic reply' };

/** What a reply means. Rules only, unless BeeBird runs on Claude (Gemini's free tier must not see client emails). */
async function readReply(text) {
    let kind = 'reply';
    for (const [k, re] of RULES) if (re.test(text)) { kind = k; break; }
    let summary = '';
    const ai = await aiStatus().catch(() => null);
    if (ai?.ready && ai.provider === 'claude') {
        try {
            const out = await aiGenerate({
                system: 'You sort replies to an agency’s sales emails. Be literal: if unsure, say "reply".',
                prompt: `A company replied to our email:\n"""\n${text.slice(0, 3000)}\n"""\nSay what they mean: kind is one of interested, question, not_now, opt_out, reply. summary: one plain sentence for our staff.`,
                schema: S({ kind: { type: 'string', enum: ['interested', 'question', 'not_now', 'opt_out', 'reply'] }, summary: str }),
                maxTokens: 400,
            });
            if (REPLY_LABEL[out.json?.kind]) kind = out.json.kind;
            summary = clip(out.json?.summary, 300);
        } catch { /* the rules' answer stands */ }
    }
    return { kind, summary };
}

/** Looks for replies in a lead's thread; the first real reply stops the sequence */
export async function checkReplies(key) {
    const rec = await getLead(key);
    if (!rec?.conversationId || !['running', 'finished', 'approved'].includes(rec.stage)) return rec;
    if (Date.now() - (rec.lastSentAt || 0) > REPLY_WATCH_MS) return rec;
    const since = rec.steps?.[0]?.sentAt || 0;
    let found;
    try { found = await repliesIn(rec.owner, rec.conversationId, since); } catch (err) {
        console.error(`[beebird] reading replies for ${key} failed:`, err?.message || err);
        return rec;
    }
    const seen = new Set(rec.seenReplies || []);
    const fresh = found.filter((m) => !seen.has(m.id));
    if (!fresh.length) return rec;
    const real = fresh.find((m) => !m.auto);
    const meaning = real ? await readReply(`${real.subject}\n${real.preview}`) : null;
    const out = await withLead(key, (r) => {
        r.seenReplies = [...(r.seenReplies || []), ...fresh.map((m) => m.id)].slice(-50);
        for (const m of fresh.filter((x) => x.auto)) logTo(r, 'BeeBird', `Automatic reply from ${m.from} (${clip(m.subject, 80)}); follow-ups carry on`);
        if (real) {
            for (const s of r.steps || []) if (s.status === 'approved') s.status = 'skipped';
            r.stage = 'replied';
            r.reply = { id: real.id, at: real.at, from: real.from, fromName: real.fromName, subject: clip(real.subject, 200), preview: clip(real.preview, 1000), webLink: real.webLink || '', kind: meaning.kind, summary: meaning.summary, handled: false };
            logTo(r, 'BeeBird', `${REPLY_LABEL[meaning.kind]}: reply from ${real.from}. Follow-ups stopped.`);
        }
        return r;
    });
    if (real) {
        if (meaning.kind === 'opt_out') await optOut(real.from, 'BeeBird', `Replied to ${rec.company}: ${clip(real.preview, 120)}`).catch(() => {});
        const step = meaning.kind === 'interested' ? 'talks' : null;
        await updateLead({ name: 'BeeBird', email: rec.owner }, {
            key, company: rec.company, ...(step ? { status: step } : {}),
            nextStep: meaning.kind === 'opt_out' ? 'They asked not to be contacted' : `Answer their reply (${REPLY_LABEL[meaning.kind].toLowerCase()})`,
        }).catch(() => {});
    }
    return out;
}

/* ---------- the tick ---------- */

const t = globalThis.__bbTick || (globalThis.__bbTick = { running: null, lastAt: 0 });

/** One round over every lead: replies first, then what's due. Returns what happened. */
export async function tick() {
    if (t.running) return t.running;
    t.running = (async () => {
        const report = { at: Date.now(), checked: 0, sent: 0, replies: 0, waiting: 0, errors: 0 };
        const recs = (await allLeads()).filter((r) => ['approved', 'running', 'finished'].includes(r.stage));
        for (const r of recs) {
            try {
                report.checked++;
                if (r.stage !== 'approved') {
                    const after = await checkReplies(r.key);
                    if (after?.stage === 'replied' && r.stage !== 'replied') { report.replies++; continue; }
                }
                const res = await sendDue(r.key);
                if (res?.waiting) report.waiting++;
                else if (res) report.sent++;
            } catch (err) {
                report.errors++;
                console.error(`[beebird] tick failed for ${r.key}:`, err?.message || err);
            }
        }
        t.lastAt = Date.now();
        return report;
    })();
    try { return await t.running; } finally { t.running = null; }
}

export const lastTickAt = () => t.lastAt;

/** Runs a tick in the background if none ran in the last few minutes (staff page loads call this) */
export function maybeTick(minMs = 5 * 60 * 1000) {
    if (t.running || Date.now() - t.lastAt < minMs) return;
    t.lastAt = Date.now();
    tick().catch((err) => console.error('[beebird] tick failed:', err?.message || err));
}

/* ---------- pitch page visits ---------- */

/** A visit to a pitch page (not by staff). The owner hears about it, at most twice a day. */
export async function pitchViewed(key) {
    let alert = null;
    await withLead(key, (rec) => {
        if (!rec?.pitch?.published) return null;
        const p = rec.pitch;
        p.views = (p.views || 0) + 1;
        p.lastViewAt = Date.now();
        p.viewLog = [...(p.viewLog || []), Date.now()].slice(-30);
        if (!p.alertedAt || Date.now() - p.alertedAt > 12 * 3600 * 1000) { p.alertedAt = Date.now(); alert = rec; }
        return rec;
    });
    if (alert?.owner && (await mailboxReady(alert.owner).catch(() => false))) {
        const radar = `${SITE_URL}/staff/radar?q=${encodeURIComponent(alert.company)}`;
        await sendMail(alert.owner, {
            to: alert.owner,
            subject: `${alert.company} is looking at your pitch page`,
            html: `<div style="font-family:Segoe UI,Arial,sans-serif;font-size:15px;line-height:1.5;color:#0a0a0f"><p>Someone at <b>${esc(alert.company)}</b> just opened the page BeeBird made for them (${alert.pitch.views} ${alert.pitch.views === 1 ? 'visit' : 'visits'} so far).</p><p>A good moment for a call or a short note. <a href="${radar}">Open the lead</a></p></div>`,
        }).catch((err) => console.error('[beebird] view alert failed:', err?.message || err));
    }
}
