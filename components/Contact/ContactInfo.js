import styles from './ContactInfo.module.css';
import FadeIn from '../UI/FadeIn';
import { MessageCircle } from 'lucide-react';
import { OFFICES } from '../site';

export default function ContactInfo() {
    return (
        <section id="get-in-touch" className={styles.infoSection} data-chapter="Get in touch">
            <div className="container">
                <div className={styles.grid}>
                    <div className={styles.leftCol}>
                        <FadeIn tag="span" className={styles.subHeading} delay={0.2}>Get in touch</FadeIn>
                        <FadeIn tag="h2" className={styles.tagline} delay={0.3}>
                            Let’s transform your thoughts into impact.
                        </FadeIn>
                        <FadeIn tag="p" className={styles.description} delay={0.4}>
                            Every great movement begins with a single spark. Whether you are looking for a core strategy, digital architecture, or a full-scale creative campaign, our team is ready to guide your brand's evolution from ideation to impact.
                        </FadeIn>
                    </div>

                    <div className={styles.rightCol}>
                        <FadeIn className={styles.infoBlock} delay={0.5}>
                            <h4 className={styles.infoTitle}>Our offices</h4>
                            {OFFICES.map((o) => (
                                <div key={o.city} className={styles.office}>
                                    <p className={styles.officeLabel}>{o.label}</p>
                                    <address className={styles.infoText}>{o.address}</address>
                                    <p className={styles.officeWays}>
                                        <a href={`mailto:${o.email}`}>{o.email}</a>
                                        <a href={o.tel}>{o.phone}</a>
                                    </p>
                                    <a href={o.maps} target="_blank" rel="noopener noreferrer" className={styles.mapLink}>
                                        Get directions <span aria-hidden="true">↗</span>
                                    </a>
                                </div>
                            ))}
                        </FadeIn>

                        <FadeIn className={styles.infoBlock} delay={0.6}>
                            <h4 className={styles.infoTitle}>Contact Details</h4>
                            <a href="mailto:contactus@brandtomandbrandter.com" className={styles.link}>
                                contactus@brandtomandbrandter.com
                            </a>
                            <a href="tel:+919585050047" className={styles.link}>
                                +91 95850 50047
                            </a>
                            <a
                                href="https://wa.me/919585050047?text=Hi%20Brandtom%20%26%20Brandter%2C%20I%20would%20like%20to%20discuss%20a%20project."
                                target="_blank"
                                rel="noopener noreferrer"
                                className={`${styles.link} ${styles.whatsappLink}`}
                                style={{ marginTop: '15px', display: 'inline-flex', alignItems: 'center', gap: '8px', color: '#25D366' }}
                            >
                                <MessageCircle size={20} /> Chat on WhatsApp
                            </a>
                        </FadeIn>
                    </div>
                </div>
            </div>
        </section>
    );
}
