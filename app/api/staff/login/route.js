import { NextResponse } from 'next/server';
import { authConfig, startSignIn, makeSession, safeNext, cookieOptions, sessionMaxAge, SESSION_COOKIE, FLOW_COOKIE, publicUrl } from '@/lib/staff/auth';

export const dynamic = 'force-dynamic';

// "Sign in with Microsoft": sends the browser to Microsoft's sign-in page
export async function GET(request) {
    const cfg = authConfig();
    const url = new URL(request.url);
    const next = safeNext(url.searchParams.get('next'));

    // Testing on your own computer only (npm run dev with STAFF_DEV_LOGIN=1)
    if (cfg.devLogin && url.searchParams.get('dev') === '1') {
        const res = NextResponse.redirect(publicUrl(request, next), 303);
        res.cookies.set(SESSION_COOKIE, makeSession({ email: 'test@brandtomandbrandter.com', name: 'Local test' }), cookieOptions(request, sessionMaxAge));
        return res;
    }

    if (!cfg.ready) return NextResponse.redirect(publicUrl(request, '/staff?error=setup'), 303);

    const { url: microsoft, flow } = startSignIn(request, next);
    const res = NextResponse.redirect(microsoft, 303);
    res.cookies.set(FLOW_COOKIE, flow, cookieOptions(request, 600));
    return res;
}
