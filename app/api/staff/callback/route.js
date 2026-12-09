import { NextResponse } from 'next/server';
import { finishSignIn, makeSession, cookieOptions, sessionMaxAge, readSession, SESSION_COOKIE, FLOW_COOKIE, publicUrl } from '@/lib/staff/auth';
import { isConnectReturn, finishConnect, OUTLOOK_FLOW_COOKIE } from '@/lib/beebird/outlook';

export const dynamic = 'force-dynamic';

// Microsoft sends people back here after they sign in, or after they connect Outlook to BeeBird
export async function GET(request) {
    const outlookFlow = request.cookies.get(OUTLOOK_FLOW_COOKIE)?.value;
    if (outlookFlow && isConnectReturn(request, outlookFlow)) return outlookReturn(request, outlookFlow);

    let res;
    try {
        const who = await finishSignIn(request, request.cookies.get(FLOW_COOKIE)?.value);
        res = NextResponse.redirect(publicUrl(request, who.next), 303);
        res.cookies.set(SESSION_COOKIE, makeSession(who), cookieOptions(request, sessionMaxAge));
        console.info(`[staff] signed in: ${who.email}`);
    } catch (err) {
        const code = ['cancelled', 'expired', 'not_staff', 'microsoft'].includes(err?.message) ? err.message : 'microsoft';
        if (code === 'microsoft') console.warn('[staff] sign-in failed:', err?.message);
        res = NextResponse.redirect(publicUrl(request, `/staff?error=${code}`), 303);
    }
    res.cookies.set(FLOW_COOKIE, '', { path: '/', maxAge: 0 });
    return res;
}

// BeeBird: back from Microsoft with permission to use the staff member's mailbox
async function outlookReturn(request, flow) {
    const user = readSession(request.cookies.get(SESSION_COOKIE)?.value);
    let result = 'connected';
    try {
        await finishConnect(request, flow, user);
    } catch (err) {
        result = ['cancelled', 'expired', 'not_you', 'consent', 'reconnect'].includes(err?.message) ? err.message : 'microsoft';
        if (result === 'microsoft' || result === 'consent') console.warn('[beebird] Outlook connection failed:', err?.message, err?.detail || '');
    }
    const res = NextResponse.redirect(publicUrl(request, user ? `/staff/beebird?outlook=${result}` : '/staff?error=expired'), 303);
    res.cookies.set(OUTLOOK_FLOW_COOKIE, '', { path: '/', maxAge: 0 });
    return res;
}
