// Public contact details from a company's own website (home and contact pages). Server only.

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';


async function getPage(url) {
    try {
        const res = await fetch(url, { headers: { 'User-Agent': UA, accept: 'text/html' }, redirect: 'follow', cache: 'no-store', signal: AbortSignal.timeout(8000) });
        if (!res.ok || !/text\/html/.test(res.headers.get('content-type') || '')) return null;
        const html = (await res.text()).slice(0, 1_500_000);
        return { url: res.url, html };
    } catch { return null; }
}

const EMAIL = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi;
const PHONE = /(?:\+91[\s-]?|0)?[6-9]\d{4}[\s-]?\d{5}\b|\+91[\s-]?\d{2,4}[\s-]?\d{6,8}\b|\b0\d{2,4}[\s-]\d{6,8}\b|\b1800[\s-]?\d{3}[\s-]?\d{4}\b/g;
// Indian numbers only: mobiles, landlines with a code, and toll-free
export const indianPhone = (p) => {
    const d = p.replace(/[^\d+]/g, '').replace(/^\+/, '');
    return /^(91)?[6-9]\d{9}$/.test(d) || /^0[6-9]\d{9}$/.test(d) || /^(91|0)[1-8]\d{8,9}$/.test(d) || /^1800\d{6,7}$/.test(d);
};
export const pretty = (p) => {
    const d = p.replace(/\D/g, '');
    if (/^91[6-9]\d{9}$/.test(d)) return `+91 ${d.slice(2, 7)} ${d.slice(7)}`;
    if (/^[6-9]\d{9}$/.test(d)) return `+91 ${d.slice(0, 5)} ${d.slice(5)}`;
    return p.trim();
};
const sameSite = (email, domain) => {
    const host = email.split('@').pop();
    const root = domain.replace(/^www\./, '').split('.').slice(0, -1).join('.').split('.').pop();
    return host === domain || host.endsWith(`.${domain}`) || (root && host.split('.')[0] === root);
};
const JUNK_EMAIL = /\.(png|jpe?g|gif|svg|webp)$|example\.|sentry|wixpress|domain\.com|email\.com|yourcompany|@2x/i;

function readContacts(html, domain) {
    const text = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ');
    const mailto = [...html.matchAll(/mailto:([^"'?\s>]+)/gi)].map((m) => decodeURIComponent(m[1]));
    const tel = [...html.matchAll(/tel:([+\d\s()-]{8,})/gi)].map((m) => m[1].trim());
    const emails = [...new Set([...mailto, ...(text.match(EMAIL) || [])].map((e) => e.toLowerCase().replace(/^\/\//, '')))]
        .filter((e) => !JUNK_EMAIL.test(e) && sameSite(e, domain))
        .slice(0, 6);
    const plain = text.replace(/<[^>]+>/g, ' ');
    const phones = [...new Set([...tel, ...(plain.match(PHONE) || [])].filter(indianPhone).map(pretty))].slice(0, 4);
    return { emails, phones };
}

const titleOf = (html) => (html.match(/<title[^>]*>([^<]*)/i)?.[1] || '').trim();

export async function guessDomain(company) {
    const base = company.toLowerCase().replace(/\b(private|pvt|limited|ltd|inc|llp)\b/g, '').replace(/[^a-z0-9]/g, '');
    if (base.length < 3) return null;
    const first = company.toLowerCase().split(/\s+/)[0];
    for (const tld of ['co.in', 'in', 'com', 'ai', 'io']) {
        const page = await getPage(`https://${base}.${tld}/`);
        // keep it only if the page is about this company and is Indian ("britannia.com" is a UK insurer)
        if (!page || !titleOf(page.html).toLowerCase().includes(first)) continue;
        if (!/\bindia\b|\+91|₹|\b(chennai|bengaluru|bangalore|mumbai|delhi|hyderabad|pune|kolkata|gurugram|gurgaon|noida|kochi|coimbatore|ahmedabad)\b/i.test(page.html)) continue;
        return new URL(page.url).hostname.replace(/^www\./, '');
    }
    return null;
}

export async function websiteContacts(domain) {
    const found = { emails: [], phones: [], pages: [] };
    const home = await getPage(`https://${domain}/`);
    if (!home) return found;
    const pages = [home];
    // the site's own contact page, else the usual addresses
    const link = home.html.match(/href=["']([^"']*(?:contact|reach-us|get-in-touch)[^"']*)["']/i)?.[1];
    const tries = [link && new URL(link, home.url).toString(), `https://${domain}/contact`, `https://${domain}/contact-us`].filter(Boolean);
    for (const u of [...new Set(tries)]) {
        if (new URL(u).hostname.replace(/^www\./, '') !== domain.replace(/^www\./, '')) continue;
        const p = await getPage(u);
        if (p) { pages.push(p); break; }
    }
    for (const p of pages) {
        const c = readContacts(p.html, domain);
        found.emails.push(...c.emails);
        found.phones.push(...c.phones);
        found.pages.push(p.url);
    }
    found.emails = [...new Set(found.emails)].slice(0, 6);
    found.phones = [...new Set(found.phones)].slice(0, 4);
    return found;
}

