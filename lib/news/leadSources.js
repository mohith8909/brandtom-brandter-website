/*
 * Extra sources read only for the staff Lead Radar (not shown on the public News page):
 * business, industry and city news feeds, and targeted Google News searches for each
 * kind of sign in each region. Only stories with a lead sign are kept.
 */

// Feeds checked to be working (Dec 2026)
export const LEAD_FEEDS = [
    // startups and funding
    { source: 'Entrackr', topic: 'startups', url: 'https://entrackr.com/rss' },
    { source: 'TechCrunch', topic: 'startups', url: 'https://techcrunch.com/tag/india/feed/' },
    { source: 'The Ken', topic: 'companies', url: 'https://the-ken.com/feed/' },
    { source: 'MediaNama', topic: 'companies', url: 'https://www.medianama.com/feed/' },
    // business desks
    { source: 'The Hindu', topic: 'companies', url: 'https://www.thehindu.com/business/feeder/default.rss' },
    { source: 'Times of India', topic: 'companies', url: 'https://timesofindia.indiatimes.com/rssfeeds/1898055.cms' },
    { source: 'Moneycontrol', topic: 'companies', url: 'https://www.moneycontrol.com/rss/business.xml' },
    { source: 'Moneycontrol', topic: 'companies', url: 'https://www.moneycontrol.com/rss/latestnews.xml' },
    { source: 'New Indian Express', topic: 'companies', url: 'https://www.newindianexpress.com/business/rssfeed/?id=172' },
    { source: 'Deccan Chronicle', topic: 'companies', url: 'https://www.deccanchronicle.com/google_feeds.xml' },
    // industries
    { source: 'Economic Times', topic: 'companies', url: 'https://economictimes.indiatimes.com/industry/rssfeeds/13352306.cms' },
    { source: 'ET Auto', topic: 'companies', url: 'https://economictimes.indiatimes.com/industry/auto/rssfeeds/13359412.cms' },
    { source: 'ET Healthcare', topic: 'companies', url: 'https://economictimes.indiatimes.com/industry/healthcare/biotech/rssfeeds/13358050.cms' },
    { source: 'ET HealthWorld', topic: 'companies', url: 'https://health.economictimes.indiatimes.com/rss/topstories' },
    { source: 'ET BFSI', topic: 'companies', url: 'https://bfsi.economictimes.indiatimes.com/rss/topstories' },
    { source: 'ET Hospitality', topic: 'companies', url: 'https://hospitality.economictimes.indiatimes.com/rss/topstories' },
    { source: 'ET HRWorld', topic: 'companies', url: 'https://hr.economictimes.indiatimes.com/rss/topstories' },
    // IPOs
    { source: 'Economic Times', topic: 'companies', url: 'https://economictimes.indiatimes.com/markets/ipos/fpos/rssfeeds/14655708.cms' },
    { source: 'Business Standard', topic: 'companies', url: 'https://www.business-standard.com/rss/markets-106.rss' },
    { source: 'BusinessLine', topic: 'companies', url: 'https://www.thehindubusinessline.com/markets/feeder/default.rss' },
    { source: 'Mint', topic: 'companies', url: 'https://www.livemint.com/rss/markets' },
    // South Indian cities
    { source: 'The Hindu Chennai', topic: 'companies', url: 'https://www.thehindu.com/news/cities/chennai/feeder/default.rss' },
    { source: 'The Hindu Bengaluru', topic: 'companies', url: 'https://www.thehindu.com/news/cities/bangalore/feeder/default.rss' },
    { source: 'The Hindu Hyderabad', topic: 'companies', url: 'https://www.thehindu.com/news/cities/Hyderabad/feeder/default.rss' },
    { source: 'The Hindu Kochi', topic: 'companies', url: 'https://www.thehindu.com/news/cities/Kochi/feeder/default.rss' },
    { source: 'The Hindu Coimbatore', topic: 'companies', url: 'https://www.thehindu.com/news/cities/Coimbatore/feeder/default.rss' },
    { source: 'The Hindu Madurai', topic: 'companies', url: 'https://www.thehindu.com/news/cities/Madurai/feeder/default.rss' },
    { source: 'The Hindu Thiruvananthapuram', topic: 'companies', url: 'https://www.thehindu.com/news/cities/Thiruvananthapuram/feeder/default.rss' },
    { source: 'The Hindu Visakhapatnam', topic: 'companies', url: 'https://www.thehindu.com/news/cities/Visakhapatnam/feeder/default.rss' },
    { source: 'Times of India Chennai', topic: 'companies', url: 'https://timesofindia.indiatimes.com/rssfeeds/2950623.cms' },
    { source: 'Times of India Bengaluru', topic: 'companies', url: 'https://timesofindia.indiatimes.com/rssfeeds/-2128833038.cms' },
    { source: 'Times of India Hyderabad', topic: 'companies', url: 'https://timesofindia.indiatimes.com/rssfeeds/-2128816011.cms' },
];

const REGIONS = ['Chennai OR "Tamil Nadu"', 'Bengaluru OR Karnataka', 'Hyderabad OR Telangana', 'Kerala OR Kochi', 'Coimbatore OR Madurai', 'Mumbai OR Pune', 'Delhi OR Gurugram OR Noida', 'India'];

// Google News searches, each looking for one kind of sign
const BASE_QUERIES = [
    '"chief marketing officer" appointed',
    '"head of marketing" OR "marketing head" joins',
    '"chief marketing officer" quits OR steps down OR exits',
    '"creative mandate" OR "media mandate" OR "agency review" OR "creative pitch"',
    'startup raises "Series A" OR "Series B" OR "seed round"',
    'brand rebrand OR "new brand identity" OR "brand refresh"',
    'brand "enters" market OR "forays into" OR "launches in"',
    '"opens first store" OR "new stores" OR "expansion plan" brand',
    'files DRHP IPO',
    '"D2C brand" raises OR launches',
    'brand ambassador signs OR "appoints brand ambassador"',
];

export const LEAD_QUERIES = [
    ...BASE_QUERIES.map((q) => `${q} India`),
    ...REGIONS.slice(0, 5).flatMap((r) => [
        `(${r}) startup raises funding`,
        `(${r}) company launches brand OR "new showroom" OR "new store"`,
        `(${r}) appoints "marketing" head OR CMO`,
    ]),
    ...REGIONS.slice(5, 7).map((r) => `(${r}) brand appoints CMO OR rebrand OR "raises"`),
];
