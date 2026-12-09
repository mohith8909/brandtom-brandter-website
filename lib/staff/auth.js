/*
 * Staff sign-in with Microsoft (your Microsoft 365 accounts). Server only.
 *
 * Standard "Sign in with Microsoft" (OpenID Connect, authorization code + PKCE):
 * the browser goes to Microsoft, the person signs in there (with their usual MFA), and
 * Microsoft sends them back with a one-time code that the server swaps, directly with
 * Microsoft, for their identity. Only accounts in your Microsoft 365 organisation with
 * an @brandtomandbrandter.com address get in. No passwords are ever seen or stored here.
 *
 * Settings (GoDaddy Settings > Secrets, or .env.local):
 *   MS_TENANT_ID         Directory (tenant) ID of the app registration
 *   MS_CLIENT_ID         Application (client) ID
 *   MS_CLIENT_SECRET     a client secret value
 *   STAFF_SESSION_SECRET a long random string that signs the sign-in cookie
 *   STAFF_EMAIL_DOMAIN   optional, default brandtomandbrandter.com
 */
import crypto from 'crypto';

export const SESSION_COOKIE = 'bb_staff';
export const FLOW_COOKIE = 'bb_staff_flow';
const SESSION_HOURS = 12;

export function authConfig() {
    const tenant = process.env.MS_TENANT_ID;
    const clientId = process.env.MS_CLIENT_ID;
    const clientSecret = process.env.MS_CLIENT_SECRET;
    const secret = process.env.STAFF_SESSION_SECRET;
    return {
        tenant,
        clientId,
        clientSecret,
        secret,
        domain: (process.env.STAFF_EMAIL_DOMAIN || 'brandtomandbrandter.com').toLowerCase(),
        ready: Boolean(tenant && clientId && clientSecret && secret && secret.length >= 32),
        // a sign-in shortcut for testing on your own computer only; never in a production build
        devLogin: process.env.NODE_ENV === 'development' && process.env.STAFF_DEV_LOGIN === '1',
    };
}

/* ---------- signed cookies ---------- */

const b64url = (buf) => Buffer.from(buf).toString('base64url');

/** Signs a small payload (also used by BeeBird's Outlook connection round trip) */
export function sign(payload, secret) {
    const body = b64url(JSON.stringify(payload));
    const mac = crypto.createHmac('sha256', secret).update(body).digest('base64url');
    return `${body}.${mac}`;
}

/** The payload of a signed, unexpired value, or null */
export function verify(token, secret) {
    if (!token || !secret) return null;
    const [body, mac] = String(token).split('.');
    if (!body || !mac) return null;
    const expected = crypto.createHmac('sha256', secret).update(body).digest('base64url');
    const a = Buffer.from(mac), b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    try {
        const data = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
        if (!data.exp || data.exp < Date.now()) return null;
        return data;
    } catch { return null; }
}

// The key that signs sign-in cookies. Without STAFF_SESSION_SECRET nobody can sign in,
// except with the local testing shortcut, which uses a throwaway key.
function sessionSecret() {
    const { secret, devLogin } = authConfig();
    if (secret && secret.length >= 32) return secret;
    return devLogin ? 'local-testing-only-key-not-for-production' : '';
}

/** The signed-in staff member ({ email, name }) from a cookie value, or null */
export function readSession(cookieValue) {
    const s = verify(cookieValue, sessionSecret());
    return s && s.kind === 'session' ? { email: s.email, name: s.name } : null;
}

export function makeSession({ email, name }) {
    return sign({ kind: 'session', email, name, exp: Date.now() + SESSION_HOURS * 3600 * 1000 }, sessionSecret());
}

export const sessionMaxAge = SESSION_HOURS * 3600;

/* ---------- the Microsoft sign-in round trip ---------- */

/** This site's public address (behind GoDaddy's proxy the server's own address is internal) */
export function publicUrl(request, path) {
    const h = request.headers;
    const host = (h.get('x-forwarded-host') || h.get('host') || new URL(request.url).host).split(',')[0].trim();
    const proto = (h.get('x-forwarded-proto') || (/^(localhost|127.0.0.1)(:|$)/.test(host) ? 'http' : 'https')).split(',')[0].trim();
    return new URL(path, `${proto}://${host}`);
}

/** Where Microsoft sends people back */
export const callbackUrl = (request) => publicUrl(request, '/api/staff/callback').toString();

/** Microsoft's sign-in page address, plus the short-lived cookie that ties the return to it */
export function startSignIn(request, next = '/staff/radar') {
    const { tenant, clientId, secret, domain } = authConfig();
    const state = b64url(crypto.randomBytes(18));
    const verifier = b64url(crypto.randomBytes(32));
    const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
    const nonce = b64url(crypto.randomBytes(18));
    const redirectUri = callbackUrl(request);
    const url = new URL(`https://login.microsoftonline.com/${tenant}/oauth2/v2.0/authorize`);
    url.search = new URLSearchParams({
        client_id: clientId,
        response_type: 'code',
        redirect_uri: redirectUri,
        response_mode: 'query',
        scope: 'openid profile email',
        state,
        nonce,
        code_challenge: challenge,
        code_challenge_method: 'S256',
        domain_hint: domain,
        prompt: 'select_account',
    }).toString();
    const flow = sign({ kind: 'flow', state, verifier, nonce, redirectUri, next: safeNext(next), exp: Date.now() + 10 * 60 * 1000 }, secret);
    return { url: url.toString(), flow };
}

/** Only ever send people back to a staff page on this site */
export const safeNext = (n) => (typeof n === 'string' && /^\/staff(\/[\w/-]*)?$/.test(n) ? n : '/staff/radar');

/**
 * Finishes the sign-in: checks the returned state, swaps the code for an ID token
 * directly with Microsoft, and checks who it is. Returns { email, name, next } or
 * throws an Error whose message is a short code for the login page.
 */
export async function finishSignIn(request, flowCookie) {
    const { tenant, clientId, clientSecret, secret, domain } = authConfig();
    const params = new URL(request.url).searchParams;
    if (params.get('error')) throw new Error(params.get('error') === 'access_denied' ? 'cancelled' : 'microsoft');
    const flow = verify(flowCookie, secret);
    if (!flow || flow.kind !== 'flow' || flow.state !== params.get('state')) throw new Error('expired');

    const res = await fetch(`https://login.microsoftonline.com/${tenant}/oauth2/v2.0/token`, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
            client_id: clientId,
            client_secret: clientSecret,
            grant_type: 'authorization_code',
            code: params.get('code') || '',
            redirect_uri: flow.redirectUri,
            code_verifier: flow.verifier,
            scope: 'openid profile email',
        }),
        cache: 'no-store',
        signal: AbortSignal.timeout(15000),
    });
    const tokens = await res.json().catch(() => ({}));
    if (!res.ok || !tokens.id_token) throw new Error('microsoft');

    // The ID token came straight from Microsoft over HTTPS in exchange for our secret,
    // so its contents can be read directly (OpenID Connect Core 3.1.3.7); still check
    // it is for this app, this organisation, this sign-in, and not expired.
    let claims;
    try { claims = JSON.parse(Buffer.from(tokens.id_token.split('.')[1], 'base64url').toString('utf8')); } catch { throw new Error('microsoft'); }
    const now = Date.now() / 1000;
    if (claims.aud !== clientId || claims.tid !== tenant || claims.nonce !== flow.nonce || !(claims.exp > now)) throw new Error('microsoft');
    if (!String(claims.iss || '').startsWith(`https://login.microsoftonline.com/${tenant}/`)) throw new Error('microsoft');

    const email = String(claims.email || claims.preferred_username || claims.upn || '').toLowerCase();
    if (!email.endsWith(`@${domain}`)) throw new Error('not_staff');
    return { email, name: claims.name || email.split('@')[0], next: flow.next };
}

/** Cookie options: secure on https, readable by the server only, sent on normal navigation */
export function cookieOptions(request, maxAge) {
    const proto = (request.headers.get('x-forwarded-proto') || new URL(request.url).protocol.replace(':', '')).split(',')[0].trim();
    return { httpOnly: true, secure: proto === 'https', sameSite: 'lax', path: '/', maxAge };
}
