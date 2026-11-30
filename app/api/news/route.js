import { NextResponse } from 'next/server';
import { getNews } from '@/lib/news/store';

/*
 * GET /api/news?q=zomato&topic=startups&limit=24&offset=0
 * Used by the News page for searching, topic tabs, "Load more" and the 10-minute check
 * for new stories. Answers come from the server's collected list (lib/news/store.js).
 */
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const clampInt = (v, min, max, fallback) => {
    const n = Number.parseInt(v, 10);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};

export async function GET(request) {
    const p = request.nextUrl.searchParams;
    try {
        const data = await getNews({
            q: p.get('q') || '',
            topic: p.get('topic') || 'all',
            limit: clampInt(p.get('limit'), 1, 48, 24),
            offset: clampInt(p.get('offset'), 0, 5000, 0),
        });
        return NextResponse.json(data, {
            // Browsers may reuse an answer for a minute; the server's list changes every 10
            headers: { 'Cache-Control': 'public, max-age=60, stale-while-revalidate=300' },
        });
    } catch {
        return NextResponse.json({ error: 'News is unavailable right now. Please try again shortly.' }, { status: 503 });
    }
}
