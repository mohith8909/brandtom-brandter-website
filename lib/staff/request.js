// Shared checks for the staff API: signed in, and the request came from this site
import { readSession, SESSION_COOKIE, publicUrl } from './auth';

export function staffFrom(request) {
    const user = readSession(request.cookies.get(SESSION_COOKIE)?.value);
    if (!user) return null;
    const origin = request.headers.get('origin');
    if (origin && request.method !== 'GET') {
        try { if (new URL(origin).host !== publicUrl(request, '/').host) return null; } catch { return null; }
    }
    return user;
}
