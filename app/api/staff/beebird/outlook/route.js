import { NextResponse } from 'next/server';
import { staffFrom } from '@/lib/staff/request';
import { cookieOptions, publicUrl } from '@/lib/staff/auth';
import { outlookSetup, outlookStatus, startConnect, disconnect, sendTest, OUTLOOK_FLOW_COOKIE } from '@/lib/beebird/outlook';

export const dynamic = 'force-dynamic';

// "Connect Outlook": sends the browser to Microsoft to let BeeBird use the staff member's own mailbox
export async function GET(request) {
    const user = staffFrom(request);
    if (!user) return NextResponse.redirect(publicUrl(request, '/staff?next=/staff/beebird'), 303);
    const setup = outlookSetup();
    if (!setup.ready) return NextResponse.redirect(publicUrl(request, '/staff/beebird?outlook=setup'), 303);
    const { url, flow } = startConnect(request, user);
    const res = NextResponse.redirect(url, 303);
    res.cookies.set(OUTLOOK_FLOW_COOKIE, flow, cookieOptions(request, 600));
    return res;
}

// { action: 'status' | 'test' | 'disconnect' }
export async function POST(request) {
    const user = staffFrom(request);
    if (!user) return NextResponse.json({ ok: false, error: 'signed_out' }, { status: 401 });
    let body;
    try { body = await request.json(); } catch { return NextResponse.json({ ok: false, error: 'bad_request' }, { status: 400 }); }
    try {
        if (body.action === 'disconnect') await disconnect(user.email);
        else if (body.action === 'test') await sendTest(user);
        else if (body.action !== 'status') return NextResponse.json({ ok: false, error: 'bad_request' }, { status: 400 });
        return NextResponse.json({ ok: true, outlook: await outlookStatus(user.email) });
    } catch (err) {
        const code = err?.message === 'not_connected' ? 'not_connected' : err?.message === 'reconnect' || err?.message === 'consent' ? 'reconnect' : 'outlook';
        if (code === 'outlook') console.error('[beebird] Outlook action failed:', err?.message || err);
        return NextResponse.json({ ok: false, error: code, message: code === 'outlook' ? String(err?.message || '').slice(0, 300) : undefined }, { status: code === 'outlook' ? 502 : 409 });
    }
}
