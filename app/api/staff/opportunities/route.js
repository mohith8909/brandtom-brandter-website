import { NextResponse } from 'next/server';
import { staffFrom } from '@/lib/staff/request';
import { addOpportunity, removeOpportunity } from '@/lib/staff/opportunities';

export const dynamic = 'force-dynamic';

const KNOWN = ['bad_url', 'bad_title', 'bad_kind', 'bad_date', 'bad_key', 'exists'];

// Add a link to the Opportunities list, or take one off:
// { add: { url, title, kind, org?, place?, date?, dateEnd? } } or { remove: key }.
// Status, owner, follow-up and notes go through /api/staff/leads like any lead.
export async function POST(request) {
    const user = staffFrom(request);
    if (!user) return NextResponse.json({ ok: false, error: 'signed_out' }, { status: 401 });
    let body;
    try { body = await request.json(); } catch { return NextResponse.json({ ok: false, error: 'bad_request' }, { status: 400 }); }
    try {
        if (body.add) return NextResponse.json({ ok: true, opportunity: await addOpportunity(user, body.add) });
        if (body.remove) { await removeOpportunity(user, body.remove); return NextResponse.json({ ok: true }); }
        return NextResponse.json({ ok: false, error: 'bad_request' }, { status: 400 });
    } catch (err) {
        const known = KNOWN.includes(err?.message);
        if (!known) console.error('[staff] saving an opportunity failed:', err?.message || err);
        return NextResponse.json({ ok: false, error: known ? err.message : 'save_failed' }, { status: known ? 400 : 500 });
    }
}
