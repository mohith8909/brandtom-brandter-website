/*
 * Opportunities (staff only): work someone is offering or about to need, read from
 * headlines. Where the Lead Radar guesses that a company may need an agency, these are
 * the moments it plainly does:
 *
 *   brief     an agency pitch, tender, RFP or empanelment      someone is choosing an agency now
 *   sponsor   a brand sponsoring an event                      the money is there; they need the activation
 *   event     an expo, summit, festival, marathon… coming up   exhibitors need stalls, organisers need sponsors and promotion
 *   opening   a store, showroom, mall, hotel or hospital opening   a launch needs local marketing
 *
 * Pure functions; lib/news/store.js collects the stories and calls groupOpportunities.
 */
import crypto from 'crypto';
import { placesIn, SOUTH_STATES } from './places';

const DAY = 24 * 60 * 60 * 1000;

export const KINDS = {
    brief: { label: 'Open brief or tender', weight: 5 },
    sponsor: { label: 'Event sponsor', weight: 4 },
    event: { label: 'Event coming up', weight: 3 },
    opening: { label: 'Opening or launch', weight: 3 },
};

// What to offer, in the services the site lists (components/site.js)
export const PITCH = {
    brief: 'Answer the brief: a creative response and campaign concepts, with digital and production plans.',
    sponsor: 'Make the sponsorship pay off: on-ground branding, the event film and social coverage, and creator posts around the day.',
    event: 'For exhibitors and the organiser: stall and event branding, promotion before the day, and event films and social content.',
    opening: 'Launch it locally: an opening campaign, targeted ads and social media in the area, launch-day shoot and creator visits.',
};

/* ---------- where to look ---------- */

const SOUTH_CITIES = ['Chennai', 'Kochi OR Kerala OR Thiruvananthapuram', 'Bengaluru OR Bangalore', 'Hyderabad', 'Coimbatore OR Madurai OR Tiruchirappalli'];

// Google News searches; each finds one kind of opportunity
export const OPP_QUERIES = [
    // briefs and tenders (India-wide: an open brief is worth a trip)
    '"creative agency" OR "advertising agency" OR "media agency" OR "event agency" pitch OR bids OR review India',
    'tender OR "expression of interest" OR RFP advertising OR branding OR publicity OR "event management" agency India',
    'tourism OR corporation OR board "creative agency" OR "advertising agency" OR "event management" bids OR pitch OR tender',
    'empanelment "advertising agencies" OR "event management" OR "creative agencies" OR "digital agencies"',
    // sponsors
    '"title sponsor" OR "presenting sponsor" OR "official partner" OR "presenting partner" India',
    '"title sponsor" OR "official partner" OR "presenting partner" Chennai OR Bengaluru OR Kochi OR Hyderabad OR Kerala OR "Tamil Nadu"',
    '"seeks sponsors" OR "invites sponsors" OR "looking for sponsors" OR "sponsorship opportunities" India',
    // events and openings in the South
    ...SOUTH_CITIES.flatMap((c) => [
        `(${c}) expo OR exhibition OR "trade fair" OR summit OR conclave OR conference`,
        `(${c}) festival OR marathon OR fest OR concert OR league OR carnival`,
        `(${c}) "to open" OR "set to open" OR opens OR inaugurates store OR showroom OR mall OR hotel OR hospital OR outlet`,
    ]),
    'site:livechennai.com expo OR exhibition OR summit OR festival OR fest',
];

// Event-industry news (checked Dec 2026)
export const OPP_FEEDS = [
    { source: 'EventFAQs', topic: 'events', url: 'https://in.eventfaqs.com/feed/' },
];

/* ---------- reading a headline ---------- */

const clean = (s) => String(s || '').replace(/\s+/g, ' ').replace(/^[\s"'‘“]+|[\s"'’”.,;:!?|–—-]+$/g, '').trim();

// Case-insensitive for plain words, without the "i" flag (which would make \p{Lu} match
// lowercase letters too, so "to host" would count as part of a name)
const ci = (w) => w.replace(/[a-z]/g, (ch) => `[${ch}${ch.toUpperCase()}]`);
// Words that end an event's name: "Global Solar Expo", "Bengaluru Sustainability Summit 2027"
const EVENT_NOUN = `(?:${['trade fair', 'book fair', 'food festival', 'half marathon', 'comic con', 'lit fest', 'literary fest', 'expo', 'exhibition', 'fair',
    'summit', 'conclave', 'conference', 'congress', 'convention', 'festival', 'fest', 'carnival', 'marathon', 'walkathon', 'cyclothon',
    'premier league', 'league', 'championship', 'cup', 'biennale', 'show', 'awards', 'mela', 'utsav', 'habba', 'hackathon', 'forum', 'week']
    .map((w) => `${ci(w)}|${w.toUpperCase()}`).join('|')})`;
const NAME_WORD = String.raw`(?:[\p{Lu}\p{N}][\p{L}\p{N}&.'’+-]*|&|of|and|the|de|for|on|in)`;
const EVENT_RE = new RegExp(String.raw`((?:${NAME_WORD}\s+){1,7}?${EVENT_NOUN}(?:\s+(?:20\d\d|[Ss]eason\s+\d+|\d+(?:st|nd|rd|th)\s+[Ee]dition))?)(?![\p{L}\p{N}])`, 'u');

// Not an opportunity at all
const NOT_IT = /\b(protest|strike|arrested|police|murder|accident|dies|death|killed|court|hc|sc|verdict|scam|fraud|raid|election|poll|bjp|congress party|aap|dmk|aiadmk|cpi|opposition|weather|rain|flood|cyclone|stock|shares|sensex|nifty|quarterly|q[1-4] results|profit|loss|recap|highlights|scorecard|live score|live updates|beat|beats|defeat|defeats|win over|wins|won|crowned|clinch|clinches|thriller|playoff|semi-?final|final|press conference|press meet|chess|jury|call for papers|\d+(?:st|nd|rd|th) match|match \d+|game \d+|vs\.?|versus|box office|layoffs?|obituary|condolence)\b/i;
// The event is under way or over: too late to pitch for it
const PAST = /\b(concludes?|concluded|wraps up|wrapped up|ends|ended|came to a close|draws (?:over )?[\d,]+|drew|attracts|attracted|witnessed|saw|celebrated|curtain (?:falls|down)|day \d+ of|on day \d+|second day|final day|last day|(?<!to |will )(?:begins|began|commences|commenced|gets underway|got underway|kicks off|kicked off|opens|opened|inaugurates?|inaugurated|hosts|hosted|held)|underway|under way|in progress|is on|was held)\b/i;
// Said in the future: "to host", "to be held", "from December 18", "announces dates"
const AHEAD = /\b(to (?:host|be held|be hosted|begin|start|kick off|open|return|showcase|bring|feature|spotlight|celebrate|take place|be organised|be organized|unfold|roll out)|will (?:host|be held|begin|start|feature|return|take place|showcase)|set to|all set|gears? up|gearing up|announces? (?:dates|\d+(?:st|nd|rd|th) edition|edition)|returns? (?:to|with|for|on|this|next)|registrations? (?:open|begin)|curtain[- ]raiser|upcoming|next month|this weekend|from (?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)|on (?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)|in (?:january|february|march|april|may|june|july|august|september|october|november|december)\b)/i;
// "Tag: …" pages, lists and guides
const NOT_STORY = /^(tag|category|topic|watch|video|photos?|in pics|gallery|listen|podcast)\s*[:|]|#gallery|\b(top \d+|best \d+|list of|things to do|what's up|whats up|events this week|events between|weekend guide|all you need to know|schedule|fixtures|points table|live streaming|tickets? (?:price|booking)|how to book|recipe)\b/i;

const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, sept: 8, oct: 9, nov: 10, dec: 11 };
const MON = String.raw`(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)`;
const DNUM = String.raw`(\d{1,2})(?:st|nd|rd|th)?`;
const TO = String.raw`\s*(?:-|–|—|to|and|&)\s*`;

// India time, midday, so the date is the same day everywhere
const istDay = (y, m, d) => Date.UTC(y, m, d, 6, 30);

/**
 * The date of an event named in a headline: "December 18 - 20", "on Jan 13", "from 17–20 December",
 * "Dec 9 and 10". The year is the one given, else the next time that day comes round after the story.
 */
export function findDate(title, published = Date.now()) {
    const t = String(title || '');
    const yearM = t.match(/\b(20\d\d)\b/);
    let m, mon, d1, d2;
    if ((m = t.match(new RegExp(String.raw`\b${MON}\.?\s+${DNUM}(?:${TO}(?:${MON}\.?\s+)?${DNUM})?\b`, 'i')))) {
        mon = m[1]; d1 = +m[2]; d2 = m[4] ? +m[4] : null;
        if (m[3] && MONTHS[m[3].slice(0, 3).toLowerCase()] !== MONTHS[mon.slice(0, 3).toLowerCase()]) d2 = null; // spans two months: keep the start
    } else if ((m = t.match(new RegExp(String.raw`\b${DNUM}(?:${TO}${DNUM})?\s+${MON}\b`, 'i')))) {
        d1 = +m[1]; d2 = m[2] ? +m[2] : null; mon = m[3];
    } else return null;
    const month = MONTHS[mon.slice(0, 3).toLowerCase()];
    if (month == null || d1 < 1 || d1 > 31 || (d2 && (d2 < d1 || d2 > 31))) return null;
    let year = yearM ? +yearM[1] : new Date(published).getUTCFullYear();
    let start = istDay(year, month, d1);
    // no year given and the day is well before the story: it means next year
    if (!yearM && start < published - 45 * 86400000) { year += 1; start = istDay(year, month, d1); }
    return { start, end: d2 ? istDay(year, month, d2) : start };
}

// Title-case headlines put verbs in capitals too: "CM Vijay Presides Over Chennai Investment Conclave"
const LEAD_STOP = new Set(('to lead presides preside over host hosts hosting attend attends inaugurate inaugurates inaugurated open opens at '
    + 'unveils unveil announces announce launches launch joins join welcomes celebrates marks with from in on for during ahead of as '
    + 'set gears returns kicks begins starts brings bring hails why how what is are was the').split(' '));
// Words that don't make an event's name on their own: "International Conference", "Kochi Conclave"
const GENERIC = /^(?:international|national|global|annual|high-level|super|premier|ai|tech|business|state|city|district|grand|mega|big|new|first|second|third|world|india|indian|south|asia|asian|\d+(?:st|nd|rd|th)|20\d\d|season|\d+|of|and|the|for|on|in|&|chennai|madras|kochi|cochin|kerala|keralam|bengaluru|bangalore|hyderabad|coimbatore|madurai|tamil|nadu|karnataka|telangana|andhra|trophy|t20)$/i;
const NOUN_WORD = new RegExp(`^${EVENT_NOUN}$`, 'u');

/** The event named in a headline: "Global Solar Expo 2026", "Freshworks Chennai Marathon" */
export function eventName(title) {
    const m = String(title || '').match(EVENT_RE);
    if (!m) return null;
    let words = clean(m[1]).split(/\s+/);
    // drop verbs and small words in front ("To Inaugurate …", "Lead Second …")
    let cut = -1;
    words.forEach((w, i) => { if (i < words.length - 1 && LEAD_STOP.has(w.toLowerCase().replace(/[’']s$/, ''))) cut = i; });
    words = words.slice(cut + 1);
    while (words.length && /^(?:of|and|the|for|on|in|at|to|&)$/i.test(words[0])) words.shift();
    const n = words.join(' ');
    // needs a word of its own besides the event noun, places and filler
    const own = words.filter((w) => !GENERIC.test(w.replace(/[’']s$/, '')) && !NOUN_WORD.test(w));
    if (words.length < 2 || !own.length || !/^[\p{Lu}\p{N}]/u.test(n)) return null;
    return n;
}

// The organisation at the start of a headline: "Delhi Tourism calls for…" -> "Delhi Tourism"
function leadName(t) {
    const m = t.match(/^((?:[\p{Lu}\p{N}][\p{L}\p{N}&.'’+-]*)(?:\s+(?:&|and|of|de|for|[\p{Lu}\p{N}][\p{L}\p{N}&.'’+-]*)){0,5})/u);
    if (!m) return null;
    return clean(m[1].split(/(?:’s|'s)(?=\s|$)/)[0].replace(/\s+(?:and|of|for|&)$/i, ''));
}
// The name just before a verb: "…its foundation as Star Cement continues as…" -> "Star Cement"
function tailName(t) {
    const m = t.match(/((?:[\p{Lu}\p{N}][\p{L}\p{N}&.'’+-]*)(?:\s+(?:&|and|of|[\p{Lu}\p{N}][\p{L}\p{N}&.'’+-]*)){0,4})$/u);
    return m ? clean(m[1]) : null;
}
const okOrg = (n) => Boolean(n) && n.length >= 2 && n.length <= 70 && n.split(/\s+/).length <= 7
    && !/^(the|a|an|in|on|at|this|why|how|who|what|when|india|indian|new|state|govt|government|city|day|over|more|top|after)$/i.test(n.split(/\s+/)[0]);

const stripLabel = (t) => t.replace(/^(exclusive|breaking|update|just in|news|report)\s*[:|–—-]\s*/i, '');

/**
 * The opportunity in a headline, or null.
 * { kind, name, org, upcoming }: name is what it is (the event, the brief, the opening),
 * org who to talk to when the headline says (the sponsor, the body asking, the company opening).
 */
export function readOpportunity(rawTitle) {
    const t = stripLabel(clean(rawTitle));
    if (!t || NOT_STORY.test(t)) return null;
    const short = t.length > 120 ? `${t.slice(0, 117)}…` : t;
    let m;

    // briefs: an organisation asking agencies to pitch or bid (not one that has picked one)
    const AGENCY = String.raw`(?:creative|advertising|ad|media|digital|social media|influencer|pr|public relations|branding|brand|event(?:s)?(?: management)?|marketing|communications?|publicity|activation|experiential|production)\s+(?:agency|agencies|partner|partners|firm|firms)`;
    const DECIDED = /\b(wins?|won|bags?|bagged|retains?|retained|appoints?|appointed|awarded|names|named|picks|picked|selects|selected|hands|handed|onboards|ropes in|launches (?:a |an |new |its own )?(?:\w+ )?agency|sets up|starts (?:a |an |new |its own )?(?:\w+ )?agency|landscape|tracking|worth of pitches)\b/i;
    if (!DECIDED.test(t) && (new RegExp(AGENCY, 'i').test(t) || /\b(tender|rfp|request for proposal|expression of interest|eoi|empanel(?:ment|s)?)\b/i.test(t))
        && /\b(agency|agencies|advertis|publicity|branding|event management|creative|campaign|promotion|marketing)\b/i.test(t)
        && !/\b(advertising rights|ad rights|skywalk|toll|construction|civil works|power project|mw\b|pumped storage|metro rail line|notification \d{4})\b/i.test(t)) {
        const ask = new RegExp(String.raw`^(.+?)\s+(?:calls? for|invites?|seeks?|is seeking|floats?|issues?|opens?|announces?|begins?|kicks off|starts?|initiates?|to empanel|empanels?|looking for|on the lookout for|puts out|hunts for|scouts for|on the hunt for|in search of)\s+(?:an?\s+|the\s+|its\s+|fresh\s+|new\s+)*(?:[\w&-]+\s+){0,5}?(?:${AGENCY}|agency|agencies|pitch(?:es)?|bids?|tenders?|rfps?|proposals?|expressions? of interest|eoi|empanelment|review)\b`, 'i');
        if ((m = t.match(ask))) {
            const org = leadName(m[1]) || clean(m[1]);
            if (okOrg(org)) return { kind: 'brief', name: short, org, upcoming: true };
        }
        if (/\b(agency review|account review|creative pitch|media pitch|pitch for (?:its|the)|tender for|rfp for|empanelment of|selection of (?:an? )?(?:\w+ ){0,3}agenc)/i.test(t)) {
            const org = leadName(t);
            if (okOrg(org)) return { kind: 'brief', name: short, org, upcoming: true };
        }
    }

    if (NOT_IT.test(t)) return null;

    // sponsors: a brand putting money into an event
    const SPON = String.raw`(?:title sponsor|presenting sponsor|principal sponsor|associate sponsor|official sponsor|lead sponsor|co-sponsor|official partner|presenting partner|title partner|associate partner|official [\w-]+ partner|powered by partner|sponsor)`;
    // broadcasting and ticketing deals are media buys, not sponsorships to activate
    const MEDIA_DEAL = /\b(broadcast(?:ing)?|streaming|media rights|telecast|ticketing|digital rights|ott)\s+(?:partner|rights|deal)/i;
    if (!MEDIA_DEAL.test(t) && new RegExp(String.raw`\b${SPON}\b|\bpresented by\b|\bseeks? sponsors\b|\binvites? sponsors\b|\bsponsorship opportunit`, 'i').test(t)) {
        const ev = eventName(t);
        if (/\b(seeks?|invites?|looking for|on the lookout for)\s+sponsors\b|\bsponsorship opportunit/i.test(t)) {
            if (ev) return { kind: 'sponsor', name: ev, org: null, upcoming: true, seeking: true };
        }
        const verbs = String.raw`(?:continues as|returns as|comes on ?board as|joins as|signs (?:on|up) as|named(?: as)?|announced as|unveiled as|confirmed as|is|becomes|stays as|partners with .+? as|celebrates .+? as)`;
        if ((m = t.match(new RegExp(String.raw`^(.+?)\s+${verbs}\s+(?:the\s+|an?\s+)?(?:new\s+)?${SPON}`, 'i')))) {
            const org = /\s(?:as|with|after|and)\s/i.test(m[1]) ? tailName(m[1]) : leadName(m[1]);
            if (okOrg(org)) return { kind: 'sponsor', name: ev || short, org, upcoming: true };
        }
        // "IFL welcomes BYD as official partner", "PRAVAAH announces BC Lions as presenting partner"
        if ((m = t.match(new RegExp(String.raw`\b(?:welcomes|announces|names|unveils|ropes in|signs|onboards)\s+(.+?)\s+as\s+(?:the\s+|its\s+|an?\s+)?(?:new\s+)?${SPON}`, 'i')))) {
            const org = leadName(m[1]);
            if (okOrg(org)) return { kind: 'sponsor', name: ev || short, org, upcoming: true };
        }
        if ((m = t.match(/^(.+?)\s+(?:to sponsor|sponsors|will sponsor|bags title rights|bags sponsorship|acquires title rights)\b/i))) {
            const org = leadName(m[1]);
            if (okOrg(org) && ev) return { kind: 'sponsor', name: ev, org, upcoming: true };
        }
        if ((m = t.match(/\bpresented by\s+(.+?)(?:\s*[,:;|–—]|\s+(?:to|in|at|on|from|returns|kicks|begins|starts|announces|unveils)\b|$)/i))) {
            const org = leadName(m[1]);
            if (okOrg(org) && ev) return { kind: 'sponsor', name: ev, org, upcoming: true };
        }
    }
    // "Brigade Enterprises partners with Karnataka govt for Bengaluru Sustainability Summit 2027"
    if ((m = t.match(/^(.+?)\s+(?:partners|ties up|teams up|collaborates|joins hands)\s+with\s+.+?\s+for\s+(.+)$/i))) {
        const ev = eventName(m[2]);
        const org = leadName(m[1]);
        if (ev && okOrg(org) && !PAST.test(t)) return { kind: 'sponsor', name: ev, org, upcoming: true };
    }

    // openings: places customers walk into (not offices, plants or public buildings)
    const PLACE = String.raw`(?:store|stores|showroom|showrooms|outlet|outlets|flagship|mall|hotel|resort|hospital|clinic|clinics|restaurant|restaurants|cafe|café|cafes|experience (?:centre|center|zone|store|studio)|dealership|dealerships|sales and service (?:centres|centers)|multiplex|boutique|salon|lounge|bakery|brewery|food court|hypermarket|supermarket)`;
    const PUBLIC = /^(?:cm|chief minister|minister|governor|pm|president|mayor|collector|govt|government|state|city|corporation|district|tdb|sebi|rbi|railways?|airport|police|army|navy)\b|\b(?:cm|minister)$/i;
    if (new RegExp(String.raw`\b${PLACE}\b`, 'i').test(t) && !/\b(closes|closed|shuts|shut down|to close|closure|sealed|demolish|fire|robbery|theft|raid|box office)\b/i.test(t)) {
        const upcoming = /\b(to open|set to open|will open|plans? to open|to launch|set to launch|to debut|to come up|coming up|to be inaugurated|soon|next month|this month|on (?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\w*\s+\d)/i.test(t);
        let org = null;
        if ((m = t.match(new RegExp(String.raw`^(.+?)\s+(?:opens?|inaugurates?|launches?|unveils?|debuts?|opened|inaugurated|unveiled|launched|to open|set to open|will open|plans? to open|to launch|set to launch|adds?|enters .+?,\s*opens?)\s+(?:[\w’'₹,.-]+\s+){0,6}?${PLACE}\b`, 'i')))) org = leadName(m[1]);
        else if ((m = t.match(/^(.+?)(?:,\s.+?,)?\s+(?:opens|opened|to open|set to open|will open|debuts|launches)\s+(?:in|at|near|on)\s+/i))) org = leadName(m[1]);
        // "Abhishek Bachchan opens Omega’s new store": the store is Omega's
        const owner = t.match(new RegExp(String.raw`\b(?:opens?|inaugurates?|launches?|unveils?|opened|inaugurated)\s+((?:[\p{Lu}\p{N}][\p{L}\p{N}&.+-]*\s+){0,3}[\p{Lu}\p{N}][\p{L}\p{N}&.+-]*)(?:’s|'s)\s+(?:[\w-]+\s+){0,3}?${PLACE}\b`, 'u'));
        if (owner) org = clean(owner[1]);
        if (org && okOrg(org) && !PUBLIC.test(org) && !/\b(?:cm|chief minister|minister|governor|collector|mayor|mla)\b/i.test(org)) return { kind: 'opening', name: short, org, upcoming };
    }

    // events: an expo, summit, festival… that is still to come
    const ev = eventName(t);
    if (ev && !PAST.test(t)) {
        // "Chennai Mathematical Institute to host GenAI Summit": who is running it
        const host = t.match(/^(.+?)\s+(?:to host|will host|to organise|to organize|organises|organizes|to conduct|announces|unveils|launches)\b/i);
        const org = host ? leadName(host[1]) : null;
        const named = org && okOrg(org) && !ev.startsWith(org) && org.split(/\s+/).some((w) => !GENERIC.test(w)) ? org : null;
        return { kind: 'event', name: ev, org: named, upcoming: AHEAD.test(t) };
    }
    return null;
}

/** One key per opportunity across headlines: kind + the name's main words */
export function oppGroupKey(kind, name) {
    const words = String(name || '').toLowerCase()
        .replace(/\b20\d\d\b|\bseason \d+\b|\b\d+(?:st|nd|rd|th) edition\b/g, ' ')
        .match(/[\p{L}\p{N}]+/gu) || [];
    return `${kind}:${words.filter((w) => !['the', 'of', 'and', 'in', 'at', 'for', 'on', 'a', 'an'].includes(w)).slice(0, 6).join(' ')}`;
}

/* ---------- grouping ---------- */

const hash = (s) => crypto.createHash('sha1').update(s).digest('hex').slice(0, 14);
// An event's own words, so "Kia Tennis Premier League Season 8" = "Tennis Premier League season 8"
const eventKey = (name) => {
    const words = String(name || '').replace(/[’']s\b/g, '').toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
    return words.filter((w) => !GENERIC.test(w)).slice(-2).join(' ');
};
const INDIA = /\b(india|indian|bharat|rs\.?|inr|crores?|lakhs?|mumbai|delhi|chennai|bengaluru|bangalore|hyderabad|pune|kolkata|kochi|kerala|gurugram|noida|ahmedabad|jaipur)\b|₹/i;
const decay = (ms, now) => Math.max(0.3, 1 - (now - ms) / (21 * DAY));

/**
 * Stories -> opportunities, best first. Events and openings are kept only in the South
 * (where we can be on the ground); briefs and sponsors anywhere in India. Anything over
 * is dropped; an event needs a date or words saying it is still to come.
 */
export function groupOpportunities(stories, now = Date.now()) {
    const groups = new Map();
    for (const s of stories) {
        const o = readOpportunity(s.title);
        if (!o) continue;
        let where = placesIn(`${s.title} ${s.summary || ''}`);
        if (!where.cities.length && !where.states.length) where = placesIn(s.source);
        const south = where.states.some((st) => SOUTH_STATES.has(st));
        if ((o.kind === 'event' || o.kind === 'opening') && !south) continue;
        // briefs and sponsors: India only
        if (!where.states.length && !INDIA.test(`${s.title} ${s.source}`)) continue;
        // a state or city is not a client ("Tamil Nadu to open 600-bed hospital")
        if (o.org) {
            const rest = o.org.split(/\s+/).filter((w) => !placesIn(w).states.length && !GENERIC.test(w) && !/^(?:govt|government|cm|chief|minister|corporation|state)$/i.test(w));
            if (!rest.length) o.org = null;
        }
        if (o.kind === 'opening' && !o.org) continue;
        const date = o.kind === 'brief' ? null : findDate(s.title, s.published);
        if (date && date.end < now - DAY / 2) continue;
        if (o.kind === 'event' && !date && !o.upcoming) continue;
        const ahead = Boolean(date && date.start > now) || o.upcoming;
        // a store that already opened is worth a call for two weeks
        if (o.kind === 'opening' && !ahead && s.published < now - 14 * DAY) continue;
        const city = where.cities[0]?.city || '';
        const firstWord = (n) => String(n || '').toLowerCase().match(/[\p{L}\p{N}]+/u)?.[0] || '';
        const gk = o.kind === 'opening' ? `opening:${firstWord(o.org)} ${city.toLowerCase()}`
            : o.kind === 'brief' ? `brief:${firstWord(o.org)} ${oppGroupKey('', o.name).split(' ').slice(1, 4).join(' ')}`
                : o.kind === 'sponsor' && o.org ? `sponsor:${firstWord(o.org)} ${eventKey(o.name)}`
                    : `${o.kind}:${eventKey(o.name)} ${(where.states[0] || "").toLowerCase()}`;
        let g = groups.get(gk);
        if (!g) {
            g = { key: `opp${hash(gk)}`, kind: o.kind, names: {}, orgs: {}, upcoming: false, seeking: false, date: null, south: false, cities: {}, states: {}, sources: [] };
            groups.set(gk, g);
        }
        g.names[o.name] = (g.names[o.name] || 0) + 1;
        if (o.org) g.orgs[o.org] = (g.orgs[o.org] || 0) + 1;
        g.upcoming = g.upcoming || ahead;
        g.seeking = g.seeking || Boolean(o.seeking);
        g.south = g.south || south;
        if (date && (!g.date || date.start < g.date.start)) g.date = date;
        for (const c of where.cities) g.cities[c.city] = (g.cities[c.city] || 0) + 1;
        for (const st of where.states) g.states[st] = (g.states[st] || 0) + 1;
        if (!g.sources.some((x) => x.link === s.link || x.title === s.title)) {
            g.sources.push({ title: s.title, link: s.link, source: s.source, date: s.published, via: s.via || null });
        }
    }
    const top = (o) => Object.entries(o).sort((a, b) => b[1] - a[1] || a[0].length - b[0].length)[0]?.[0] || null;
    const ranked = (o) => Object.entries(o).sort((a, b) => b[1] - a[1]).map(([k]) => k);
    return [...groups.values()].map((g) => {
        const sources = g.sources.sort((a, b) => b.date - a.date);
        const latest = sources[0].date;
        const days = g.date ? (g.date.start - now) / DAY : null;
        // sooner is better, but not so soon there's no time to do anything
        const soon = days == null ? 0 : days < 3 ? 0.5 : days <= 45 ? 2 : days <= 90 ? 1 : 0.5;
        const score = Math.round((KINDS[g.kind].weight * decay(latest, now) + (g.south ? 2 : 0) + (g.upcoming ? 1 : 0) + soon + Math.min(1, (sources.length - 1) * 0.25)) * 10) / 10;
        return {
            key: g.key,
            kind: g.kind,
            name: top(g.names),
            org: top(g.orgs),
            upcoming: g.upcoming,
            seeking: g.seeking,
            date: g.date,
            south: g.south,
            cities: ranked(g.cities),
            states: ranked(g.states),
            latest,
            score,
            sources: sources.slice(0, 6),
        };
    }).sort((a, b) => b.score - a.score || b.latest - a.latest);
}
