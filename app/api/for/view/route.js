import { NextResponse } from 'next/server';
import { readSession, SESSION_COOKIE } from '@/lib/staff/auth';
import { leadForSlug, okSlug } from '@/lib/beebird/store';
import { pitchViewed } from '@/lib/beebird/outreach';

export const dynamic = 'force-dynamic';

// one count per visitor and page every half hour, so a reload isn't a new visit
const g = globalThis.__bbViews || (globalThis.__bbViews = new Map());

// { slug }: a pitch page was opened (sent by the page itself after a moment on screen,
// so link checkers in mail servers, which don't run it, aren't counted)
export async function POST(request) {
    const body = await request.json().catch(() => ({}));
    const slug = body?.slug;
    if (!okSlug(slug)) return NextResponse.json({ ok: false }, { status: 400 });
    if (readSession(request.cookies.get(SESSION_COOKIE)?.value)) return NextResponse.json({ ok: true, staff: true });
    const ip = (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'unknown';
    const k = `${slug}|${ip}`;
    const now = Date.now();
    if (now - (g.get(k) || 0) < 30 * 60 * 1000) return NextResponse.json({ ok: true });
    g.set(k, now);
    if (g.size > 5000) for (const [kk, at] of g) if (now - at > 30 * 60 * 1000) g.delete(kk);
    const key = await leadForSlug(slug);
    if (key) await pitchViewed(key).catch((err) => console.error('[beebird] counting a view failed:', err?.message || err));
    // a page BeeBird published from the CRM: the CRM counts it and tells the owner
    else if (process.env.CRM_URL) {
        await fetch(`${process.env.CRM_URL.replace(/\/+$/, '')}/api/beebird/pitch/${slug}`, {
            method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ visitor: ip }), signal: AbortSignal.timeout(8000),
        }).catch((err) => console.error('[beebird] forwarding a view failed:', err?.message || err));
    }
    return NextResponse.json({ ok: true });
}
