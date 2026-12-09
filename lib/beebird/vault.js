/*
 * BeeBird's vault: encrypts the few secrets BeeBird keeps (each staff member's Outlook
 * sign-in key) before they are saved, with AES-256-GCM. Server only.
 *
 * The key comes from BEEBIRD_SECRET_KEY (any long random text, 32+ characters), or,
 * if that isn't set, is derived from STAFF_SESSION_SECRET. Changing either one means
 * everyone has to connect Outlook again; nothing else breaks.
 */
import crypto from 'crypto';

function key() {
    const own = process.env.BEEBIRD_SECRET_KEY;
    const base = own && own.length >= 32 ? own : process.env.STAFF_SESSION_SECRET;
    if (!base || base.length < 32) return null;
    return Buffer.from(crypto.hkdfSync('sha256', base, 'brandtom-beebird', own ? 'vault' : 'vault-from-session', 32));
}

export const vaultReady = () => Boolean(key());

/** Encrypted text ("v1.<iv>.<tag>.<data>") for a JSON-able value */
export function seal(value) {
    const k = key();
    if (!k) throw new Error('no_vault_key');
    const iv = crypto.randomBytes(12);
    const c = crypto.createCipheriv('aes-256-gcm', k, iv);
    const data = Buffer.concat([c.update(JSON.stringify(value), 'utf8'), c.final()]);
    return ['v1', iv.toString('base64url'), c.getAuthTag().toString('base64url'), data.toString('base64url')].join('.');
}

/** The value back, or null if it can't be opened (wrong key, tampered, empty) */
export function open(text) {
    const k = key();
    if (!k || typeof text !== 'string') return null;
    const [v, iv, tag, data] = text.split('.');
    if (v !== 'v1' || !iv || !tag || !data) return null;
    try {
        const d = crypto.createDecipheriv('aes-256-gcm', k, Buffer.from(iv, 'base64url'));
        d.setAuthTag(Buffer.from(tag, 'base64url'));
        return JSON.parse(Buffer.concat([d.update(Buffer.from(data, 'base64url')), d.final()]).toString('utf8'));
    } catch { return null; }
}
