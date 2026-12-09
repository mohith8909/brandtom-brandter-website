/*
 * Checks an email address really exists before BeeBird writes to it, with Reoon
 * (REOON_API_KEY; the free plan has a monthly allowance). Bounces hurt the reputation of
 * all our company email, so only addresses that pass are emailed. Results are kept for
 * 30 days, so the same address never costs a second check. Server only.
 */
import { kvGet, kvSet } from '@/lib/staff/pipeline';

const KEEP_MS = 30 * 24 * 3600 * 1000;
export const reoonReady = () => Boolean(process.env.REOON_API_KEY);
export const okEmail = (e) => typeof e === 'string' && e.length <= 200 && /^[^\s@<>"]+@[^\s@<>"]+\.[a-z]{2,}$/i.test(e);

// what each Reoon answer means for us
const VERDICT = {
    safe: 'ok', valid: 'ok',
    catch_all: 'risky',     // the company's server accepts any address, so it can't be proven
    role_account: 'risky',  // info@, marketing@: real, but read by a team
    unknown: 'unknown',
    invalid: 'bad', disabled: 'bad', disposable: 'bad', spamtrap: 'bad', inbox_full: 'bad',
};
const TEXT = {
    ok: 'Address checked: it exists.',
    risky: 'Can’t be fully proven (the company accepts any address, or it’s a shared inbox). Fine to send, but it may not reach a person.',
    unknown: 'The check couldn’t tell. Try again later, or use another address.',
    bad: 'This address doesn’t work or isn’t safe to email. BeeBird won’t send to it.',
};

/** Can BeeBird send to an address with this check? */
export const canSend = (check) => check?.verdict === 'ok' || check?.verdict === 'risky';

/** { email, status, verdict, text, at }; cached unless fresh is asked for */
export async function checkEmail(email, { fresh = false } = {}) {
    const e = String(email || '').trim().toLowerCase();
    if (!okEmail(e)) return { email: e, status: 'invalid', verdict: 'bad', text: 'That isn’t an email address.', at: Date.now() };
    const cacheKey = `beebird:check:${e}`;
    if (!fresh) {
        try {
            const saved = JSON.parse((await kvGet(cacheKey)) || 'null');
            if (saved && Date.now() - saved.at < KEEP_MS && saved.verdict !== 'unknown') return saved;
        } catch { /* check again */ }
    }
    if (!reoonReady()) return { email: e, status: 'not_set_up', verdict: 'unknown', text: 'Email checks aren’t set up (REOON_API_KEY).', at: Date.now() };
    const url = `https://emailverifier.reoon.com/api/v1/verify?email=${encodeURIComponent(e)}&key=${encodeURIComponent(process.env.REOON_API_KEY)}&mode=power`;
    let data;
    try {
        const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(45000) });
        data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data?.reason || data?.message || `Reoon ${res.status}`);
    } catch (err) {
        return { email: e, status: 'error', verdict: 'unknown', text: `The check didn’t work: ${err?.message || err}`, at: Date.now() };
    }
    const status = String(data.status || 'unknown').toLowerCase();
    let verdict = VERDICT[status] || 'unknown';
    // Reoon's own "safe to send" overrides a vague status
    if (data.is_safe_to_send === true && verdict !== 'bad') verdict = 'ok';
    const out = { email: e, status, verdict, text: TEXT[verdict], at: Date.now() };
    await kvSet(cacheKey, JSON.stringify(out)).catch(() => {});
    return out;
}
