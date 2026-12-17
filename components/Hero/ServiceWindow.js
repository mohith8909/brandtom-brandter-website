'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import styles from './ServiceWindow.module.css';
import { gsap, prefersReducedMotion } from '../Motion/gsap';
import { serviceHref } from '../site';

/*
 * The hero's right half: a small app window, in the manner of a software product demo, that
 * shows the open service at work. HexWords sends bb:service as each hexagon in the row opens;
 * the window takes that service's name and colour and plays its scene (a few seconds, with a
 * cursor). Clicking the window opens the service. Everything in the scenes is illustrative:
 * no client names, no result numbers.
 *
 * One scene per service, in the row's order.
 * Wide screens only; reduced motion: each scene shows its finished frame.
 */

// the scene for each service, in the row's order (ATL / BTL shares a page with Campaigns, so
// scenes go by position in the row, not by page)
const SCENES = ['campaigns', 'strategy', 'copy', 'comms', 'digital', 'design', 'production', 'promos'];

/* each scene's timeline, built on its own elements (q finds them inside the scene) */
const PLAY = {
    // a campaign board: three concepts fan out, the cursor picks one
    campaigns: (q) => gsap.timeline()
        .fromTo(q('[data-card]'), { y: 30, x: (i) => (1 - i) * 60, rotation: (i) => (i - 1) * -10, opacity: 0 }, { y: 0, x: 0, rotation: (i) => (i - 1) * 4, opacity: 1, duration: 0.7, ease: 'power3.out', stagger: 0.1 })
        .fromTo(q('[data-cursor]'), { left: '86%', top: '94%', opacity: 0 }, { left: '52%', top: '52%', opacity: 1, duration: 0.7, ease: 'power2.inOut' }, 0.9)
        .to(q('[data-card]'), { opacity: (i) => (i === 1 ? 1 : 0.4), duration: 0.3 }, 1.7)
        .to(q('[data-card="1"]'), { y: -10, scale: 1.06, rotation: 0, duration: 0.45, ease: 'back.out(2.5)' }, 1.7)
        .fromTo(q('[data-pick]'), { scale: 0, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.35, ease: 'back.out(3)' }, 2)
        .to(q('[data-cursor]'), { opacity: 0, duration: 0.3 }, 2.6),

    // a positioning map: the brand's dot is dragged out of the crowd into an empty quadrant
    strategy: (q) => gsap.timeline()
        .fromTo(q('[data-axis]'), { scale: 0 }, { scale: 1, duration: 0.5, ease: 'power3.out', stagger: 0.08 })
        .fromTo(q('[data-rival]'), { scale: 0, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.35, ease: 'back.out(2.5)', stagger: 0.07 }, 0.2)
        .fromTo(q('[data-brand]'), { scale: 0, left: '38%', top: '58%' }, { scale: 1, duration: 0.4, ease: 'back.out(2.5)' }, 0.5)
        .fromTo(q('[data-cursor]'), { left: '78%', top: '92%', opacity: 0 }, { left: '39%', top: '60%', opacity: 1, duration: 0.7, ease: 'power2.inOut' }, 0.7)
        .to(q('[data-brand]'), { scale: 1.25, duration: 0.15 }, 1.4)
        .to(q('[data-brand], [data-cursor]'), { left: (i) => (i ? '73%' : '72%'), top: (i) => (i ? '27%' : '25%'), duration: 0.9, ease: 'power3.inOut' }, 1.55)
        .to(q('[data-brand]'), { scale: 1, duration: 0.3, ease: 'back.out(3)' }, 2.45)
        .fromTo(q('[data-ring]'), { scale: 0.3, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.5, ease: 'power2.out' }, 2.5)
        .fromTo(q('[data-tag]'), { y: 6, opacity: 0 }, { y: 0, opacity: 1, duration: 0.4 }, 2.65)
        .to(q('[data-cursor]'), { opacity: 0, duration: 0.3 }, 2.9),

    // an editor: a headline types itself, then a weak word is struck out and replaced
    copy: (q) => {
        const line = q('[data-line]')[0];
        const text = 'Taste that keeps Chennai up';
        const typed = { n: 0 };
        return gsap.timeline()
            .fromTo(q('[data-tool]'), { y: -6, opacity: 0 }, { y: 0, opacity: 1, duration: 0.3, stagger: 0.06 })
            .fromTo(typed, { n: 0 }, { n: text.length, duration: 1.1, ease: 'none', onUpdate: () => { line.textContent = text.slice(0, Math.round(typed.n)); } }, 0.2)
            .fromTo(q('[data-weak]'), { opacity: 0 }, { opacity: 1, duration: 0.15 }, 1.3)
            .fromTo(q('[data-cursor]'), { left: '85%', top: '90%', opacity: 0 }, { left: '70%', top: '46%', opacity: 1, duration: 0.6, ease: 'power2.inOut' }, 1.4)
            .fromTo(q('[data-strike]'), { scaleX: 0 }, { scaleX: 1, duration: 0.3, ease: 'power2.out' }, 2.05)
            .to(q('[data-weak]'), { opacity: 0.35, duration: 0.2 }, 2.3)
            .fromTo(q('[data-strong]'), { opacity: 0 }, { opacity: 1, duration: 0.35 }, 2.4)
            .to(q('[data-cursor]'), { opacity: 0, duration: 0.3 }, 2.7)
            .fromTo(q('[data-note]'), { y: 6, opacity: 0 }, { y: 0, opacity: 1, duration: 0.35 }, 2.8);
    },

    // one message goes out to every channel
    comms: (q) => {
        const links = q('[data-link]');
        return gsap.timeline()
            .fromTo(q('[data-msg]'), { scale: 0.6, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.5, ease: 'back.out(2.5)' })
            .fromTo(links, { strokeDasharray: 100, strokeDashoffset: 100 }, { strokeDashoffset: 0, duration: 0.7, ease: 'power2.inOut', stagger: 0.12, clearProps: 'strokeDasharray' }, 0.6)
            .fromTo(q('[data-chan]'), { y: 10, opacity: 0 }, { y: 0, opacity: 1, duration: 0.4, ease: 'back.out(2)', stagger: 0.12 }, 1.1)
            .fromTo(q('[data-tick]'), { scale: 0 }, { scale: 1, duration: 0.3, ease: 'back.out(3)', stagger: 0.12 }, 1.7)
            .fromTo(q('[data-pulse]'), { attr: { r: 0 }, opacity: 0.9 }, { attr: { r: 3 }, opacity: 0, duration: 0.8, stagger: 0.12, repeat: 1 }, 1.2);
    },

    // a design canvas: shapes snap into line on the grid, then take the brand colour
    design: (q) => gsap.timeline()
        .fromTo(q('[data-shape]'), { x: (i) => [-26, 14, -10][i], y: (i) => [22, -30, 16][i], rotation: (i) => [-14, 10, -8][i], opacity: 0 }, { x: (i) => [-26, 14, -10][i], y: (i) => [22, -30, 16][i], opacity: 1, duration: 0.3, stagger: 0.08 })
        .to(q('[data-shape]'), { x: 0, y: 0, rotation: 0, duration: 0.6, ease: 'back.out(1.8)', stagger: 0.1 }, 0.6)
        .fromTo(q('[data-guide]'), { opacity: 0 }, { keyframes: [{ opacity: 1, duration: 0.15 }, { opacity: 1, duration: 0.5 }, { opacity: 0, duration: 0.3 }] }, 0.9)
        .fromTo(q('[data-swatch]'), { y: 8, opacity: 0 }, { y: 0, opacity: 1, duration: 0.3, stagger: 0.06 }, 1.2)
        .fromTo(q('[data-cursor]'), { left: '88%', top: '40%', opacity: 0 }, { left: '19%', top: '88%', opacity: 1, duration: 0.7, ease: 'power2.inOut' }, 1.5)
        .call(() => q('[data-art]')[0]?.classList.add(styles.painted), null, 2.25)
        .to(q('[data-swatch="0"]'), { scale: 1.25, duration: 0.15, yoyo: true, repeat: 1 }, 2.2)
        .to(q('[data-cursor]'), { opacity: 0, duration: 0.3 }, 2.7),

    // a video editor: clips snap onto the timeline, the playhead runs, the cut plays
    production: (q) => gsap.timeline()
        .fromTo(q('[data-clip]'), { x: 40, opacity: 0 }, { x: 0, opacity: 1, duration: 0.45, ease: 'back.out(1.6)', stagger: 0.1 })
        .fromTo(q('[data-head]'), { left: '0%' }, { left: '100%', duration: 1.6, ease: 'none' }, 0.6)
        .fromTo(q('[data-frame]'), { opacity: 0 }, { opacity: 1, duration: 0.2, stagger: 0.4 }, 0.65)
        .fromTo(q('[data-play]'), { scale: 0, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.4, ease: 'back.out(3)' }, 2.3),

    // a city map: pins drop where the campaign shows up, and a billboard lights
    promos: (q) => gsap.timeline()
        .fromTo(q('[data-road]'), { strokeDasharray: 100, strokeDashoffset: 100 }, { strokeDashoffset: 0, duration: 0.8, ease: 'power2.out', stagger: 0.08, clearProps: 'strokeDasharray' })
        .fromTo(q('[data-pin]'), { y: -30, opacity: 0 }, { y: 0, opacity: 1, duration: 0.5, ease: 'bounce.out', stagger: 0.18 }, 0.5)
        .fromTo(q('[data-spot]'), { scale: 0, opacity: 0.8 }, { scale: 1, opacity: 0, duration: 0.7, stagger: 0.18 }, 0.9)
        .fromTo(q('[data-cursor]'), { left: '30%', top: '92%', opacity: 0 }, { left: '80%', top: '24%', opacity: 1, duration: 0.7, ease: 'power2.inOut' }, 1.5)
        .call(() => q('[data-board]')[0]?.classList.add(styles.lit), null, 2.25)
        .to(q('[data-cursor]'), { opacity: 0, duration: 0.3 }, 2.6),

    // an ads dashboard: tiles fill in, a trend line draws upwards, the campaign goes live
    digital: (q) => {
        const path = q('[data-trend]')[0];
        const live = q('[data-live]')[0];
        const len = path.getTotalLength();
        live.classList.remove(styles.on);
        return gsap.timeline()
            .fromTo(q('[data-chip]'), { y: 6, opacity: 0 }, { y: 0, opacity: 1, duration: 0.3, stagger: 0.07 })
            .fromTo(q('[data-bar]'), { scaleY: 0 }, { scaleY: 1, duration: 0.5, ease: 'power3.out', stagger: 0.05, transformOrigin: '50% 100%' }, 0.25)
            .fromTo(path, { strokeDasharray: len, strokeDashoffset: len }, { strokeDashoffset: 0, duration: 1.4, ease: 'power2.inOut' }, 0.6)
            .fromTo(q('[data-area]'), { opacity: 0 }, { opacity: 1, duration: 0.6 }, 1.5)
            .fromTo(q('[data-cursor]'), { left: '20%', top: '95%', opacity: 0 }, { left: '84%', top: '13%', opacity: 1, duration: 0.8, ease: 'power2.inOut' }, 1.6)
            .to(q('[data-live]'), { scale: 0.9, duration: 0.1 }, 2.45)
            .call(() => live.classList.add(styles.on), null, 2.55)
            .to(q('[data-live]'), { scale: 1, duration: 0.4, ease: 'back.out(3)' }, 2.55)
            .to(q('[data-cursor]'), { opacity: 0, duration: 0.3 }, 2.9);
    },
};

const Cursor = () => (
    <svg data-cursor="" className={styles.cursor} viewBox="0 0 16 16" aria-hidden="true">
        <path d="M2 1 L2 13 L5.5 9.8 L8 15 L10 14 L7.6 8.9 L12.5 8.6 Z" />
    </svg>
);

export default function ServiceWindow({ className = '' }) {
    const root = useRef(null);
    const [svc, setSvc] = useState(null);

    // which service is open (from the row)
    useEffect(() => {
        const on = (e) => setSvc(e.detail);
        window.addEventListener('bb:service', on);
        return () => window.removeEventListener('bb:service', on);
    }, []);

    // play its scene once it's on screen
    const scene = svc && SCENES[svc.index];
    useEffect(() => {
        const box = root.current;
        if (!box || !scene || !box.offsetWidth) return undefined;
        const el = box.querySelector(`[data-scene="${scene}"]`);
        const q = gsap.utils.selector(el);
        q(`.${styles.painted}, .${styles.lit}`).forEach((n) => n.classList.remove(styles.painted, styles.lit));
        const tl = PLAY[scene](q);
        if (prefersReducedMotion()) tl.progress(1);
        return () => { tl.progress(1).kill(); }; // a cut-short scene ends tidy, not half-drawn
    }, [scene, svc]);

    return (
        <Link
            ref={root}
            href={svc ? serviceHref(svc.slug) : '/services'}
            className={`${styles.window} ${className}`}
            style={{ '--accent': svc?.color || 'var(--c-coral)' }}
            aria-label={svc ? `${svc.label}: see the service` : 'Our services'}
        >
            <div className={styles.bar} aria-hidden="true">
                <span className={styles.dots}><i /><i /><i /></span>
                <span key={svc?.label} className={styles.title}><b className={styles.dot} />{svc?.label || 'Our services'}</span>
            </div>

            <div className={styles.body} aria-hidden="true">
                {/* Creative Campaigns: a concept board */}
                <div data-scene="campaigns" className={`${styles.scene} ${scene === 'campaigns' ? styles.active : ''}`}>
                    <div className={styles.board}>
                        {['Night owls', 'Open late', 'After hours'].map((t, i) => (
                            <div key={t} data-card={i} className={styles.card}>
                                <span className={styles.thumb} style={{ '--t': ['var(--c-coral)', 'var(--c-magenta)', 'var(--c-blue)'][i] }} />
                                <b>Concept {'ABC'[i]}</b>
                                <span>{t}</span>
                                {i === 1 && <span data-pick="" className={styles.pick}>Selected ✓</span>}
                            </div>
                        ))}
                    </div>
                    <Cursor />
                </div>

                {/* Brand Strategy: a positioning map */}
                <div data-scene="strategy" className={`${styles.scene} ${scene === 'strategy' ? styles.active : ''}`}>
                    <div className={styles.map}>
                        <span data-axis="" className={styles.axisX} />
                        <span data-axis="" className={styles.axisY} />
                        <span className={`${styles.axisLabel} ${styles.top}`}>Premium</span>
                        <span className={`${styles.axisLabel} ${styles.bottom}`}>Everyday</span>
                        <span className={`${styles.axisLabel} ${styles.left}`}>Classic</span>
                        <span className={`${styles.axisLabel} ${styles.right}`}>Bold</span>
                        {[[22, 30], [30, 70], [40, 62], [58, 66], [28, 44], [64, 78]].map(([l, t], i) => (
                            <span key={i} data-rival="" className={styles.rival} style={{ left: `${l}%`, top: `${t}%` }} />
                        ))}
                        <span data-ring="" className={styles.ring} />
                        <span data-brand="" className={styles.brand} />
                        <span data-tag="" className={styles.tag}>Your space</span>
                    </div>
                    <Cursor />
                </div>

                {/* Content & Copywriting: an editor */}
                <div data-scene="copy" className={`${styles.scene} ${scene === 'copy' ? styles.active : ''}`}>
                    <div className={styles.tools}>
                        <span data-tool="">H1</span><span data-tool=""><b>B</b></span><span data-tool=""><em>I</em></span><span data-tool="">Tone</span>
                    </div>
                    <p className={styles.headline}>
                        <span data-line="" />
                        {' '}
                        <span className={styles.swap}>
                            <span data-weak="" className={styles.weak}>late<span data-strike="" className={styles.strike} /></span>
                            {' '}
                            <span data-strong="" className={styles.strong}>awake.</span>
                        </span>
                    </p>
                    <span className={styles.lines}><i /><i /><i /></span>
                    <span data-note="" className={styles.note}>Tone: warm, playful ✓</span>
                    <Cursor />
                </div>

                {/* Brand Communication: one message, every channel */}
                <div data-scene="comms" className={`${styles.scene} ${scene === 'comms' ? styles.active : ''}`}>
                    <svg className={styles.links} viewBox="0 0 100 100" preserveAspectRatio="none">
                        {[17, 50, 83].map((x) => (
                            <path key={x} data-link="" pathLength="100" d={`M50 24 C50 52, ${x} 50, ${x} 82`} />
                        ))}
                        {[17, 50, 83].map((x) => <circle key={x} data-pulse="" cx={x} cy="82" r="0" />)}
                    </svg>
                    <div data-msg="" className={styles.msg}>One clear message</div>
                    <div className={styles.chans}>
                        {['Social', 'Email', 'Press'].map((c) => (
                            <div key={c} data-chan="" className={styles.chan}>
                                <span>{c}</span>
                                <i /><i />
                                <b data-tick="" className={styles.tick}>✓</b>
                            </div>
                        ))}
                    </div>
                </div>

                {/* Digital Marketing: an ads dashboard */}
                <div data-scene="digital" className={`${styles.scene} ${scene === 'digital' ? styles.active : ''}`}>
                    <div className={styles.chips}>
                        <span data-chip="">Search</span><span data-chip="">Social</span><span data-chip="">Video</span>
                        <span data-live="" className={styles.live}>Live</span>
                    </div>
                    <div className={styles.tiles}>
                        {['Reach', 'Clicks', 'Leads'].map((t, k) => (
                            <div key={t} className={styles.tile}>
                                <span>{t}</span>
                                <span className={styles.bars}>
                                    {[0.35, 0.5, 0.45, 0.7, 0.9].map((h, j) => <i key={j} data-bar="" style={{ height: `${(h + k * 0.03) * 100}%` }} />)}
                                </span>
                            </div>
                        ))}
                    </div>
                    <svg className={styles.chart} viewBox="0 0 300 100" preserveAspectRatio="none">
                        <path data-area="" className={styles.area} d="M0,88 C40,84 60,78 90,70 C120,62 140,66 170,50 C200,36 230,34 260,20 L300,10 L300,100 L0,100 Z" />
                        <path data-trend="" className={styles.trend} d="M0,88 C40,84 60,78 90,70 C120,62 140,66 170,50 C200,36 230,34 260,20 L300,10" />
                    </svg>
                    <Cursor />
                </div>

                {/* Graphic Designing: a design canvas */}
                <div data-scene="design" className={`${styles.scene} ${scene === 'design' ? styles.active : ''}`}>
                    <div data-art="" className={styles.canvas}>
                        <span data-guide="" className={styles.guideH} />
                        <span data-guide="" className={styles.guideV} />
                        <span data-shape="" className={`${styles.shape} ${styles.sq}`} />
                        <span data-shape="" className={`${styles.shape} ${styles.ci}`} />
                        <span data-shape="" className={`${styles.shape} ${styles.hx}`} />
                    </div>
                    <div className={styles.swatches}>
                        {['var(--accent)', 'var(--c-coral)', 'var(--c-blue)', 'var(--c-lime)'].map((c, i) => (
                            <span key={i} data-swatch={i} style={{ background: c }} />
                        ))}
                    </div>
                    <Cursor />
                </div>

                {/* Content Production: a video editor */}
                <div data-scene="production" className={`${styles.scene} ${scene === 'production' ? styles.active : ''}`}>
                    <div className={styles.preview}>
                        {['var(--c-coral)', 'var(--c-plum)', 'var(--c-blue)', 'var(--c-lime)'].map((c, i) => (
                            <span key={i} data-frame="" className={styles.frame} style={{ background: c }} />
                        ))}
                        <span data-play="" className={styles.play}>▶</span>
                    </div>
                    <div className={styles.timeline}>
                        <div className={styles.track}><i data-clip="" style={{ width: '34%' }} /><i data-clip="" style={{ width: '40%' }} /></div>
                        <div className={styles.track}><i data-clip="" style={{ width: '22%', marginLeft: '18%' }} /><i data-clip="" style={{ width: '30%' }} /></div>
                        <div className={styles.track}><i data-clip="" className={styles.audio} style={{ width: '86%' }} /></div>
                        <span data-head="" className={styles.head} />
                    </div>
                </div>

                {/* ATL / BTL Promotions: a city map and a billboard */}
                <div data-scene="promos" className={`${styles.scene} ${scene === 'promos' ? styles.active : ''}`}>
                    <svg className={styles.roads} viewBox="0 0 100 75" preserveAspectRatio="none">
                        <path data-road="" pathLength="100" d="M0 52 C25 48, 45 58, 100 40" />
                        <path data-road="" pathLength="100" d="M18 0 C24 25, 30 45, 40 75" />
                        <path data-road="" pathLength="100" d="M62 0 C58 30, 66 50, 74 75" />
                        <path data-road="" pathLength="100" d="M0 20 C30 24, 60 14, 100 18" />
                    </svg>
                    <span className={styles.city}>Chennai</span>
                    {[[24, 46], [48, 60], [62, 32], [40, 22]].map(([l, t], i) => (
                        <span key={i} className={styles.pinAt} style={{ left: `${l}%`, top: `${t}%` }}>
                            <span data-spot="" className={styles.spot} />
                            <span data-pin="" className={styles.pin} />
                        </span>
                    ))}
                    <div data-board="" className={styles.billboard}>
                        <span>Your brand here</span>
                        <i /><i />
                    </div>
                    <Cursor />
                </div>
            </div>
        </Link>
    );
}
