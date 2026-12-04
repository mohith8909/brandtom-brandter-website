import { NextResponse } from 'next/server';
import { staffFrom } from '@/lib/staff/request';
import { fetchContacts, revealPerson, getContacts, allContacts, lookupState } from '@/lib/staff/contacts';
import { okKey } from '@/lib/staff/statuses';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// GET ?since=ms: where the background lookups stand, and records saved since then
export async function GET(request) {
    const user = staffFrom(request);
    if (!user) return NextResponse.json({ ok: false, error: 'signed_out' }, { status: 401 });
    const since = Number(request.nextUrl.searchParams.get('since')) || 0;
    const all = await allContacts().catch(() => ({}));
    const contacts = Object.fromEntries(Object.entries(all).filter(([, rec]) => (rec?.fetchedAt || 0) > since));
    return NextResponse.json({ ok: true, state: lookupState(), contacts });
}

// { key, company } fetches a company's contacts now (may use credits);
// { key, reveal: personId } reveals one person with Apollo (1 credit)
export async function POST(request) {
    const user = staffFrom(request);
    if (!user) return NextResponse.json({ ok: false, error: 'signed_out' }, { status: 401 });
    const body = await request.json().catch(() => ({}));
    if (!okKey(body.key)) return NextResponse.json({ ok: false, error: 'bad_key' }, { status: 400 });
    try {
        if (body.reveal != null) {
            await revealPerson(body.key, body.reveal, user);
            console.info(`[contacts] ${user.email} revealed a contact at ${body.key}`);
            return NextResponse.json({ ok: true, contacts: await getContacts(body.key) });
        }
        const company = String(body.company || '').slice(0, 200);
        if (!company) return NextResponse.json({ ok: false, error: 'bad_request' }, { status: 400 });
        return NextResponse.json({ ok: true, contacts: await fetchContacts(body.key, company, { manual: true }) });
    } catch (err) {
        if (err?.message === 'not_configured') return NextResponse.json({ ok: false, error: 'not_configured' });
        if (err?.status) return NextResponse.json({ ok: false, error: 'provider', message: err.message });
        console.error('[contacts] failed:', err?.message || err);
        return NextResponse.json({ ok: false, error: 'failed' }, { status: 500 });
    }
}
