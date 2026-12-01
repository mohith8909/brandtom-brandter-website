/*
 * The project brief: the questions' options, shared by the Contact Us form and the
 * route that emails it.
 */

// Who receives each brief (BRIEF_TO on the server, comma-separated, overrides this)
export const BRIEF_RECIPIENTS = [
    'contactus@brandtomandbrandter.com',
    'ajay.jaison@brandtomandbrandter.com',
    'mohith.reddy@brandtomandbrandter.com',
];

export const BUDGETS = ['Under ₹1 lakh', '₹1 – 5 lakh', '₹5 – 15 lakh', '₹15 lakh +', 'Not sure yet'];
export const TIMELINES = ['As soon as possible', '1 – 3 months', '3 – 6 months', 'Flexible'];
export const REPLY_BY = ['Email', 'Call', 'WhatsApp'];
export const OTHER_SERVICE = 'Something else';
export const HEARD_FROM = ['Instagram', 'LinkedIn', 'Google search', 'A friend or client', 'Facebook', 'Other'];

// Files a client can attach (logo, deck, references), sent with the brief email
export const FILES = {
    max: 5,
    // GoDaddy's email gateway takes attachments up to 2 MB each
    fileBytes: 2 * 1024 * 1024,
    totalBytes: 10 * 1024 * 1024,
    extensions: ['pdf', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'ai', 'psd', 'doc', 'docx', 'ppt', 'pptx', 'key', 'xls', 'xlsx', 'txt', 'zip'],
};
export const fileExt = (name) => (String(name).split('.').pop() || '').toLowerCase();
export const fileOk = (name) => FILES.extensions.includes(fileExt(name));
export const formatBytes = (n) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1).replace(/\.0$/, '')} MB`);

export const LIMITS = { name: 80, brand: 100, project: 2000, email: 120, phone: 24 };

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
// Indian and international numbers: digits with spaces, dashes, brackets, a leading +
export const PHONE_RE = /^\+?[\d\s()-]{7,20}$/;

/** The brief as plain text, for the email and for the WhatsApp / email fallback. */
export function briefText(b) {
    const lines = [
        `Name: ${b.name}`,
        b.brand ? `Brand: ${b.brand}` : null,
        `Services: ${(b.services || []).join(', ')}`,
        `Budget: ${b.budget}`,
        `Timeline: ${b.timeline}`,
        `Email: ${b.email}`,
        b.phone ? `Phone: ${b.phone}` : null,
        `Prefers: ${b.replyBy || 'Email'}`,
        b.heardFrom ? `Heard about us: ${b.heardFrom}` : null,
        b.files && b.files.length ? `Files: ${b.files.join(', ')}` : null,
        '',
        'About the project:',
        b.project,
    ];
    return lines.filter((l) => l !== null).join('\n');
}

/* ---------- email typo suggestions ---------- */

const COMMON_DOMAINS = ['gmail.com', 'yahoo.com', 'yahoo.co.in', 'outlook.com', 'hotmail.com', 'icloud.com', 'rediffmail.com', 'live.com', 'proton.me', 'protonmail.com', 'zoho.com', 'aol.com', 'ymail.com', 'msn.com', 'me.com'];
const TLD_FIXES = { con: 'com', cmo: 'com', comm: 'com', ocm: 'com', vom: 'com', xom: 'com', cm: 'com', om: 'com', nett: 'net', ogr: 'org', inn: 'in' };

function distance(a, b) {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) {
        for (let j = 1; j <= b.length; j++) {
            d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
            if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
        }
    }
    return d[a.length][b.length];
}

/** "priya@gmial.com" -> "priya@gmail.com"; null when the address looks fine. */
export function suggestEmail(email) {
    const m = String(email).trim().toLowerCase().match(/^([^s@]+)@([^s@]+)$/);
    if (!m) return null;
    const [, user, domain] = m;
    if (COMMON_DOMAINS.includes(domain)) return null;
    let best = null, bestD = 3;
    for (const d of COMMON_DOMAINS) {
        const dist = distance(domain, d);
        if (dist < bestD) { best = d; bestD = dist; }
    }
    // a close miss of a well-known provider (but not a real, different short domain)
    if (best && bestD <= (domain.length > 6 ? 2 : 1)) return `${user}@${best}`;
    const parts = domain.split('.');
    const tld = parts[parts.length - 1];
    if (parts.length > 1 && TLD_FIXES[tld]) return `${user}@${[...parts.slice(0, -1), TLD_FIXES[tld]].join('.')}`;
    if (!domain.includes('.') && /^(gmail|yahoo|outlook|hotmail|icloud|rediffmail)$/.test(domain)) return `${user}@${domain}.com`;
    return null;
}
