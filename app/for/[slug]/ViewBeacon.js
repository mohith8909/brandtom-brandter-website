'use client';
import { useEffect } from 'react';

// Tells us the page was really opened: after a few seconds on screen, in a real browser
// (mail servers that check links before delivery don't run this, so they aren't counted)
export default function ViewBeacon({ slug }) {
    useEffect(() => {
        let sent = false;
        const send = () => {
            if (sent || document.hidden) return;
            sent = true;
            fetch('/api/for/view', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ slug }), keepalive: true }).catch(() => {});
        };
        const t = setTimeout(send, 4000);
        const onVis = () => { if (!document.hidden) { clearTimeout(t); setTimeout(send, 4000); } };
        document.addEventListener('visibilitychange', onVis);
        return () => { clearTimeout(t); document.removeEventListener('visibilitychange', onVis); };
    }, [slug]);
    return null;
}
