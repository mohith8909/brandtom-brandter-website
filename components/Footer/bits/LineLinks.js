'use client';
import { useCallback, useEffect, useRef } from 'react';
import Link from 'next/link';
import styles from './LineLinks.module.css';

/*
 * Line Sidebar (adapted from React Bits, MIT + Commons Clause) for the footer's link lists.
 * Each link has a short line marker; as the cursor moves down the list, the links near it
 * slide out a little and take their colour, easing back as it moves on. The current page
 * stays lit. Keyboard focus lights the focused link. Touch screens and reduced motion get
 * plain links with the current page marked.
 *
 * items: [{ href, label, color?, current?, external? }]
 */
const ease = (p) => p * p * (3 - 2 * p);

export default function LineLinks({ items, radius = 70, smoothing = 110, className = '', linkClassName = '' }) {
    const list = useRef(null);
    const rows = useRef([]);
    const targets = useRef([]);
    const values = useRef([]);
    const raf = useRef(0);
    const last = useRef(0);
    const enabled = useRef(false);

    const frame = useCallback((now) => {
        const dt = Math.min((now - last.current) / 1000, 0.05);
        last.current = now;
        const k = 1 - Math.exp(-dt / (smoothing / 1000));
        let moving = false;
        rows.current.forEach((el, i) => {
            if (!el) return;
            const target = Math.max(targets.current[i] || 0, 'current' in el.dataset ? 1 : 0);
            const cur = values.current[i] || 0;
            let next = cur + (target - cur) * k;
            if (Math.abs(target - next) < 0.002) next = target;
            else moving = true;
            values.current[i] = next;
            el.style.setProperty('--effect', next.toFixed(3));
        });
        raf.current = moving ? requestAnimationFrame(frame) : 0;
    }, [smoothing]);

    const start = useCallback(() => {
        if (raf.current) return;
        last.current = performance.now();
        raf.current = requestAnimationFrame(frame);
    }, [frame]);

    useEffect(() => {
        const fine = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
        const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        enabled.current = fine && !reduce;
        return () => cancelAnimationFrame(raf.current);
    }, []);

    const onMove = (e) => {
        if (!enabled.current) return;
        const y = e.clientY - list.current.getBoundingClientRect().top;
        rows.current.forEach((el, i) => {
            if (!el) return;
            const d = Math.abs(y - (el.offsetTop + el.offsetHeight / 2));
            targets.current[i] = ease(Math.max(0, 1 - d / radius));
        });
        start();
    };
    const onLeave = () => {
        targets.current = targets.current.map(() => 0);
        start();
    };
    const onFocus = (i) => {
        if (!enabled.current) return;
        targets.current = rows.current.map((_, j) => (j === i ? 1 : 0));
        start();
    };

    return (
        <ul ref={list} className={`${styles.list} ${className}`} onPointerMove={onMove} onPointerLeave={onLeave} onBlur={onLeave}>
            {items.map((it, i) => {
                const props = it.external ? { target: '_blank', rel: 'noopener noreferrer' } : {};
                const Tag = it.external || it.href.startsWith('tel:') || it.href.startsWith('mailto:') ? 'a' : Link;
                return (
                    <li
                        key={it.href + it.label}
                        ref={(el) => { rows.current[i] = el; }}
                        data-current={it.current ? '' : undefined}
                        className={`${styles.item} ${it.current ? styles.current : ''}`}
                        style={{ '--accent': it.color || 'var(--c-coral)' }}
                    >
                        <span className={styles.marker} aria-hidden="true" />
                        <Tag href={it.href} className={`${styles.link} ${linkClassName}`} aria-current={it.current ? 'page' : undefined} onFocus={() => onFocus(i)} {...props}>
                            {it.label}
                        </Tag>
                    </li>
                );
            })}
        </ul>
    );
}
