'use client';
import { useRef } from 'react';
import Link from 'next/link';
import styles from './Process.module.css';
import { BRIEF_HREF, CONTACT } from '../site';
import SplitReveal from '../Motion/SplitReveal';
import { gsap, ScrollTrigger, useGSAP, prefersReducedMotion } from '../Motion/gsap';

/*
 * How a project runs: Discover -> Plan -> Create -> Grow, what happens at each step and what
 * it includes, then the way to start one. (The story above already tells the spark-to-impact
 * arc, so this section speaks in plain project steps.)
 * Desktop: a line in the logo spectrum draws across the four steps as the section scrolls
 * through (no pin), each step lighting up in its own colour as the line reaches it while the
 * giant background word changes. Mobile: the same steps stacked, with the line drawing downward.
 *
 * "Includes" lists only what the services and the story already say we do.
 */
const STEPS = [
    {
        n: '01', title: 'Discover', stage: 'Discovery', color: 'var(--c-coral)',
        text: 'We dig into your brand, your audience and your market until we find the one insight worth building on.',
        includes: ['Brand, audience and market research', 'Workshops with your team', 'The insight to build on'],
    },
    {
        n: '02', title: 'Plan', stage: 'Positioning & plan', color: 'var(--c-blue)',
        text: 'That insight becomes positioning, a clear message and a plan, with the right channels for your budget.',
        includes: ['Core brand strategy and positioning', 'The big idea and key message', 'A channel plan for your budget'],
    },
    {
        n: '03', title: 'Create', stage: 'Creative & production', color: 'var(--c-magenta)',
        text: 'Ideas take form as campaigns, content, films and design, crafted to stop the scroll and stay remembered.',
        includes: ['Campaign concepts', 'Copy, design and brand voice', 'Ad films, shoots and social content'],
    },
    {
        n: '04', title: 'Grow', stage: 'Launch & growth', color: 'var(--c-lime)',
        text: 'We launch, measure and refine, so the work keeps performing and the brand keeps growing.',
        includes: ['Targeted ads, social media and SEO', 'Influencer partnerships', 'Measuring and refining what runs'],
    },
];

export default function Process() {
    const root = useRef(null);

    useGSAP(() => {
        const q = gsap.utils.selector(root);
        const steps = q(`.${styles.step}`);
        const words = q(`.${styles.bgWord}`);
        if (prefersReducedMotion()) {
            gsap.set(q(`.${styles.lineFill}`), { scaleX: 1, scaleY: 1 });
            steps.forEach((s) => s.classList.add(styles.active));
            return;
        }

        // Light steps up to `idx`; the step at `idx` is the current one
        let shown = -1;
        const setActive = (idx) => {
            if (idx === shown) return;
            shown = idx;
            steps.forEach((o, j) => {
                o.classList.toggle(styles.active, j <= idx);
                o.classList.toggle(styles.current, j === idx);
            });
        };

        const mm = gsap.matchMedia();
        mm.add('(min-width: 901px)', () => {
            setActive(0);
            gsap.set(words, { autoAlpha: 0, yPercent: 12 });
            gsap.set(words[0], { autoAlpha: 1, yPercent: 0 });
            const tl = gsap.timeline({
                scrollTrigger: {
                    trigger: root.current, start: 'top 55%', end: 'bottom 85%', scrub: 0.8,
                    // derived from scroll position, so it is right in both directions
                    onUpdate: (self) => setActive(Math.min(STEPS.length - 1, Math.floor(self.progress * STEPS.length))),
                },
            });
            tl.fromTo(q(`.${styles.lineFill}`), { scaleX: 0 }, { scaleX: 1, duration: STEPS.length, ease: 'none' }, 0);
            for (let i = 1; i < STEPS.length; i++) {
                // the old word is gone before the new one arrives: never two at once
                tl.to(words[i - 1], { autoAlpha: 0, yPercent: -12, duration: 0.25 }, i - 0.25)
                    .to(words[i], { autoAlpha: 1, yPercent: 0, duration: 0.3 }, i + 0.02);
            }
        });
        mm.add('(max-width: 900px)', () => {
            gsap.fromTo(q(`.${styles.lineFill}`), { scaleY: 0 }, {
                scaleY: 1, ease: 'none',
                scrollTrigger: { trigger: q(`.${styles.track}`)[0], start: 'top 70%', end: 'bottom 60%', scrub: true },
            });
            steps.forEach((s, i) => {
                ScrollTrigger.create({
                    trigger: s, start: 'top 70%',
                    onEnter: () => setActive(i),
                    onLeaveBack: () => setActive(i - 1),
                });
            });
        });
        return () => mm.revert();
    }, { scope: root });

    return (
        <div className={styles.pinWrap}>
            <section ref={root} id="process" className={styles.process} data-chapter="Process">
            <div className={styles.bgWords} aria-hidden="true" data-velocity="stretch">
                {STEPS.map((s) => <span key={s.n} className={styles.bgWord} style={{ '--c': s.color }}>{s.title}</span>)}
            </div>

            <div className={styles.head}>
                <span className={styles.label}>How we work</span>
                <SplitReveal tag="h2" className={styles.heading}>How a project runs</SplitReveal>
            </div>

            <div className={styles.track}>
                <div className={styles.line}><div className={styles.lineFill} /></div>
                {STEPS.map((s) => (
                    <div key={s.n} className={styles.step} style={{ '--c': s.color }}>
                        <span className={styles.node} aria-hidden="true" />
                        <span className={styles.num}>{s.n} <span className={styles.stage}>{s.stage}</span></span>
                        <h3 className={styles.title}>{s.title}</h3>
                        <p className={styles.text}>{s.text}</p>
                        <p className={styles.includesLabel} id={`process-${s.n}-includes`}>Includes</p>
                        <ul className={styles.includes} aria-labelledby={`process-${s.n}-includes`}>
                            {s.includes.map((x) => <li key={x}>{x}</li>)}
                        </ul>
                    </div>
                ))}
            </div>

            <div className={styles.cta}>
                <p className={styles.ctaText}>
                    <strong>Every project starts with a conversation.</strong>{' '}
                    Tell us where you are, and we’ll reply within a working day.
                </p>
                <div className={styles.ctaButtons}>
                    <Link href={BRIEF_HREF} className={styles.ctaPrimary}>
                        <span className="roll"><span>Start a project</span><span aria-hidden="true">Start a project</span></span>
                        <span aria-hidden="true">→</span>
                    </Link>
                    <a href={CONTACT.whatsapp} target="_blank" rel="noopener noreferrer" className={styles.ctaSecondary}>
                        <span className="roll"><span>WhatsApp us</span><span aria-hidden="true">WhatsApp us</span></span>
                    </a>
                </div>
            </div>
        </section>
        </div>
    );
}
