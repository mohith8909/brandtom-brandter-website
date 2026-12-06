import localFont from "next/font/local";
import "./globals.css";
import SmoothScroll from "@/components/Motion/SmoothScroll";
import Cursor from "@/components/Motion/Cursor";
import Preloader from "@/components/Motion/Preloader";
import PageTransition from "@/components/Motion/PageTransition";
import WhatsAppButton from "@/components/UI/WhatsAppButton";
import ScrollProgress from "@/components/Motion/ScrollProgress";
import Velocity from "@/components/Motion/Velocity";
import { SITE_URL, CONTACT, OFFICES, SOCIALS } from "@/components/site";

// DM Sans is bundled with the site (SIL Open Font License, see app/fonts) rather than
// fetched from Google at build time, so builds are identical locally and on Vercel.
const dmSans = localFont({
  src: "./fonts/DMSans-latin-variable.woff2",
  weight: "100 1000",
  style: "normal",
  display: "swap",
  variable: "--font-dm-sans",
  fallback: ["system-ui", "Segoe UI", "Helvetica", "Arial", "sans-serif"],
});


const TITLE = "Brandtom & Brandter | Marketing Solutions Agency";
const DESCRIPTION = "Brandtom & Brandter specialises in full-spectrum marketing solutions, turning ideas into impact from concept to execution. We blend strategy, creativity, and psychology to build brands that connect, convert, and endure.";

export const metadata = {
  metadataBase: new URL(SITE_URL),
  title: TITLE,
  description: DESCRIPTION,
  applicationName: "Brandtom & Brandter",
  openGraph: { type: "website", siteName: "Brandtom & Brandter", locale: "en_IN", title: TITLE, description: DESCRIPTION },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
  formatDetection: { telephone: false },
};

export const viewport = {
  themeColor: "#0A0A0F",
};

// Who we are, for search engines (the knowledge panel, Maps and rich results)
const ORG_LD = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": `${SITE_URL}/#organization`,
      name: "Brandtom & Brandter",
      legalName: CONTACT.company,
      url: SITE_URL,
      logo: `${SITE_URL}/assets/opt/brandtom-logo.webp`,
      slogan: "From Thoughts to Impact.",
      email: CONTACT.email,
      telephone: CONTACT.phone.replace(/\s/g, ""),
      sameAs: SOCIALS.map((s) => s.href),
    },
    ...OFFICES.map((o) => ({
      "@type": "ProfessionalService",
      "@id": `${SITE_URL}/#office-${o.city.toLowerCase()}`,
      name: `Brandtom & Brandter, ${o.city}`,
      parentOrganization: { "@id": `${SITE_URL}/#organization` },
      url: `${SITE_URL}/contact-us`,
      image: `${SITE_URL}/opengraph-image`,
      telephone: o.phone.replace(/\s/g, ""),
      email: o.email,
      address: { "@type": "PostalAddress", streetAddress: o.address, addressLocality: o.city, addressCountry: "IN" },
      hasMap: o.maps,
    })),
  ],
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={dmSans.variable} suppressHydrationWarning>
      <head>
        {/* Before first paint: mark that scripts run (fade-ins may start hidden), and hide the
            intro overlay for visitors with reduced motion switched on, and for anyone who has
            seen it in the last 14 days */}
        <script
          dangerouslySetInnerHTML={{
            __html: `document.documentElement.classList.add('js');try{if(matchMedia('(prefers-reduced-motion: reduce)').matches||location.pathname.indexOf('/staff')===0||Date.now()-(+localStorage.getItem('bb:intro-seen')||0)<12096e5)document.documentElement.classList.add('intro-skip')}catch(e){}`,
          }}
        />
      </head>
      <body suppressHydrationWarning={true}>
        <noscript>
          <style>{`.sr-word{transform:none!important;opacity:1!important}[data-body]{visibility:visible!important}[data-preloader]{display:none!important}`}</style>
        </noscript>
        <a href="#main-content" className="skip-link">Skip to content</a>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ORG_LD) }} />
        <Preloader />
        <SmoothScroll />
        <Cursor />
        {children}
        <WhatsAppButton />
        <ScrollProgress />
        <Velocity />
        <PageTransition />
      </body>
    </html>
  );
}
