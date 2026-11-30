'use client';
import { useEffect, useRef } from 'react';

/*
 * Fades and lifts its content into view once, when it scrolls onto the screen.
 * Same props as before (delay, duration, yOffset, className, tag).
 *
 * Built on the site's shared motion timing (see "Motion timing" in globals.css) with a
 * plain IntersectionObserver, instead of a separate animation library. Content is
 * hidden by CSS only while scripts run (html.js), so it never shows half-faded first,
 * and it stays fully visible without JavaScript.
 */
export default function FadeIn({
    children,
    delay = 0,
    duration = 0.7,
    yOffset = 16,
    className = '',
    tag = 'div',
}) {
    const ref = useRef(null);

    useEffect(() => {
        const el = ref.current;
        if (!el) return undefined;
        const show = () => el.setAttribute('data-shown', '');
        // background tabs don't report visibility; never leave content hidden
        if (document.visibilityState !== 'visible' || !('IntersectionObserver' in window)) { show(); return undefined; }
        const io = new IntersectionObserver(([e]) => {
            if (e.isIntersecting) { show(); io.disconnect(); }
        }, { rootMargin: '0px 0px 15% 0px' });
        io.observe(el);
        return () => io.disconnect();
    }, []);

    const Tag = tag;
    return (
        <Tag
            ref={ref}
            className={className}
            data-fade=""
            style={{
                '--fade-delay': `${Math.min(delay, 0.3)}s`,
                '--fade-dur': `${duration}s`,
                '--fade-y': `${yOffset}px`,
            }}
        >
            {children}
        </Tag>
    );
}
