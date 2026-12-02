/*
 * Lead Radar (staff only): reads headlines for signs that a company is about to need a
 * marketing or advertising agency, and names the company. Pure functions; the news
 * store collects and scores them (getLeads in lib/news/store.js).
 *
 * Signs, strongest first:
 *   pitch      agency pitch or review          they're actively choosing an agency
 *   cmo-new    new marketing leader            new leaders often review agencies
 *   cmo-exit   marketing leader leaving        a review usually follows the successor
 *   funding    early or growth funding round   new money goes into marketing
 *   rebrand    rebrand or new identity         needs a launch campaign
 *   entry      new market, city or category    needs local launch marketing
 *   stores     big store / outlet expansion    needs brand building
 *   ipo        heading for an IPO              needs visibility
 */

export const SIGNALS = {
    pitch: { label: 'Agency pitch or review', weight: 5 },
    'cmo-new': { label: 'New marketing leader', weight: 4 },
    'cmo-exit': { label: 'Marketing leader leaving', weight: 3 },
    funding: { label: 'Raised funding', weight: 3 },
    rebrand: { label: 'Rebrand', weight: 3 },
    entry: { label: 'New market or category', weight: 2 },
    stores: { label: 'Store expansion', weight: 2 },
    ipo: { label: 'Heading for IPO', weight: 2 },
    launch: { label: 'New startup', weight: 3 },
};

const ROLE = String.raw`(?:chief marketing officer|cmo|chief brand officer|chief growth officer|chief marketing & growth officer|head of marketing|marketing head|head of brand|brand head|vp[ -]+marketing|vice president[ -]+marketing|marketing director|director of marketing|head[ -]+marketing|sports marketing head|media solutions and marketing head)`;

// Public bodies and very large groups that don't hire agencies off a headline
const NOT_A_LEAD = /\b(coal india|gail|ntpc|ongc|sbi|lic|bpcl|hpcl|iocl|indian oil|bhel|sail|nhpc|railways?|government|govt|ministry|municipal|mahanadi|nabard|rbi|sebi|tata sons|tata group|nlc|navratna|psu|iit|iim|iisc|aiims)\b/i;
// Not company news at all
const NOT_NEWS = /\b(tracker|who is|explained|what is|how to|recap|round-?up|weekly|top \d+|list of|protest|strike|enters (?:its )?(?:second|third|fourth|fifth|\d+(?:st|nd|rd|th)) (?:day|week))\b/i;
// Moving into a market abroad is no lead for an Indian agency
const ABROAD = /\b(?:enters?|forays? into|launches in|expands? (?:in)?to)\s+(?:the\s+)?(?:mexico|us|usa|u\.s\.|america|uk|britain|europe|africa|australia|canada|japan|china|uae|dubai|saudi(?: arabia)?|singapore|indonesia|vietnam|brazil|germany|france|middle east|gcc)\b/i;

const clean = (s) => s.replace(/\s+/g, ' ').replace(/^[\s"'‘“]+|[\s"'’”.,;:!?]+$/g, '').trim();
const stripLabel = (t) => t.replace(/^[^:]{0,24}:\s+/, (m) => (/^(exclusive|breaking|report|watch|update|just in)/i.test(m) ? '' : m));

/** "CoinDCX Cofounder’s Astrobase" -> "Astrobase"; "Physical AI startup Ripik.ai" -> "Ripik.ai" */
function subjectName(subject) {
    let s = clean(subject);
    const afterStartup = s.split(/\bstart-?ups?\b/i);
    s = clean(afterStartup[afterStartup.length - 1]);
    // possessives: keep what comes after the last "X's " when it is followed by a name
    const pos = s.split(/(?:’s|'s|’|')\s+(?=[\p{Lu}\p{N}])/u);
    s = clean(pos[pos.length - 1]);
    // "IndiaAI Mission-backed Soket AI" -> "Soket AI"
    s = s.replace(/^(?:[\p{L}\p{N}]+\s+){0,3}[\p{L}\p{N}]+-(?:backed|funded|led|owned|based)\s+/u, '');
    // leading descriptors
    s = s.replace(/^(?:the|indian|india['’]s|homegrown|d2c|bengaluru-based|mumbai-based|delhi-based|chennai-based|gurugram-based|[\w-]+-based|fintech|edtech|healthtech|agritech|spacetech|deeptech|ai|saas|ev|beauty|fashion|food|brand)\s+/gi, '');
    return clean(s);
}

/** The first run of name-like words: "Technosport targets…" -> "Technosport" */
function leadingName(t) {
    const m = t.match(/^((?:[\p{Lu}\p{N}][\p{L}\p{N}&.'’+-]*)(?:\s+(?:&|and|of|de|[\p{Lu}\p{N}][\p{L}\p{N}&.'’+-]*)){0,4})/u);
    if (!m) return null;
    // stop at a possessive ("Swara Baby Products' Rs 800-cr" -> "Swara Baby Products")
    // and at money ("… Rs 800", "… ₹1,000")
    const name = m[1].split(/(?:’s|'s|’|')(?=\s|$)/)[0].split(/\s+(?:rs\.?|inr|usd)\b/i)[0];
    return clean(name);
}

// Words around a name that aren't part of it
function tidyName(n) {
    let x = n;
    // "Ananya Birla-led Svatantra Microfin" -> "Svatantra Microfin"
    x = x.replace(/^(?:[\p{L}\p{N}]+\s+){0,3}[\p{L}\p{N}]+-(?:backed|funded|led|owned|based)\s+/u, '');
    // "Russian Cosmetics Brand OK Beauty", "Perfume Brand Secret Alchemist", "Dialysis startup VitusCare"
    x = x.replace(/^(?:[\p{L}-]+\s+){0,2}(?:[Bb]rand|[Ll]abel|[Cc]hain|[Ss]tartup|[Cc]ompany|[Mm]aker|[Ff]irm)\s+(?=[\p{Lu}\p{N}])/u, '');
    // trailing verbs and filings: "BuzzWorks Announces", "Svatantra Microfin IPO", "X Subsidiary Files DRHP"
    x = x.replace(/\s+(?:announces|unveils|launches|files(?: drhp)?|drhp|ipo|subsidiary|arm|parent)(?:\s+.*)?$/i, '');
    return clean(x);
}

// The company named at the start of a sentence fragment
const companyFrom = (fragment) => leadingName(subjectName(fragment)) || subjectName(fragment);

// The company in the headline is itself an agency (a competitor, not a lead)
const AGENCY_NEWS = /\b(agency|agencies|creative services|ad firm|advertising firm|pr firm|communications firm|media firm)\b/i;

export const okName = (n) => Boolean(n) && n.length >= 2 && n.length <= 60 && n.split(/\s+/).length <= 6 && /^[\p{Lu}\p{N}]/u.test(n)
    && !/[,;:!?]/.test(n)
    && !/^(the|a|an|in|on|at|by|this|why|how|who|what|when|india|indian|weekly|new|ex|former|two|three|four|five|meet|from|lender|wedding|italian|bubble|actress|actor|cricketer|exclusive|watch|navratna|bollywood|celebrity|\d+-year-old)$/i.test(n.split(/\s+/)[0])
    && !/^(ex|former)-/i.test(n)
    && !/\b(scientist|founder|founders|team|veteran|engineer|grad|alumni|executive)\b/i.test(n);

/** Every agency-need sign in a headline, each with the company it is about */
export function readLeadSignals(title) {
    const t = stripLabel(String(title || '').trim());
    if (!t || NOT_NEWS.test(t)) return [];
    const found = [];
    const add = (type, company) => {
        if (type === 'entry' && ABROAD.test(t) && !/\bindia/i.test(t)) return;
        const c = tidyName(clean(company || '').replace(/(?:’s|'s)$/, ''));
        if (okName(c) && !NOT_A_LEAD.test(c) && !found.some((f) => f.type === type)) found.push({ type, company: c });
    };
    let m;

    // agency pitch / review
    if ((m = t.match(/^(.+?)\s+(?:calls for|invites|initiates|begins|kicks off|starts|puts .+? up for|is holding|holds|launches)\s+(?:an?\s+|the\s+|its\s+)?(?:[\w-]+\s+){0,3}(?:pitch|agency review|account review|review)\b/i))) add('pitch', leadingName(m[1]) || m[1]);
    else if ((m = t.match(/^(.+?)\s+(?:reviews|is reviewing|to review|puts)\s+(?:its\s+)?(?:[\w-]+\s+){0,2}(?:account|business|mandate|duties)\b/i))) add('pitch', leadingName(m[1]) || m[1]);
    else if (/\b(agency review|creative pitch|media pitch|pitch for its)\b/i.test(t)) add('pitch', leadingName(t));

    // new marketing leader
    const role = new RegExp(ROLE, 'i');
    if (role.test(t)) {
        if ((m = t.match(new RegExp(String.raw`^(.+?)\s+(?:appoints|names|elevates|ropes in|hires|picks|brings in|onboards|promotes)\s+.+?\s+as\s+(?:its\s+)?(?:new\s+)?(?:\w+\s+){0,2}${ROLE}`, 'i')))) add('cmo-new', m[1]);
        else if ((m = t.match(new RegExp(String.raw`^.+?\s+joins\s+(.+?)\s+as\s+(?:its\s+)?(?:new\s+)?(?:\w+\s+){0,2}${ROLE}`, 'i')))) add('cmo-new', m[1]);
        else if ((m = t.match(new RegExp(String.raw`^.+?\s+(?:takes charge|takes over|appointed|named)\s+as\s+(?:\w+\s+){0,2}${ROLE}\s+(?:at|of)\s+(.+)$`, 'i')))) add('cmo-new', m[1].split(/\s*[,;–—-]\s+/)[0]);
        // leaving
        else if ((m = t.match(new RegExp(String.raw`^.+?\s+(?:resigns|quits|steps down|exits|moves on)\s+as\s+(.+?)(?:’s|'s)\s+(?:\w+\s+){0,2}${ROLE}`, 'i')))) add('cmo-exit', m[1]);
        else if ((m = t.match(new RegExp(String.raw`^.+?\s+(?:resigns|quits|steps down|exits|moves on)\s+as\s+(?:\w+\s+){0,2}${ROLE}\s+(?:of|at)\s+(.+?)(?:\s*[,;–—]|$)`, 'i')))) add('cmo-exit', m[1]);
        else if ((m = t.match(new RegExp(String.raw`^(.+?)(?:’s|'s)?\s+(?:\w+\s+){0,2}${ROLE}\s+.+?\s+(?:resigns|quits|steps down|exits|set to exit|to exit|moves on)\b`, 'i')))) add('cmo-exit', leadingName(m[1]) || m[1]);
    }

    // funding: a named round, or "raises/secures ₹X" straight after the verb
    // (not funds, QIPs, stake sales, loans, deals, tax or talks)
    const ROUND = /\b(pre-seed|seed round|seed funding|seed|series [a-e]|pre-series [a-e]|angel round|funding round|in funding|led by)\b/i;
    const AMOUNT = /\b(?:raises?|raised|secures?|bags?|picks up|lands)\s+(?:₹|\$|rs\.?\s*|inr\s*|usd\s*)[\d.,]+\s*(?:cr(?:ore)?|mn|million|m|lakh)\b/i;
    if ((ROUND.test(t) || AMOUNT.test(t))
        && !/\b(fund\b|fund of funds|first close|qip|stake|debt|ncd|bonds?|loan|financing|ipo|via rights|in talks|talks to|valuation of|relief|tax|deal|acquire|acquisition|order|contract|revenue|profit|bet)\b/i.test(t)) {
        const v = t.match(/^(.+?)\s+(?:raises?|raised|secures?|bags?|gets|picks up|lands|closes)\b/i);
        if (v) add('funding', companyFrom(v[1]));
    }

    // rebrand
    if ((m = t.match(/^(.+?)\s+(?:rebrands|is rebranding|unveils new (?:logo|identity|brand identity)|gets a new (?:logo|identity)|refreshes (?:its )?brand)/i))) add('rebrand', companyFrom(m[1]));

    // new market, city or category (agencies expanding are competitors, not leads)
    if (!AGENCY_NEWS.test(t) && (m = t.match(/^(.+?)\s+(?:re-enters|enters|forays into|foray into|forays in to|expands into|expands to|debuts in|marks entry into|makes entry into)\s+(?!the race|talks|into talks|a pact|pact|partnership|jv|mou)/i))) add('entry', companyFrom(m[1]));

    // store expansion
    if (!AGENCY_NEWS.test(t) && /\b(?:plans?|to open|opens?|eyes|targets?|aims for|adds?)\b[^.]*?\b\d{2,4}\s+(?:new\s+|exclusive\s+|more\s+)?(?:stores|outlets|ebos|showrooms|cafes|clinics|centres|centers)\b/i.test(t)) add('stores', leadingName(t));

    // IPO-bound
    if ((m = t.match(/\bIPO-bound\s+(.+?)(?:\s+(?:bets|plans|eyes|to|says|sees|targets|raises)\b|[,:]|$)/i))) add('ipo', m[1]);
    else if (/\b(files? (?:drhp|for ipo)|plans? (?:an? )?ipo|ipo plans?|picks bankers for .*ipo|gets sebi nod|ipo to open|revive ipo)\b/i.test(t)) add('ipo', leadingName(t));

    return found;
}

/* ---------- company names ---------- */

const SUFFIX = /\b(ltd|limited|pvt|private|inc|llp|india|industries|technologies|technology|tech|group|co|company|corporation|corp|the|ventures|solutions|labs|global)\b/g;
/** Same company across headlines: "Britannia Industries" = "Britannia" */
// (spaces dropped, so "Soket AI" = "SoketAI"; "Sula" and "Sula Vineyards" are joined later by prefix)
export const companyKey = (name) => name.toLowerCase().replace(/[’']s\b/g, '').replace(SUFFIX, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').slice(0, 3).join('');

// South India first: the agency's home market
export const SOUTH = /\b(chennai|tamil nadu|coimbatore|madurai|tiruchirappalli|trichy|salem|bengaluru|bangalore|karnataka|mysuru|hyderabad|telangana|andhra|vizag|visakhapatnam|kerala|kochi|cochin|thiruvananthapuram|kozhikode|south india|puducherry|oragadam|sriperumbudur)\b/i;
