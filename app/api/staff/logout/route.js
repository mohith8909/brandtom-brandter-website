import { NextResponse } from 'next/server';
import { SESSION_COOKIE, publicUrl } from '@/lib/staff/auth';

export const dynamic = 'force-dynamic';

// Sign out (a form POST, so another site can't sign staff out with a link)
export async function POST(request) {
    const res = NextResponse.redirect(publicUrl(request, '/staff?signed_out=1'), 303);
    res.cookies.set(SESSION_COOKIE, '', { path: '/', maxAge: 0 });
    return res;
}
