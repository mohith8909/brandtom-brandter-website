'use client';
import { useState } from 'react';
import styles from './ContactMap.module.css';
import { OFFICES } from '../site';

export default function ContactMap() {
    const [city, setCity] = useState(OFFICES[0].city);
    const office = OFFICES.find((o) => o.city === city) || OFFICES[0];

    return (
        <section id="find-us" className={styles.mapSection} data-chapter="Find us">
            <div className={styles.tabs} role="group" aria-label="Show office on the map">
                {OFFICES.map((o) => (
                    <button key={o.city} type="button" aria-pressed={o.city === city}
                        className={`${styles.tab} ${o.city === city ? styles.tabOn : ''}`} onClick={() => setCity(o.city)}>
                        {o.city}
                    </button>
                ))}
            </div>
            <iframe
                key={office.city}
                title={`Map: Brandtom & Brandter, ${office.label}`}
                src={office.embed}
                width="100%"
                height="600"
                style={{ border: 0 }}
                allowFullScreen=""
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
            ></iframe>
        </section>
    );
}
