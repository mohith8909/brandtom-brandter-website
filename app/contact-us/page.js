import Header from '@/components/Header/Header';
import Footer from '@/components/Footer/Footer';
import ContactHero from '@/components/Contact/ContactHero';
import BriefBuilder from '@/components/Contact/BriefBuilder';
import ContactInfo from '@/components/Contact/ContactInfo';
import ContactMap from '@/components/Contact/ContactMap';

const TITLE = "Contact Us in Chennai & Kochi | Brandtom & Brandter";
const DESCRIPTION = "Send Brandtom & Brandter a project brief in a minute, or email, call or WhatsApp our Chennai and Kochi teams. We reply within a working day.";

export const metadata = {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: '/contact-us' },
    openGraph: { type: 'website', url: '/contact-us', siteName: 'Brandtom & Brandter', locale: 'en_IN', title: TITLE, description: DESCRIPTION },
    twitter: { card: 'summary_large_image', title: TITLE, description: DESCRIPTION },
};

export default function ContactPage() {
    return (
        <main id="main-content">
            <Header />
            <ContactHero />
            <BriefBuilder />
            <ContactInfo />
            <ContactMap />
            <Footer hideCta={true} />
        </main>
    );
}
