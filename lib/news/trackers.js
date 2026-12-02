/*
 * Brand ambassador and agency mandate trackers: read "who is the new face of which
 * brand" and "which agency won which account" out of headlines. Pure functions, no
 * state; lib/news/store.js keeps the entries.
 *
 * Deliberately strict: a headline is only used when it clearly says it, so the
 * tables stay trustworthy. Every entry links to the stories it came from.
 */

const clean = (s) => s.replace(/\s+/g, ' ').replace(/^[\s"'‘“]+|[\s"'’”.,;:!?]+$/g, '').trim();
const words = (s) => (s.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).filter((w) => w.length >= 3 && !NOISE.has(w));
const NOISE = new Set(('the and for its new india indian ltd limited pvt private group company corporation corp brand brands ' +
    'fmcg foods food store official global national').split(' '));

// "Exclusive: ", "Watch | " and similar labels in front of a headline
const stripLabel = (t) => t.replace(/^(exclusive|watch|video|breaking|update|just in|news|report)\s*[:|–—-]\s*/i, '');

// What comes after the name: "…to champion student leadership", "…for new campaign"
const cutTail = (s) => s.split(/\s+(?:to|for|in|amid|after|ahead of|with|as part of|during)\s+|\s*[,;:|–—]\s+|\s+-\s+/i)[0];

// Words describing a person that are not part of their name
const ROLE = /^(?:(?:actor|actress|actors|cricketer|cricketers|star|stars|superstar|bollywood|tollywood|kollywood|pan-india|pan india|singer|athlete|olympian|former|indian|india|captain|influencer|creator|footballer|badminton|player|ace|legend|veteran|comedian|rapper|musician|director|filmmaker|celebrity|chef|model|youtuber|ipl|team|world|champion|boxer|wrestler|shuttler|tennis|golfer|batter|bowler|skipper|icon|sensation|heartthrob|the)\s+)+/i;

const looksLikeName = (s, max) => {
    if (!s || s.length > 70) return false;
    const n = s.split(/\s+/).length;
    return n <= max && /^[\p{Lu}\p{N}^]/u.test(s) && !/\b(this|that|these|which|what|why|how|who)\b/i.test(s);
};

/* ---------- brand ambassadors ---------- */

const AMB_ROLE = String.raw`(?:its |their |the )?(?:new |first(?:-ever)? |official |global |national |pan-india |south |regional |latest )*(?:brand ambassadors?|faces?(?: of the brand)?)\b`;
const AMB_A = new RegExp(String.raw`^(.+?)\s+(?:ropes in|ropes-in|onboards|signs on|signs|appoints|names|announces|unveils|welcomes|brings on board|brings on|ties up with|partners with)\s+(.+?)\s+as\s+${AMB_ROLE}`, 'i');
const AMB_B = new RegExp(String.raw`^(.+?)\s+(?:is|becomes|named|joins as|turns|signed as|announced as|appointed)\s+(?:the\s+)?(?:new\s+)?(?:brand ambassador|face)\s+(?:of|for)\s+(.+)$`, 'i');

/** { brand, person } when the headline names a new brand ambassador, else null */
export function readAmbassador(title) {
    const t = stripLabel(title.trim());
    let brand, person;
    const a = t.match(AMB_A);
    if (a) { brand = a[1]; person = a[2]; }
    else {
        const b = t.match(AMB_B);
        if (!b) return null;
        person = b[1]; brand = cutTail(b[2]);
    }
    brand = clean(brand.replace(/['’]s$/, ''));
    person = clean(person.replace(ROLE, ''));
    if (!looksLikeName(brand, 7) || !looksLikeName(person, 7)) return null;
    // "eyes Bollywood brand ambassador" and similar are not signings
    if (/\b(eyes|seeks|looking for|hunt|search)\b/i.test(t)) return null;
    return { brand, person };
}

/* ---------- agency mandates ---------- */

const KIND = String.raw`((?:[\w&/-]+\s+){0,4}?)`;
const MAN_A = new RegExp(String.raw`^(.+?)\s+(?:bags|wins|won|secures|retains|lands|bagged|clinches|grabs|bags the|handles|gets|picks up|scoops)\s+(?:the\s+|a\s+)?${KIND}mandates?\s+(?:for|of|from)\s+(.+)$`, 'i');
const MAN_B = new RegExp(String.raw`^(.+?)\s+(?:appoints|ropes in|names|picks|onboards|hires|selects|hands|awards)\s+(.+?)\s+(?:as|to handle)\s+(?:its\s+)?(?:new\s+)?(?:official\s+)?((?:[\w&/-]+\s+){0,3}?)(?:partner|agency|agency on record|aor|agency of record)\b`, 'i');
const MAN_C = new RegExp(String.raw`^(.+?)\s+(?:awards|hands|assigns|moves)\s+(?:its\s+)?${KIND}(?:mandate|account|business|duties)\s+to\s+(.+)$`, 'i');

const MARKETING_WORK = /\b(creative|media|digital|pr|public relations|communications?|advertising|marketing|social|content|brand|branding|strategy|strategic|influencer|performance|seo|mainline|integrated|design|production|experiential|activation)\b/i;

const cleanKind = (k) => clean((k || '').replace(/\b(the|its|a|an|new|entire|integrated)\b/gi, ' ')).toLowerCase();

/** { agency, brand, kind } when the headline says an agency won an account, else null */
export function readMandate(title) {
    const t = stripLabel(title.trim());
    let agency, brand, kind;
    let m = t.match(MAN_A);
    if (m) { agency = m[1]; kind = m[2]; brand = cutTail(m[3]); }
    else if ((m = t.match(MAN_B))) {
        // "named X as its broadcasting / banking / travel partner" is not agency work
        if (!MARKETING_WORK.test(m[3] || '')) return null;
        brand = m[1]; agency = m[2]; kind = m[3];
    }
    else if ((m = t.match(MAN_C))) { brand = m[1]; kind = m[2]; agency = cutTail(m[3]); }
    else return null;
    agency = clean(agency);
    brand = clean(brand);
    // a person being appointed is a hire, not an agency winning business
    if (/\b(VP|vice president|head|chief|CEO|CMO|CTO|COO|director|officer|manager|president|lead)\b/.test(t) && !/\bmandate\b/i.test(t)) return null;
    if (!looksLikeName(agency, 7) || !looksLikeName(brand, 9)) return null;
    if (/\b(beyond|winning|how|why)\b/i.test(agency)) return null;
    return { agency, brand, kind: cleanKind(kind) };
}

/* ---------- the same entry reported by several outlets ---------- */

const surname = (person) => (person.toLowerCase().match(/[\p{L}]+/gu) || []).pop() || '';
const overlap = (a, b) => { const B = new Set(words(b)); return words(a).some((w) => B.has(w)); };
const squash = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '').slice(0, 10);

export const sameAmbassador = (a, b) => surname(a.person) === surname(b.person) && overlap(a.brand, b.brand);
export const sameMandate = (a, b) => (squash(a.agency) === squash(b.agency) || overlap(a.agency, b.agency)) && overlap(a.brand, b.brand);

/**
 * Adds a sighting to a list of entries: merges it into the same signing/mandate if
 * one exists (keeping every source, the fuller names and the earliest date), else
 * starts a new entry. Returns the list.
 */
export function addSighting(list, found, story, same) {
    const src = { source: story.source, link: story.link, title: story.title };
    const hit = list.find((e) => same(e, found) && Math.abs(e.date - story.published) < 21 * 86400000);
    if (hit) {
        if (!hit.sources.some((s) => s.link === src.link)) hit.sources.push(src);
        for (const k of Object.keys(found)) if (found[k] && found[k].length > (hit[k] || '').length) hit[k] = found[k];
        hit.date = Math.min(hit.date, story.published);
        hit.image = hit.image || story.image || null;
        return list;
    }
    list.push({ ...found, date: story.published, image: story.image || null, sources: [src] });
    return list;
}
