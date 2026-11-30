/*
 * The publishers the News page collects from: free RSS feeds that Indian business
 * publications provide for exactly this use (headline, short summary, link back).
 *
 * To add a source: add one line with its RSS address and the topic it belongs to.
 * Each was checked to be live when it was added.
 */

export const TOPICS = [
    { id: 'all', label: 'All news' },
    { id: 'brands', label: 'Brands', color: 'var(--c-magenta)' },
    { id: 'campaigns', label: 'Campaigns & Ads', color: 'var(--c-coral)', isNew: true },
    { id: 'launches', label: 'New Startups', color: 'var(--c-plum)' },
    { id: 'startups', label: 'Startups', color: 'var(--c-royal)' },
    { id: 'companies', label: 'Companies', color: 'var(--c-blue)' },
    { id: 'realestate', label: 'Real Estate', color: 'var(--c-lime)' },
];

export const FEEDS = [
    // Startups
    { source: 'Inc42', topic: 'startups', url: 'https://inc42.com/feed/' },
    { source: 'Inc42', topic: 'startups', url: 'https://inc42.com/buzz/feed/' },
    { source: 'YourStory', topic: 'startups', url: 'https://yourstory.com/feed' },
    { source: 'Economic Times', topic: 'startups', url: 'https://economictimes.indiatimes.com/small-biz/startups/rssfeeds/11993050.cms' },
    { source: 'ET Tech', topic: 'startups', url: 'https://economictimes.indiatimes.com/tech/startups/rssfeeds/78570540.cms' },

    // Brands, marketing and retail
    { source: 'ET BrandEquity', topic: 'brands', url: 'https://brandequity.economictimes.indiatimes.com/rss/topstories' },
    { source: 'ET BrandEquity', topic: 'brands', url: 'https://brandequity.economictimes.indiatimes.com/rss/marketing' },
    { source: 'ET BrandEquity', topic: 'brands', url: 'https://brandequity.economictimes.indiatimes.com/rss/advertising' },
    { source: 'afaqs!', topic: 'brands', url: 'https://www.afaqs.com/rss' },
    { source: 'ET Retail', topic: 'brands', url: 'https://retail.economictimes.indiatimes.com/rss/topstories' },
    { source: 'Social Samosa', topic: 'brands', url: 'https://www.socialsamosa.com/rss' },
    { source: 'BestMediaInfo', topic: 'brands', url: 'https://www.bestmediainfo.com/rss' },
    { source: 'MediaNews4U', topic: 'brands', url: 'https://www.medianews4u.com/feed/' },

    // Companies
    { source: 'Mint', topic: 'companies', url: 'https://www.livemint.com/rss/companies' },
    { source: 'Mint', topic: 'companies', url: 'https://www.livemint.com/rss/industry' },
    { source: 'Business Standard', topic: 'companies', url: 'https://www.business-standard.com/rss/companies-101.rss' },
    { source: 'BusinessLine', topic: 'companies', url: 'https://www.thehindubusinessline.com/companies/feeder/default.rss' },
    { source: 'BusinessLine', topic: 'companies', url: 'https://www.thehindubusinessline.com/info-tech/feeder/default.rss' },
    { source: 'Economic Times', topic: 'companies', url: 'https://economictimes.indiatimes.com/news/company/corporate-trends/rssfeeds/2143429.cms' },

    // Real estate
    { source: 'ET Realty', topic: 'realestate', url: 'https://realty.economictimes.indiatimes.com/rss/topstories' },
    { source: 'ET Realty', topic: 'realestate', url: 'https://realty.economictimes.indiatimes.com/rss/residential' },
    { source: 'Economic Times', topic: 'realestate', url: 'https://economictimes.indiatimes.com/industry/services/property-/-cstruction/rssfeeds/13358319.cms' },
    { source: 'Hindustan Times', topic: 'realestate', url: 'https://www.hindustantimes.com/feeds/rss/real-estate/rssfeed.xml' },
    { source: 'BusinessLine', topic: 'realestate', url: 'https://www.thehindubusinessline.com/news/real-estate/feeder/default.rss' },
];

// Names offered as quick searches. Only the ones that are actually in the news right
// now are shown, busiest first.
export const TRENDING_CANDIDATES = [
    'Reliance', 'Tata', 'Adani', 'Infosys', 'TCS', 'Wipro', 'HDFC', 'ICICI', 'Airtel', 'Jio',
    'Mahindra', 'Maruti', 'Bajaj', 'Hero MotoCorp', 'Ola Electric', 'Zomato', 'Swiggy', 'Zepto', 'Blinkit',
    'Flipkart', 'Amazon', 'Meesho', 'Nykaa', 'Paytm', 'PhonePe', 'Razorpay', 'Zerodha', 'Groww',
    'boAt', 'Lenskart', 'Myntra', 'BYJU', 'PhysicsWallah', 'OYO', 'Hindustan Unilever', 'ITC',
    'Nestle', 'Asian Paints', 'Titan', 'Godrej', 'DLF', 'Prestige', 'Sobha', 'Lodha',
    'Apple', 'Google', 'Samsung', 'Xiaomi', 'Starbucks', 'Coca-Cola', 'Pepsi', 'Nike',
];

/*
 * Newly launched Indian startups: Google News searches run every 30 minutes (last 7 days).
 * Results are then filtered (lib/news/store.js) to keep only early-stage launch stories.
 */
export const LAUNCH_QUERIES = [
    'startup "pre-seed" OR "seed round" OR "seed funding" India',
    'startup "launches" OR "unveils" OR "debuts" India founders',
    '"emerges from stealth" OR "out of stealth" OR "new startup" India',
    'startup "angel round" OR "angel funding" India',
];

/*
 * "Campaigns & Ads": stories about advertising and brand-building, picked out of every
 * feed by their headline (ad films, campaigns, rebrands, brand ambassadors, agency wins).
 */
export const CAMPAIGN_SIGNAL = new RegExp([
    /\b(ad|ads|advert|adverts|advertisement|ad film|tvc|jingle|brand film)\b/.source,
    /\bcampaigns?\b/.source,
    /\b(rebrand(s|ed|ing)?|brand refresh|new (logo|brand identity)|brand identity|tagline)\b/.source,
    /\bbrand ambassadors?\b|\bropes? in\b|\bonboards?\b.*\b(face|ambassador)\b/.source,
    /\b(creative|media|digital|social media) (mandate|duties|account)\b|\b(bags?|wins?|retains?) .*mandate\b/.source,
    /\b(influencer|creator)[- ](led|campaign|marketing)\b/.source,
    /\b(title sponsor|co-branded|festive (push|campaign))\b/.source,
].join('|'), 'i');
// "campaign" in politics and public health is not advertising
export const NOT_CAMPAIGN = /\b(election|poll|polls|bjp|congress|aap|minister|govt|government|police|protest|vaccination|cleanliness|drive against|crackdown|lok sabha|assembly)\b/i;

// How much a topic lifts a story up "All news", in hours: brand stories come first
export const BOOST_HOURS = { campaigns: 3, brands: 1.5 };
