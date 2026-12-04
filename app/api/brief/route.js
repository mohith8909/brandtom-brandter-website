import { SERVICES, CONTACT, OFFICES } from '@/components/site';
import { sendMail, mailConfigured } from '@/lib/mail';
import {
    BRIEF_RECIPIENTS, BUDGETS, TIMELINES, REPLY_BY, OTHER_SERVICE, HEARD_FROM, FILES,
    LIMITS, EMAIL_RE, PHONE_RE, fileOk, formatBytes, briefText,
} from '@/lib/brief';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/*
 * Receives a project brief (and any attached files) from the Contact Us form, emails it
 * to the team, then emails the client a copy.
 *
 * How mail is sent is in lib/mail.js: GoDaddy's built-in email gateway on the live site
 * (nothing to set up), or a mail login elsewhere, set on the server (.env.local locally):
 *   BRIEF_SMTP_USER   the Gmail address that sends the briefs
 *   BRIEF_SMTP_PASS   a Gmail "app password" for that address (not the normal password)
 *   BRIEF_SMTP_HOST / BRIEF_SMTP_PORT   only if not using Gmail (default smtp.gmail.com:465)
 *   BRIEF_TO          where briefs go, comma-separated (default: BRIEF_RECIPIENTS in lib/brief.js)
 * If sending fails, the route answers with an error and the form offers to send the
 * brief by WhatsApp or email instead, so no brief is lost.
 */

const SERVICE_NAMES = new Set([...SERVICES.map((s) => s.name), OTHER_SERVICE]);
const MIN_FILL_MS = 4000; // people take longer than this; bots don't

// A few briefs per visitor per 10 minutes is plenty
const hits = globalThis.__bbBriefHits || (globalThis.__bbBriefHits = new Map());
const rateLimited = (ip) => {
    const now = Date.now();
    const recent = (hits.get(ip) || []).filter((t) => now - t < 10 * 60 * 1000);
    if (hits.size > 5000) hits.clear();
    if (recent.length >= 5) { hits.set(ip, recent); return true; }
    recent.push(now);
    hits.set(ip, recent);
    return false;
};

const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const json = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function clean(body) {
    const b = {
        name: str(body.name, LIMITS.name),
        brand: str(body.brand, LIMITS.brand),
        services: Array.isArray(body.services) ? body.services.filter((s) => SERVICE_NAMES.has(s)).slice(0, 9) : [],
        project: str(body.project, LIMITS.project),
        budget: BUDGETS.includes(body.budget) ? body.budget : '',
        timeline: TIMELINES.includes(body.timeline) ? body.timeline : '',
        email: str(body.email, LIMITS.email),
        phone: str(body.phone, LIMITS.phone),
        replyBy: REPLY_BY.includes(body.replyBy) ? body.replyBy : 'Email',
        heardFrom: HEARD_FROM.includes(body.heardFrom) ? body.heardFrom : '',
    };
    const problems = [];
    if (!b.name) problems.push('name');
    if (!b.services.length) problems.push('services');
    if (b.project.length < 10) problems.push('project');
    if (!b.budget) problems.push('budget');
    if (!b.timeline) problems.push('timeline');
    if (!EMAIL_RE.test(b.email)) problems.push('email');
    if (b.phone && !PHONE_RE.test(b.phone)) problems.push('phone');
    if ((b.replyBy === 'Call' || b.replyBy === 'WhatsApp') && !b.phone) problems.push('phone');
    return { brief: b, problems };
}

/* ---------- email layout ---------- */

const rows = (b, files) => [
    ['Name', b.name],
    b.brand && ['Brand', b.brand],
    ['Services', b.services.join(', ')],
    ['Project', b.project],
    ['Budget', b.budget],
    ['Timeline', b.timeline],
    ['Email', b.email],
    b.phone && ['Phone', b.phone],
    ['Prefers', b.replyBy],
    b.heardFrom && ['Heard about us', b.heardFrom],
    files.length > 0 && ['Files', files.map((f) => `${f.filename} (${formatBytes(f.content.length)})`).join(', ')],
].filter(Boolean);

const LABEL = 'padding:10px 14px 10px 0;vertical-align:top;white-space:nowrap;font-size:12px;letter-spacing:.1em;text-transform:uppercase;color:#888;border-top:1px solid #eee';
const VALUE = 'padding:10px 0;vertical-align:top;white-space:pre-wrap;border-top:1px solid #eee';
const table = (list) =>
    `<table style="width:100%;border-collapse:collapse;font-size:15px">${list
        .map(([k, v]) => `<tr><td style="${LABEL}">${escapeHtml(k)}</td><td style="${VALUE}">${escapeHtml(v)}</td></tr>`)
        .join('')}</table>`;

const shell = (inner) =>
    `<div style="background:#f4f1ec;padding:28px 12px;font-family:Arial,Helvetica,sans-serif;color:#111">` +
    `<div style="max-width:600px;margin:0 auto;background:#fff;border-radius:16px;overflow:hidden">` +
    `<div style="height:6px;background:#FF3325;background:linear-gradient(90deg,#FF3325,#AE2A73 30%,#792784 50%,#00A3EA 72%,#8FD73A)"></div>` +
    `<div style="padding:30px 30px 26px;font-size:15px;line-height:1.6">${inner}</div></div></div>`;

const eyebrow = (text) => `<p style="margin:0 0 6px;font-size:12px;letter-spacing:.16em;text-transform:uppercase;color:#FF3325"><b>${text}</b></p>`;

/* ---------- request ---------- */

// The brief and its files come as a multipart form; plain JSON also works (no files)
async function readRequest(request) {
    const type = request.headers.get('content-type') || '';
    if (!type.includes('multipart/form-data')) return { body: await request.json(), uploads: [] };
    const form = await request.formData();
    const body = JSON.parse(String(form.get('brief') || '{}'));
    const uploads = form.getAll('files').filter((f) => f && typeof f === 'object' && typeof f.arrayBuffer === 'function');
    return { body, uploads };
}

export async function POST(request) {
    // the form allows 10 MB of files; refuse anything far bigger before reading it
    if (Number(request.headers.get('content-length') || 0) > FILES.totalBytes + 1024 * 1024) {
        return json({ ok: false, error: 'files_too_big' }, 413);
    }
    let body, uploads;
    try { ({ body, uploads } = await readRequest(request)); } catch { return json({ ok: false, error: 'bad_request' }, 400); }
    if (!body || typeof body !== 'object') return json({ ok: false, error: 'bad_request' }, 400);

    // Spam checks. Bots get a normal-looking "sent" so they don't learn anything.
    if (body.website) return json({ ok: true });
    const started = Number(body.startedAt);
    if (!started || Date.now() - started < MIN_FILL_MS) return json({ ok: true });

    const ip = (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'local';
    if (rateLimited(ip)) return json({ ok: false, error: 'too_many' }, 429);

    const { brief, problems } = clean(body);
    if (problems.length) return json({ ok: false, error: 'invalid', fields: problems }, 422);

    if (uploads.length > FILES.max) return json({ ok: false, error: 'too_many_files' }, 422);
    const attachments = [];
    let total = 0;
    for (const file of uploads) {
        const filename = String(file.name || 'file').replace(/[\\/\r\n"]/g, '_').slice(0, 120);
        if (!fileOk(filename)) return json({ ok: false, error: 'bad_file' }, 422);
        const content = Buffer.from(await file.arrayBuffer());
        if (content.length > FILES.fileBytes) return json({ ok: false, error: 'files_too_big' }, 413);
        total += content.length;
        if (total > FILES.totalBytes) return json({ ok: false, error: 'files_too_big' }, 413);
        attachments.push({ filename, content });
    }

    if (!mailConfigured()) {
        console.warn('[brief] no way to send email is set up; brief not emailed.');
        return json({ ok: false, error: 'not_configured' }, 503);
    }

    const team = process.env.BRIEF_TO
        ? process.env.BRIEF_TO.split(',').map((a) => a.trim()).filter(Boolean)
        : BRIEF_RECIPIENTS;
    const text = briefText({ ...brief, files: attachments.map((a) => a.filename) });
    const who = brief.brand ? `${brief.name} (${brief.brand})` : brief.name;
    const list = rows(brief, attachments);

    // 1. The brief, with its files, to the team. Replying answers the client.
    try {
        const sent = await sendMail({
            fromName: 'Brandtom & Brandter website',
            to: team,
            replyTo: brief.email,
            subject: `New project brief: ${who}`,
            text: `A new project brief from the website.\n\n${text}\n\nReply to this email to answer ${brief.name} directly.\n`,
            html: shell(
                `${eyebrow('New project brief')}<h1 style="margin:0 0 18px;font-size:24px;line-height:1.2">${escapeHtml(who)}</h1>` +
                `${table(list)}<p style="margin:20px 0 0;color:#666;font-size:13px">Reply to this email to answer ${escapeHtml(brief.name)} directly.</p>`,
            ),
            attachments,
        });
        console.info(`[brief] sent to the team via ${sent.via}${sent.from ? ` from ${sent.from}` : ''}`);
    } catch (err) {
        if (err?.code === 'not_configured') {
            console.warn('[brief] no way to send email is set up; brief not emailed.');
            return json({ ok: false, error: 'not_configured' }, 503);
        }
        console.error('[brief] could not send:', err?.message || err);
        return json({ ok: false, error: 'send_failed' }, 502);
    }

    // 2. A copy for the client. If only this fails, the brief still reached the team.
    let copySent = false;
    try {
        const first = brief.name.split(/\s+/)[0];
        await sendMail({
            fromName: 'Brandtom & Brandter',
            to: brief.email,
            replyTo: team[0], // replies reach the team's main inbox
            subject: `We’ve got your brief, ${first}`,
            text:
                `Hi ${first},\n\nThank you for telling us about your project. Your brief is with our team, and we’ll get back to you soon.\n\n` +
                `Here’s a copy for your records:\n\n${text}\n\nNeed to add something? Just reply to this email.\n\n` +
                `Brandtom & Brandter\n${CONTACT.phone} · ${CONTACT.email}\n${OFFICES.map((o) => `${o.city}: ${o.address} · ${o.phone}`).join('\n')}\n`,
            html: shell(
                `${eyebrow('Brandtom &amp; Brandter')}<h1 style="margin:0 0 14px;font-size:26px;line-height:1.2">We’ve got your brief, ${escapeHtml(first)}.</h1>` +
                `<p style="margin:0 0 20px">Thank you for telling us about your project. It’s with our team now, and we’ll get back to you soon. Here’s a copy for your records:</p>` +
                `${table(list)}<p style="margin:22px 0 0">Need to add something? Just reply to this email.</p>` +
                `<p style="margin:22px 0 0;padding-top:18px;border-top:1px solid #eee;color:#666;font-size:13px"><b style="color:#111">Brandtom &amp; Brandter</b><br>` +
                `${escapeHtml(CONTACT.phone)} · <a href="mailto:${CONTACT.email}" style="color:#FF3325">${CONTACT.email}</a><br>${OFFICES.map((o) => `${o.city}: ${escapeHtml(o.address)} · ${escapeHtml(o.phone)}`).join('<br>')}</p>`,
            ),
        });
        copySent = true;
    } catch (err) {
        console.error('[brief] could not send the client copy:', err?.message || err);
    }
    return json({ ok: true, copySent });
}
