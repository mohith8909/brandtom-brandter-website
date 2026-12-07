/*
 * One place for the site's navigation and contact details, shared by the header,
 * the phone menu, the footer and the floating WhatsApp button.
 */

// The live site's address, for links shared outside the site (search engines, social cards)
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://brandtomandbrandter.com').replace(/\/+$/, '');

// WhatsApp chats open with a message already written; whatsappHref() builds a link for any message
const WHATSAPP_NUMBER = '919585050047';
export const WHATSAPP_HELLO = 'Hi Brandtom & Brandter, I would like to discuss a project.';
export const whatsappHref = (text = WHATSAPP_HELLO) => `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(text)}`;

export const CONTACT = {
    phone: '+91 95850 50047',
    tel: 'tel:+919585050047',
    email: 'contactus@brandtomandbrandter.com',
    whatsapp: whatsappHref(),
    address: '2 A, M P Avenue, Abbusali St, Saligramam, Chennai, Tamil Nadu 600093',
    company: 'Brandtom & Brandter India Pvt. Ltd.',
};

// Our offices, head office first, each with its own Google Maps listing:
// "maps" opens the listing, "embed" is the map shown on the Contact Us page.
const embed = ({ lat, lng, place, name }) => `https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3886.79!2d${lng}!3d${lat}!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s${place}!2s${encodeURIComponent(name)}!5e0!3m2!1sen!2sin`;
export const OFFICES = [
    {
        city: 'Chennai',
        label: 'Head office',
        address: CONTACT.address,
        email: CONTACT.email,
        phone: CONTACT.phone,
        tel: CONTACT.tel,
        maps: 'https://www.google.com/maps/search/?api=1&query=Brandtom%20%26%20Brandter%20India%20Private%20Limited%2C%20Saligramam%2C%20Chennai',
        embed: 'https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3886.791908135122!2d80.19956119999999!3d13.048913599999999!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x3a52670068db71f7%3A0x13dc340cc2e4efd0!2sBrandtom%20%26%20Brandter%20India%20Private%20Limited!5e0!3m2!1sen!2sin!4v1769489543786!5m2!1sen!2sin',
    },
    {
        city: 'Kochi',
        label: 'Kochi branch',
        address: 'Upper ground floor, Nediyathu N Square Mall, Room No. 19, 1011/R1, Market Rd, East Fort Gate, Thrippunithura, Kochi, Keralam 682301',
        email: 'kochi@brandtomandbrandter.com',
        phone: '+91 92920 50047',
        tel: 'tel:+919292050047',
        maps: 'https://maps.app.goo.gl/unJ8UMMNUWpjfyzaA',
        embed: embed({ lat: 9.9458024, lng: 76.3506596, place: '0x3b0873cd7ee1bfb3%3A0x48f2729bc3d1eef0', name: 'Brandtom & Brandter India Private Limited' }),
    },
];

export const SOCIALS = [
    { label: 'Instagram', href: 'https://www.instagram.com/brandtom_brandter?igsh=MWgzNzEyYTN5Nmxqbg==' },
    { label: 'Facebook', href: 'https://www.facebook.com/share/17J73h24vn/' },
    { label: 'LinkedIn', href: 'https://www.linkedin.com/company/brandom-brandter/' },
];

// Main pages. "page" is the path that marks the link as the current page.
// About is a section of the home page for now.
export const PAGES = [
    { href: '/', label: 'Home', page: '/' },
    { href: '/#about', label: 'About Us' },
    { href: '/services', label: 'Our Services', page: '/services', hasServices: true },
    { href: '/news', label: 'News', page: '/news' },
    { href: '/contact-us', label: 'Contact Us', page: '/contact-us' },
];

// The eight services, in the same order as the Services page. The slug is the id of the
// service's card there, so /services#slug opens it. "includes" (three points, drawn from
// each service's description on the Services page) feeds the header's services dropdown.
export const SERVICES = [
    { slug: 'creative-campaigns', name: 'Creative Campaigns', blurb: 'Ideas that get noticed', color: 'var(--c-coral)', includes: ['Campaign concepts', 'Full-scale execution', 'Built for attention and engagement'] },
    { slug: 'brand-strategy', name: 'Brand Strategy & Ideation', blurb: 'Positioning with purpose', color: 'var(--c-blue)', includes: ['Core brand strategy', 'Positioning', 'Big, defining ideas'] },
    { slug: 'content-copywriting', name: 'Content & Communication', blurb: 'A voice people remember', color: 'var(--c-magenta)', includes: ['Brand voice', 'Copywriting', 'Messaging'] },
    { slug: 'digital-marketing', name: 'Digital Marketing', blurb: 'Reach, measured', color: 'var(--c-royal)', includes: ['Targeted ads', 'Social media', 'SEO'] },
    { slug: 'graphic-design', name: 'Graphic Designing', blurb: 'Visuals with impact', color: 'var(--c-plum)', includes: ['Visual content', 'Ideas made clear', 'Design with visual impact'] },
    { slug: 'content-production', name: 'Content Production', blurb: 'Ad films, shoots, social', color: 'var(--c-coral)', includes: ['Ad films and videos', 'Product shots', 'Social media content'] },
    { slug: 'brand-communication', name: 'Brand Communication', blurb: 'Values into stories', color: 'var(--c-blue)', includes: ['Voice and narration', 'Visual language', 'Values told as stories'] },
    { slug: 'influencer-marketing', name: 'Influencer Marketing', blurb: 'Trusted voices, real growth', color: 'var(--c-lime)', includes: ['Trusted creators', 'Authentic promotion', 'Reach and credibility'] },
];

export const serviceHref = (slug) => `/services#${slug}`;

// The project brief form on the Contact Us page; with a slug, that service comes pre-picked
export const BRIEF_HREF = '/contact-us#brief';
export const briefHref = (slug) => (slug ? `/contact-us?service=${slug}#brief` : BRIEF_HREF);
