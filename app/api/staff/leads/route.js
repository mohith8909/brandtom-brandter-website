import { NextResponse } from 'next/server';
import { staffFrom } from '@/lib/staff/request';
import { updateLead, addNote, addMessage, dmId } from '@/lib/staff/pipeline';

export const dynamic = 'force-dynamic';

// Change a lead's status, owner, follow-up, deal value or next step, or add a note:
// { key, company, status?, owner?, followUp?, value?, nextStep?, note? }
export async function POST(request) {
    const user = staffFrom(request);
    if (!user) return NextResponse.json({ ok: false, error: 'signed_out' }, { status: 401 });
    let body;
    try { body = await request.json(); } catch { return NextResponse.json({ ok: false, error: 'bad_request' }, { status: 400 }); }
    try {
        const out = { ok: true };
        if (typeof body.note === 'string') out.note = await addNote(user, { key: body.key, company: body.company, body: body.note });
        if (['status', 'owner', 'followUp', 'value', 'nextStep'].some((k) => body[k] !== undefined)) {
            out.state = await updateLead(user, body);
            // tell the new owner in the staff chat
            const me = user.email.toLowerCase();
            if (body.owner && body.owner.toLowerCase() !== me) {
                await addMessage({ conv: dmId(me, body.owner), sender: me, senderName: user.name, body: `I've assigned ${out.state.company} to you.`, leadKey: body.key, leadCompany: out.state.company })
                    .catch((err) => console.warn('[staff] assignment message failed:', err?.message || err));
            }
        }
        return NextResponse.json(out);
    } catch (err) {
        const known = ['bad_key', 'bad_status', 'bad_owner', 'bad_date', 'bad_value', 'empty'].includes(err?.message);
        if (!known) console.error('[staff] saving a lead failed:', err?.message || err);
        return NextResponse.json({ ok: false, error: known ? err.message : 'save_failed' }, { status: known ? 400 : 500 });
    }
}
