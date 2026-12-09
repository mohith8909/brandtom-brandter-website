/*
 * BeeBird ↔ Outlook: each staff member connects their own Microsoft 365 mailbox once,
 * and BeeBird sends (and, later, reads replies) as them through Microsoft Graph.
 * Server only.
 *
 * It uses the same app registration as staff sign-in (MS_TENANT_ID, MS_CLIENT_ID,
 * MS_CLIENT_SECRET) and the same return address (/api/staff/callback). The app needs
 * these Microsoft Graph *delegated* permissions, with admin consent granted:
 *   User.Read, Mail.Send, Mail.ReadWrite, offline_access
 * Delegated means BeeBird can only use the mailbox of someone who connected it
 * themselves, and only while they stay connected.
 *
 * What is saved, per person (bb_kv "beebird:outlook:<email>"): the mailbox address,
 * when it was connected, the last problem, and Microsoft's refresh key, encrypted
 * (lib/beebird/vault.js). Access keys live in memory only, for under an hour.
 */
import crypto from 'crypto';
import { authConfig, sign, verify, callbackUrl } from '@/lib/staff/auth';
import { kvGet, kvSet } from '@/lib/staff/pipeline';
import { seal, open, vaultReady } from './vault';

export const OUTLOOK_FLOW_COOKIE = 'bb_beebird_flow';
const SCOPES = ['offline_access', 'https://graph.microsoft.com/User.Read', 'https://graph.microsoft.com/Mail.Send', 'https://graph.microsoft.com/Mail.ReadWrite'].join(' ');
const GRAPH = 'https://graph.microsoft.com/v1.0';
const kvKey = (email) => `beebird:outlook:${email.toLowerCase()}`;

const g = globalThis.__bbOutlook || (globalThis.__bbOutlook = { tokens: new Map(), refreshing: new Map() });

/** Whether Outlook connections can work on this server at all, and why not */
export function outlookSetup() {
    const cfg = authConfig();
    if (!cfg.ready) return { ready: false, reason: 'Microsoft sign-in isn’t set up on the server (MS_TENANT_ID, MS_CLIENT_ID, MS_CLIENT_SECRET).' };
    if (!vaultReady()) return { ready: false, reason: 'BEEBIRD_SECRET_KEY (or STAFF_SESSION_SECRET) must be set, 32+ characters, to keep mailbox keys encrypted.' };
    return { ready: true, reason: '' };
}

async function readRecord(email) {
    try { return JSON.parse((await kvGet(kvKey(email))) || 'null'); } catch { return null; }
}
const writeRecord = (email, rec) => kvSet(kvKey(email), rec ? JSON.stringify(rec) : '');

/** What the page shows: { connected, account, connectedAt, lastSentAt, problem } */
export async function outlookStatus(email) {
    const rec = await readRecord(email);
    if (!rec?.token) return { connected: false, problem: rec?.problem || '' };
    return { connected: true, account: rec.account, connectedAt: rec.connectedAt, lastSentAt: rec.lastSentAt || null, problem: rec.problem || '' };
}

/* ---------- connecting: the Microsoft round trip ---------- */

/** Microsoft's consent page address, plus the short-lived cookie that ties the return to it */
export function startConnect(request, user) {
    const { tenant, clientId, secret } = authConfig();
    const b64 = (b) => Buffer.from(b).toString('base64url');
    const state = b64(crypto.randomBytes(18));
    const verifier = b64(crypto.randomBytes(32));
    const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
    const redirectUri = callbackUrl(request);
    const url = new URL(`https://login.microsoftonline.com/${tenant}/oauth2/v2.0/authorize`);
    url.search = new URLSearchParams({
        client_id: clientId,
        response_type: 'code',
        redirect_uri: redirectUri,
        response_mode: 'query',
        scope: SCOPES,
        state,
        code_challenge: challenge,
        code_challenge_method: 'S256',
        login_hint: user.email,
    }).toString();
    const flow = sign({ kind: 'outlook', state, verifier, redirectUri, email: user.email.toLowerCase(), exp: Date.now() + 10 * 60 * 1000 }, secret);
    return { url: url.toString(), flow };
}

/** True when this return from Microsoft belongs to an Outlook connection, not a sign-in */
export function isConnectReturn(request, flowCookie) {
    const flow = verify(flowCookie, authConfig().secret);
    return Boolean(flow && flow.kind === 'outlook' && flow.state === new URL(request.url).searchParams.get('state'));
}

async function tokenRequest(params) {
    const { tenant, clientId, clientSecret } = authConfig();
    const res = await fetch(`https://login.microsoftonline.com/${tenant}/oauth2/v2.0/token`, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, scope: SCOPES, ...params }),
        cache: 'no-store',
        signal: AbortSignal.timeout(15000),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.access_token) {
        const e = new Error(data.error === 'invalid_grant' ? 'reconnect' : data.error === 'consent_required' || data.error === 'invalid_scope' ? 'consent' : 'microsoft');
        e.detail = data.error_description?.split('\n')[0] || data.error || `HTTP ${res.status}`;
        throw e;
    }
    return data;
}

/**
 * Finishes connecting: swaps the code for keys, checks the mailbox belongs to the
 * signed-in staff member, and saves the refresh key encrypted. Throws an Error whose
 * message is a short code for the page: cancelled, expired, not_you, consent, microsoft.
 */
export async function finishConnect(request, flowCookie, user) {
    const params = new URL(request.url).searchParams;
    if (params.get('error')) {
        const err = params.get('error');
        throw new Error(err === 'access_denied' ? 'cancelled' : err === 'consent_required' || err === 'invalid_scope' ? 'consent' : 'microsoft');
    }
    const flow = verify(flowCookie, authConfig().secret);
    if (!flow || flow.kind !== 'outlook' || flow.state !== params.get('state')) throw new Error('expired');
    if (!user || user.email.toLowerCase() !== flow.email) throw new Error('not_you');

    const tokens = await tokenRequest({ grant_type: 'authorization_code', code: params.get('code') || '', redirect_uri: flow.redirectUri, code_verifier: flow.verifier });
    if (!tokens.refresh_token) throw new Error('consent');

    // the mailbox must be this staff member's own
    const me = await graphFetch(tokens.access_token, '/me?$select=mail,userPrincipalName,displayName');
    const account = String(me.mail || me.userPrincipalName || '').toLowerCase();
    if (account !== flow.email) throw new Error('not_you');

    await writeRecord(flow.email, { account, name: me.displayName || '', connectedAt: Date.now(), token: seal({ refresh: tokens.refresh_token }), problem: '' });
    g.tokens.set(flow.email, { access: tokens.access_token, exp: Date.now() + (Number(tokens.expires_in) || 3600) * 1000 - 120000 });
    console.info(`[beebird] Outlook connected: ${flow.email}`);
    return { account };
}

/** Forgets someone's mailbox key (they can connect again any time) */
export async function disconnect(email) {
    g.tokens.delete(email.toLowerCase());
    await writeRecord(email, null);
    console.info(`[beebird] Outlook disconnected: ${email}`);
}

/* ---------- using the mailbox ---------- */

/** A Microsoft Graph access key for someone's mailbox, refreshed when needed */
async function accessToken(email) {
    const who = email.toLowerCase();
    const cached = g.tokens.get(who);
    if (cached && cached.exp > Date.now()) return cached.access;
    if (g.refreshing.has(who)) return g.refreshing.get(who);
    const job = (async () => {
        const rec = await readRecord(who);
        const saved = rec?.token ? open(rec.token) : null;
        if (!saved?.refresh) throw new Error('not_connected');
        try {
            const t = await tokenRequest({ grant_type: 'refresh_token', refresh_token: saved.refresh });
            g.tokens.set(who, { access: t.access_token, exp: Date.now() + (Number(t.expires_in) || 3600) * 1000 - 120000 });
            // Microsoft hands out a new refresh key each time; keep the newest
            if (t.refresh_token && t.refresh_token !== saved.refresh) await writeRecord(who, { ...rec, token: seal({ refresh: t.refresh_token }), problem: '' });
            else if (rec.problem) await writeRecord(who, { ...rec, problem: '' });
            return t.access_token;
        } catch (err) {
            if (err.message === 'reconnect' || err.message === 'consent') {
                await writeRecord(who, { ...rec, problem: 'Microsoft asked for this mailbox to be connected again.' });
            }
            throw err;
        }
    })();
    g.refreshing.set(who, job);
    try { return await job; } finally { g.refreshing.delete(who); }
}

class GraphError extends Error {
    constructor(status, code, message) { super(`Outlook ${status}${code ? ` ${code}` : ''}${message ? `: ${message}` : ''}`); this.status = status; this.code = code; }
}

async function graphFetch(access, path, { method = 'GET', body } = {}) {
    const res = await fetch(`${GRAPH}${path}`, {
        method,
        headers: { authorization: `Bearer ${access}`, accept: 'application/json', ...(body ? { 'content-type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
        cache: 'no-store',
        signal: AbortSignal.timeout(20000),
    });
    if (res.status === 202 || res.status === 204) return {};
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new GraphError(res.status, data?.error?.code, data?.error?.message);
    return data;
}

/** Calls Graph as a staff member: graph(email, '/me/messages?$top=5') */
export async function graph(email, path, opts) {
    return graphFetch(await accessToken(email), path, opts);
}

const recipients = (list) => [].concat(list || []).filter(Boolean).map((a) => (typeof a === 'string' ? { emailAddress: { address: a } } : { emailAddress: { address: a.email, name: a.name } }));

// Files go onto the draft one at a time before it's sent (each under 3 MB, Graph's limit
// for this simple way of attaching). files: [{ name, type, data: Buffer }]
async function attachAll(who, messageId, files = []) {
    for (const f of files) {
        await graph(who, `/me/messages/${encodeURIComponent(messageId)}/attachments`, {
            method: 'POST',
            body: { '@odata.type': '#microsoft.graph.fileAttachment', name: f.name, contentType: f.type, contentBytes: Buffer.from(f.data).toString('base64') },
        }).catch(async (err) => {
            // don't leave a half-made draft in their Drafts folder; the send is tried again later
            await graph(who, `/me/messages/${encodeURIComponent(messageId)}`, { method: 'DELETE' }).catch(() => {});
            throw err;
        });
    }
}

/**
 * Sends an email from a staff member's own mailbox, and returns what's needed to
 * follow the conversation later: { conversationId, internetMessageId, sentAt }.
 * The message is made as a draft first, then sent, so its ids are known.
 */
export async function sendMail(email, { to, cc, subject, html, text, files }) {
    const who = email.toLowerCase();
    const draft = await graph(who, '/me/messages', {
        method: 'POST',
        body: {
            subject: String(subject || '').slice(0, 250),
            body: html ? { contentType: 'HTML', content: html } : { contentType: 'Text', content: String(text || '') },
            toRecipients: recipients(to),
            ccRecipients: recipients(cc),
        },
    });
    await attachAll(who, draft.id, files);
    await graph(who, `/me/messages/${encodeURIComponent(draft.id)}/send`, { method: 'POST' });
    const rec = await readRecord(who);
    if (rec) await writeRecord(who, { ...rec, lastSentAt: Date.now() });
    return { conversationId: draft.conversationId, internetMessageId: draft.internetMessageId, sentAt: Date.now() };
}

/** Sends a short test email to the staff member's own mailbox */
export async function sendTest(user) {
    const html = `<div style="font-family:Segoe UI,Arial,sans-serif;font-size:15px;line-height:1.5;color:#0a0a0f">
<p>Hi ${String(user.name || '').split(' ')[0] || 'there'},</p>
<p>BeeBird is connected to your Outlook. When you approve an email on the Lead Radar, it will go out from this mailbox, and replies will come back here as usual.</p>
<p style="color:#5b616d;font-size:13px">You can disconnect any time from Staff › BeeBird.</p>
</div>`;
    return sendMail(user.email, { to: user.email, subject: 'BeeBird is connected to your Outlook', html });
}

/* ---------- threads: follow-ups and replies ---------- */

const quoteFilter = (v) => String(v).replace(/'/g, "''");

/**
 * Sends a reply in the same Outlook thread as an email sent earlier (found by its
 * internetMessageId in Sent Items), so a follow-up reads as part of one conversation.
 * Our new text goes above the quoted earlier email, as Outlook itself does.
 */
export async function replyInThread(email, internetMessageId, { html, files }) {
    const who = email.toLowerCase();
    const found = await graph(who, `/me/mailFolders/sentitems/messages?$filter=${encodeURIComponent(`internetMessageId eq '${quoteFilter(internetMessageId)}'`)}&$select=id,conversationId&$top=1`);
    const original = found?.value?.[0];
    if (!original) throw new Error('thread_gone');
    const draft = await graph(who, `/me/messages/${encodeURIComponent(original.id)}/createReply`, { method: 'POST', body: {} });
    const quoted = draft?.body?.content || '';
    await graph(who, `/me/messages/${encodeURIComponent(draft.id)}`, { method: 'PATCH', body: { body: { contentType: 'HTML', content: `${html}<br>${quoted}` } } });
    await attachAll(who, draft.id, files);
    await graph(who, `/me/messages/${encodeURIComponent(draft.id)}/send`, { method: 'POST' });
    const rec = await readRecord(who);
    if (rec) await writeRecord(who, { ...rec, lastSentAt: Date.now() });
    return { conversationId: draft.conversationId || original.conversationId, internetMessageId: draft.internetMessageId, sentAt: Date.now() };
}

/**
 * Messages in a conversation that came from someone else since a time, oldest first:
 * [{ id, from, fromName, at, subject, preview, auto }]. "auto" marks automatic replies
 * (out of office and the like).
 */
export async function repliesIn(email, conversationId, since = 0) {
    const who = email.toLowerCase();
    const q = `$filter=${encodeURIComponent(`conversationId eq '${quoteFilter(conversationId)}'`)}&$select=id,from,receivedDateTime,subject,bodyPreview,isDraft,webLink,internetMessageHeaders&$top=25`;
    const data = await graph(who, `/me/messages?${q}`);
    return (data?.value || [])
        .filter((m) => !m.isDraft)
        .map((m) => {
            const headers = Object.fromEntries((m.internetMessageHeaders || []).map((h) => [String(h.name).toLowerCase(), String(h.value)]));
            // out-of-office and other machine replies: Auto-Submitted (anything but "no"),
            // X-Autoreply, or the subject Outlook and Gmail give them
            const submitted = (headers['auto-submitted'] || '').trim().toLowerCase();
            const auto = (submitted && submitted !== 'no') || Boolean(headers['x-autoreply'])
                || /^(automatic reply|auto.?reply|out of (the )?office)/i.test(m.subject || '');
            return {
                id: m.id,
                from: String(m.from?.emailAddress?.address || '').toLowerCase(),
                fromName: m.from?.emailAddress?.name || '',
                at: Date.parse(m.receivedDateTime) || 0,
                subject: m.subject || '',
                preview: String(m.bodyPreview || '').slice(0, 1000),
                webLink: typeof m.webLink === 'string' && m.webLink.startsWith('https://') ? m.webLink : '',
                auto,
            };
        })
        .filter((m) => m.from && m.from !== who && m.at > since)
        .sort((a, b) => a.at - b.at);
}

/** Has this person connected their mailbox, with nothing wrong? */
export async function mailboxReady(email) {
    const rec = await readRecord(email.toLowerCase());
    return Boolean(rec?.token && !rec.problem);
}
