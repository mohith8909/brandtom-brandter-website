import { NextResponse } from 'next/server';
import { staffFrom } from '@/lib/staff/request';
import { setDigest, touchStaff } from '@/lib/staff/pipeline';
import { runDigest } from '@/lib/staff/digest';

export const dynamic = 'force-dynamic';

const DAY = 24 * 60 * 60 * 1000;

// Preview of the morning email for the signed-in person (the last 24 hours of news)
export async function GET(request) {
    const user = staffFrom(request);
    if (!user) return NextResponse.redirect(new URL('/staff', request.url), 303);
    const [r] = await runDigest({ only: user.email, since: Date.now() - DAY, dryRun: true });
    const html = r.empty
        ? `<!doctype html><body style="font-family:sans-serif;padding:40px">Nothing new in the last 24 hours, so tomorrow’s email would be skipped.</body>`
        : r.html.replace('<body', `<body data-subject="${r.subject.replace(/"/g, '&quot;')}"`);
    return new NextResponse(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
}

// { digest: true|false } switches the email on or off; { test: true } sends a copy now
export async function POST(request) {
    const user = staffFrom(request);
    if (!user) return NextResponse.json({ ok: false, error: 'signed_out' }, { status: 401 });
    const body = await request.json().catch(() => ({}));
    try {
        if (typeof body.digest === 'boolean') {
            await touchStaff(user);
            await setDigest(user.email, body.digest);
            return NextResponse.json({ ok: true, digest: body.digest });
        }
        if (body.test) {
            const [r] = await runDigest({ only: user.email, since: Date.now() - DAY, test: true });
            if (r.empty) return NextResponse.json({ ok: false, error: 'nothing_new' });
            return NextResponse.json({ ok: r.sent, error: r.sent ? undefined : 'send_failed' });
        }
        return NextResponse.json({ ok: false, error: 'bad_request' }, { status: 400 });
    } catch (err) {
        console.error('[staff] digest request failed:', err?.message || err);
        return NextResponse.json({ ok: false, error: 'failed' }, { status: 500 });
    }
}
