import { NextResponse } from 'next/server';
import { getLeads, getOpportunities } from '@/lib/news/store';
import { SIGNALS } from '@/lib/news/leads';
import { allContacts, fetchContacts, revealPerson, getContacts, providers } from '@/lib/staff/contacts';
import { okKey } from '@/lib/staff/statuses';
import { crmAllowed } from '@/lib/staff/feedKey';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// The Lead Radar for the CRM (crm.brandtomandbrandter.com), behind RADAR_FEED_KEY.
const allowed = crmAllowed;
const denied = () => NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });

// The scored leads from the last 30 days of news, the opportunities the news turned up
// (briefs, sponsors, events, openings), and every company's saved contacts
export async function GET(request) {
    if (!allowed(request)) return denied();
    const [leads, opportunities, contacts] = await Promise.all([
        getLeads(),
        getOpportunities().catch(() => []),
        allContacts().catch(() => ({})),
    ]);
    const signals = Object.fromEntries(Object.entries(SIGNALS).map(([k, v]) => [k, v.label]));
    return NextResponse.json({ ok: true, leads, opportunities, contacts, signals, providers: providers() });
}

// { key, company } looks up a company's contacts now (may use credits);
// { key, reveal: personId, by } reveals one person with Apollo (1 credit)
export async function POST(request) {
    if (!allowed(request)) return denied();
    const body = await request.json().catch(() => ({}));
    if (!okKey(body.key)) return NextResponse.json({ ok: false, error: 'bad_key' }, { status: 400 });
    try {
        if (body.reveal != null) {
            const who = String(body.by || 'CRM').slice(0, 200);
            await revealPerson(body.key, body.reveal, { email: who, name: who });
            console.info(`[radar feed] ${who} revealed a contact at ${body.key}`);
            return NextResponse.json({ ok: true, contacts: await getContacts(body.key) });
        }
        const company = String(body.company || '').slice(0, 200);
        if (!company) return NextResponse.json({ ok: false, error: 'bad_request' }, { status: 400 });
        return NextResponse.json({ ok: true, contacts: await fetchContacts(body.key, company, { manual: true }) });
    } catch (err) {
        if (err?.message === 'not_configured') return NextResponse.json({ ok: false, error: 'not_configured' });
        if (err?.status) return NextResponse.json({ ok: false, error: 'provider', message: err.message });
        console.error('[radar feed] contacts failed:', err?.message || err);
        return NextResponse.json({ ok: false, error: 'failed' }, { status: 500 });
    }
}
