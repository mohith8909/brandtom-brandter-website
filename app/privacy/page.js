import Link from 'next/link';
import Header from '@/components/Header/Header';
import Footer from '@/components/Footer/Footer';
import { CONTACT, OFFICES } from '@/components/site';
import styles from './page.module.css';

const TITLE = 'Privacy notice | Brandtom & Brandter';
const DESCRIPTION = 'How Brandtom & Brandter uses the details you share through this website: what we collect, why, who sees it and how to reach us about it.';

export const metadata = {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: '/privacy' },
    openGraph: { type: 'website', url: '/privacy', siteName: 'Brandtom & Brandter', locale: 'en_IN', title: TITLE, description: DESCRIPTION, images: ['/opengraph-image'] },
};

// Keep this in step with what the site actually does (the brief form in
// app/api/brief/route.js, the map on Contact Us, the WhatsApp button).
const UPDATED = '6 December 2026';

export default function PrivacyPage() {
    return (
        <main id="main-content" className={styles.main}>
            <Header />
            <section className={styles.hero} data-chapter="Privacy">
                <span className={styles.label}>Privacy</span>
                <h1 className={styles.title}>Your details, used for one thing.</h1>
                <p className={styles.lead}>
                    We only ask for what we need to reply to you about your project, and we don’t sell it or use it for anything else.
                </p>
                <p className={styles.updated}>Last updated {UPDATED}</p>
            </section>

            <article className={styles.body}>
                <h2>Who we are</h2>
                <p>
                    This website is run by {CONTACT.company} (“Brandtom &amp; Brandter”, “we”), {OFFICES[0].address}.
                    You can reach us about anything in this notice at <a href={`mailto:${CONTACT.email}`}>{CONTACT.email}</a> or {CONTACT.phone}.
                </p>

                <h2>What we collect</h2>
                <ul>
                    <li>
                        <strong>When you send a project brief</strong> (<Link href="/contact-us#brief">Contact Us</Link>): your name, brand,
                        the services you’re interested in, your project description, budget range, timeline, email, phone number (if you
                        give one), how you’d like us to reply, how you heard about us, and any files you attach.
                    </li>
                    <li>
                        <strong>When you email, call or WhatsApp us</strong>: whatever you choose to share in that conversation.
                    </li>
                    <li>
                        <strong>Basic technical information</strong> our web host records for every website visit, such as your IP address
                        and browser type, used to keep the site running and secure (for example, to stop spam on the brief form).
                    </li>
                    <li>
                        <strong>If we wrote to your company with a page of ideas made for it</strong> (an address starting with /for/):
                        we count how often that page is opened, so the person who wrote to you knows it was read. We don’t record who opened it.
                    </li>
                </ul>
                <p>We don’t use advertising trackers or analytics cookies on this website.</p>

                <h2>Why we use it</h2>
                <p>
                    To read your brief, reply to you the way you asked, prepare a proposal, and keep a record of our conversation.
                    We send you a copy of your brief by email so you have it too. We won’t add you to a mailing list or share your
                    details with anyone for their own marketing.
                </p>

                <h2>Who sees it</h2>
                <p>
                    Briefs are sent by email to our team and handled only by the people working on your enquiry. Our email and web
                    hosting providers process the data on our behalf so that this can happen. We only disclose it to anyone else if the
                    law requires us to.
                </p>

                <h2>Things stored in your browser</h2>
                <p>
                    While you fill in the brief, your answers are saved in your own browser (local storage) so they aren’t lost if you
                    leave the page. They’re cleared when you send the brief or start over, and never leave your device until you press
                    Send.
                </p>

                <h2>Other services on our pages</h2>
                <p>
                    The map on Contact Us is provided by Google Maps, and the WhatsApp button opens WhatsApp. News headlines link to the
                    publishers’ own websites. These services have their own privacy policies and may set their own cookies when you use them.
                </p>

                <h2>How long we keep it</h2>
                <p>
                    We keep briefs and related emails for as long as we need them to respond to you and, if we work together, for the
                    length of the project and any period the law requires afterwards. You can ask us to delete them earlier.
                </p>

                <h2>Your choices</h2>
                <p>
                    You can ask us to see, correct or delete the details you’ve shared, or withdraw your consent to us using them, at any
                    time. Email <a href={`mailto:${CONTACT.email}`}>{CONTACT.email}</a> and we’ll reply within a reasonable time. If you’re
                    not happy with our answer, you can complain to the Data Protection Board of India.
                </p>

                <h2>Changes</h2>
                <p>If we change how we use your details, we’ll update this page and the date at the top.</p>
            </article>

            <Footer />
        </main>
    );
}
