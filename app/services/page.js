import Header from '@/components/Header/Header';
import Footer from '@/components/Footer/Footer';
import styles from './page.module.css';
import FadeIn from '@/components/UI/FadeIn';

import SplitReveal from '@/components/Motion/SplitReveal';
import ServicesGallery from '@/components/ServicesGallery/ServicesGallery';

const TITLE = "Marketing & Branding Services | Brandtom & Brandter";
const DESCRIPTION = "Brand strategy, creative campaigns, content, digital marketing, design, ad films and influencer marketing, from one team in Chennai and Kochi.";

export const metadata = {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: '/services' },
    openGraph: { type: 'website', url: '/services', siteName: 'Brandtom & Brandter', locale: 'en_IN', title: TITLE, description: DESCRIPTION },
    twitter: { card: 'summary_large_image', title: TITLE, description: DESCRIPTION },
};

export default function ServicesPage() {
    const services = [
        {
            id: "01.",
            slug: "creative-campaigns",
            title: "Creative Campaigns",
            desc: "Designing and executing full-scale marketing campaigns that capture attention and drive engagement.",
            image: "https://images.unsplash.com/photo-1542744173-8e7e53415bb0?q=80&w=800&auto=format&fit=crop"
        },
        {
            id: "02.",
            slug: "brand-strategy",
            title: "Brand Strategy & Ideation",
            desc: "Crafting the core strategy, positioning, and innovative ideas that define your brand’s purpose.",
            image: "https://images.unsplash.com/photo-1552664730-d307ca884978?q=80&w=800&auto=format&fit=crop"
        },
        {
            id: "03.",
            slug: "content-copywriting",
            title: "Content & Communication",
            desc: "Developing your brand’s voice through compelling copywriting, messaging, and brand communication.",
            image: "https://images.unsplash.com/photo-1542435503-956c469947f6?q=80&w=800&auto=format&fit=crop"
        },
        {
            id: "04.",
            slug: "digital-marketing",
            title: "Digital Marketing",
            desc: "Helping brands reach the right audience online through targeted ads, social media, SEO, and tools to boost visibility, drive engagement, and deliver measurable business growth.",
            image: "https://images.unsplash.com/photo-1432888498266-38ffec3eaf0a?q=80&w=800&auto=format&fit=crop"
        },
        {
            id: "05.",
            slug: "graphic-design",
            title: "Graphic Designing",
            desc: "Creating visual content that communicates ideas clearly and attractively, ensuring visual impact and effective communication.",
            image: "https://images.unsplash.com/photo-1558591710-4b4a1ae0f04d?q=80&w=800&auto=format&fit=crop"
        },
        {
            id: "06.",
            slug: "content-production",
            title: "Content Production",
            desc: "Creating engaging ad films, videos, product shots, and social media content that tell your brand’s story and drive audience engagement across platforms.",
            image: "https://images.unsplash.com/photo-1639426131676-ff5f24493f2c?fm=jpg&q=60&w=1200&auto=format&fit=crop"
        },
        {
            id: "07.",
            slug: "brand-communication",
            title: "Brand Communication",
            desc: "Our brand communication service refines your brand’s voice, narration, and visual language to create meaningful connections with your target audience. We translate your values into simple stories that inspire trust and long-term loyalty.",
            image: "https://images.unsplash.com/photo-1556761175-5973dc0f32e7?q=80&w=800&auto=format&fit=crop"
        },
        {
            id: "08.",
            slug: "influencer-marketing",
            title: "Influencer Marketing",
            desc: "Influencer marketing leverages trusted creators to authentically promote brands, boosting reach, credibility, and consumer engagement.",
            image: "https://images.unsplash.com/photo-1520333789090-1afc82db536a?fm=jpg&q=60&w=800&auto=format&fit=crop"
        }
    ];

    return (
        <main id="main-content" className={styles.main}>
            <Header />

            <section className={styles.titleSection} data-chapter="Our services">
                <div className="container">
                    <FadeIn tag="span" className={styles.eyebrow}>Brandtom &amp; Brandter</FadeIn>
                    <SplitReveal tag="h1" className={styles.heading} onLoad>Our Services</SplitReveal>
                    <FadeIn tag="p" className={styles.subHeading} delay={0.2}>
                        End-to-end marketing solutions tailored to transform your vision into impact.
                    </FadeIn>
                </div>
            </section>

            <ServicesGallery services={services} />

            <section id="partnership" className={styles.partnershipSection} data-chapter="Partnership">
                <div className="container">
                    <span className={styles.label}>OUR PARTNERSHIP</span>
                    <SplitReveal tag="h2" mode="fill" className={styles.partnershipHeading}>The collective driving your growth</SplitReveal>
                </div>
            </section>

            <section id="how-we-help" className={styles.howWeHelpSection} data-chapter="How we help">
                <div className="container">
                    <FadeIn delay={0.2}>
                        <span className={styles.label}>how we help</span>
                    </FadeIn>
                    <SplitReveal tag="h2" className={styles.sectionHeading}>Empowering Brands Through Strategic Evolution</SplitReveal>
                    <FadeIn>
                        <div className={styles.descriptionBlock}>
                            <p>We are a full-spectrum marketing collective that operates at the intersection of psychology and precision. Our mission is to move your most ambitious ideas from a microscopic spark into a substantial market reality.</p>
                            <p>We don’t just deliver services; we build enduring connections that leave a lasting mark on culture. By blending creative intuition with scientific clarity, we ensure every message is built to resonate deeply and perform powerfully.</p>
                        </div>
                    </FadeIn>

                    <div className={styles.featuresGrid}>
                        <FadeIn className={styles.featureCard} delay={0.3}>
                            <h3>Creative Ideation & Strategy</h3>
                            <p>We start with the "Spark"—decoding audience behavior to build a logical framework wrapped in a narrative that makes your brand’s purpose undeniable.</p>
                        </FadeIn>
                        <FadeIn className={styles.featureCard} delay={0.4}>
                            <h3>Digital Architecture & Design</h3>
                            <p>We build the final "Expression," creating visual content and digital environments that communicate ideas clearly, ensuring maximum visual impact and seamless communication.</p>
                        </FadeIn>
                        <FadeIn className={styles.featureCard} delay={0.5}>
                            <h3>Complete Brand Execution</h3>
                            <p>We bring the idea to its fullest potential—the "Matter"—through high-end content production, ad films, and targeted digital marketing that delivers measurable growth.</p>
                        </FadeIn>
                    </div>
                </div>
            </section>

            <Footer />
        </main>
    );
}
