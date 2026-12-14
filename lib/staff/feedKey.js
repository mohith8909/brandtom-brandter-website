import { timingSafeEqual } from 'crypto';

// The CRM's calls to this site send "Authorization: Bearer <RADAR_FEED_KEY>";
// without that setting (24+ characters) these addresses are off.
export function crmAllowed(request) {
    const key = process.env.RADAR_FEED_KEY;
    if (!key || key.length < 24) return false;
    const got = Buffer.from((request.headers.get('authorization') || '').replace(/^Bearer\s+/i, ''));
    const want = Buffer.from(key);
    return got.length === want.length && timingSafeEqual(got, want);
}
