'use client';
import { useEffect } from 'react';
import Link from 'next/link';
import Header from '@/components/Header/Header';
import Footer from '@/components/Footer/Footer';
import { CONTACT } from '@/components/site';
import styles from './not-found.module.css';

/*
 * Shown if a page fails while loading or running (the 404 page's look, with a way to try
 * again). The header and footer still work, so visitors are never stranded.
 */
export default function Error({ error, reset }) {
    useEffect(() => {
        console.error(error);
        // the page may have failed mid-intro or with the scroll paused
        window.__lenis?.start();
        document.documentElement.style.overflow = '';
    }, [error]);

    return (
        <main id="main-content" className={styles.main}>
            <Header />
            <section className={styles.hero}>
                <div className={styles.hexes} aria-hidden="true">
                    <span /><span /><span /><span /><span />
                </div>
                <p className={styles.code}>Oops</p>
                <h1 className={styles.title}>Something didn’t spark.</h1>
                <p className={styles.text}>
                    This page hit a problem on our side. Try again, or reach us directly on {CONTACT.phone}.
                </p>
                <div className={styles.links}>
                    <button type="button" className={styles.primary} onClick={() => reset()}>Try again</button>
                    <Link href="/" className={styles.ghost}>Back to home</Link>
                    <Link href="/contact-us" className={styles.ghost}>Contact us</Link>
                </div>
            </section>
            <Footer hideCta />
        </main>
    );
}
