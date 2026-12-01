/*
 * Sends email for the site (the project brief and its confirmation). Server only.
 *
 * 1. GoDaddy Node.js Hosting email gateway: a web service inside the hosting container
 *    at 127.0.0.1:2525. It sends from the app's address on brandtomandbrandter.com, with
 *    no password needed. GoDaddy blocks ordinary mail-server connections, so this is
 *    how mail leaves the live site. (Adapted from GoDaddy's sendEmail helper.)
 * 2. A mail server login (BRIEF_SMTP_USER / BRIEF_SMTP_PASS, e.g. Gmail), used when the
 *    gateway isn't there: on your own computer, or on another host.
 *
 * Set BRIEF_MAIL=smtp to skip the gateway, or BRIEF_MAIL=gateway to never fall back.
 */
import nodemailer from 'nodemailer';

// Loopback only: the gateway runs inside the same container as the site
const GATEWAY_URL = 'http://127.0.0.1:2525/api/email/send';
const GATEWAY_TIMEOUT_MS = 30000;

export const GATEWAY_FILE_LIMIT = 2 * 1024 * 1024; // each attachment, decoded
export const GATEWAY_MAX_FILES = 10;

const TYPES = {
    pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp',
    gif: 'image/gif', svg: 'image/svg+xml', txt: 'text/plain', zip: 'application/zip',
    doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};
const typeOf = (name) => TYPES[(String(name).split('.').pop() || '').toLowerCase()] || 'application/octet-stream';
const list = (v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]);

class GatewayUnreachable extends Error {}

// The address mail comes from on the live site, on the verified domain. BRIEF_FROM changes it.
export const FROM_ADDRESS = process.env.BRIEF_FROM || 'briefs@brandtomandbrandter.com';

async function postToGateway(payload) {
    let res, body;
    try {
        res = await fetch(GATEWAY_URL, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(payload),
            signal: AbortSignal.timeout(GATEWAY_TIMEOUT_MS),
            cache: 'no-store',
        });
    } catch (err) {
        // nothing listening (not on GoDaddy): let the caller try the next way
        throw new GatewayUnreachable(`email gateway unreachable: ${err?.cause?.code || err?.message || err}`);
    }
    try { body = await res.json(); } catch { body = { success: false, error: `non-JSON response (HTTP ${res.status})` }; }
    return { res, body };
}

async function viaGateway({ to, subject, text, html, replyTo, attachments = [], fromName }) {
    const payload = { to: list(to), subject };
    if (text) payload.text = text;
    if (html) payload.html = html;
    if (replyTo) payload.replyTo = replyTo; // one address
    if (attachments.length) {
        payload.attachments = attachments.map((a) => ({
            filename: a.filename,
            content: Buffer.from(a.content).toString('base64'),
            contentType: a.contentType || typeOf(a.filename),
        }));
    }
    // Sender, best first: our name and address, then the address alone, then the
    // gateway's own default (a random-looking address), so a refused sender never
    // stops a brief from being delivered.
    const name = (fromName || 'Brandtom & Brandter').replace(/["\r\n]/g, '');
    const senders = [`"${name}" <${FROM_ADDRESS}>`, FROM_ADDRESS, undefined];
    let last;
    for (const from of senders) {
        const { res, body } = await postToGateway(from ? { ...payload, from } : payload);
        if (res.ok && body.success) return { via: 'gateway', id: body.messageId, from: from || 'gateway default' };
        last = `${body.error || `HTTP ${res.status}`}`;
        // only a refused sender (400) is worth retrying with another one
        if (res.status !== 400) break;
        console.warn(`[mail] gateway refused sender ${from || '(default)'}: ${last}`);
    }
    throw new Error(`email gateway: ${last}`);
}

function smtpConfigured() {
    return Boolean(process.env.BRIEF_SMTP_USER && process.env.BRIEF_SMTP_PASS);
}

async function viaSmtp({ to, subject, text, html, replyTo, attachments = [], fromName }) {
    const user = process.env.BRIEF_SMTP_USER;
    const port = Number(process.env.BRIEF_SMTP_PORT) || 465;
    const transport = nodemailer.createTransport({
        host: process.env.BRIEF_SMTP_HOST || 'smtp.gmail.com',
        port,
        secure: port === 465,
        requireTLS: port === 587, // Microsoft 365 and others on 587: always encrypt before logging in
        auth: { user, pass: process.env.BRIEF_SMTP_PASS },
        connectionTimeout: 10000,
        greetingTimeout: 10000,
        socketTimeout: 30000,
    });
    const info = await transport.sendMail({
        from: `"${fromName || 'Brandtom & Brandter'}" <${user}>`,
        to: list(to),
        replyTo,
        subject,
        text,
        html,
        attachments: attachments.map((a) => ({ filename: a.filename, content: a.content })),
    });
    return { via: 'smtp', id: info.messageId };
}

/** True when there is some way to send. */
export function mailConfigured() {
    return process.env.BRIEF_MAIL !== 'smtp' || smtpConfigured();
}

/**
 * Sends one email. Throws "not_configured" when there is no way to send at all,
 * otherwise the underlying error.
 */
export async function sendMail(message) {
    const mode = process.env.BRIEF_MAIL || 'auto';
    if (mode !== 'smtp') {
        try {
            return await viaGateway(message);
        } catch (err) {
            if (!(err instanceof GatewayUnreachable) || mode === 'gateway') throw err;
            if (!smtpConfigured()) { const e = new Error('not_configured'); e.code = 'not_configured'; throw e; }
        }
    }
    if (!smtpConfigured()) { const e = new Error('not_configured'); e.code = 'not_configured'; throw e; }
    return viaSmtp(message);
}
