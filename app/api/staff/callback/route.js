import { NextResponse } from 'next/server';
import { finishSignIn, makeSession, cookieOptions, sessionMaxAge, SESSION_COOKIE, FLOW_COOKIE, publicUrl } from '@/lib/staff/auth';

export const dynamic = 'force-dynamic';

// Microsoft sends people back here after they sign in
export async function GET(request) {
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
