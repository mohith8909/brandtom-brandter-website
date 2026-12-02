import { NextResponse } from 'next/server';
import { staffFrom } from '@/lib/staff/request';
import { addMessage, messagesFor, dmId, inConv, kvGet, kvSet, getPipeline } from '@/lib/staff/pipeline';
import { authConfig } from '@/lib/staff/auth';
import { okKey } from '@/lib/staff/statuses';

export const dynamic = 'force-dynamic';

const readsKey = (email) => `read:${email.toLowerCase()}`;
async function readsOf(email) {
    try { return JSON.parse((await kvGet(readsKey(email))) || '{}'); } catch { return {}; }
}

// New messages for the signed-in person: ?after=<time>
export async function GET(request) {
    const user = staffFrom(request);
    if (!user) return NextResponse.json({ ok: false, error: 'signed_out' }, { status: 401 });
    const after = Number(new URL(request.url).searchParams.get('after')) || undefined;
    const [messages, reads, { staff }] = await Promise.all([messagesFor(user.email, after), readsOf(user.email), getPipeline()]);
    return NextResponse.json({ ok: true, messages, reads, staff: staff.map((p) => ({ email: p.email, name: p.name, lastSeen: p.lastSeen })), now: Date.now() });
}

// Send { to: email | 'team', body, leadKey?, leadCompany? }, or mark read { read: conv }
export async function POST(request) {
    const user = staffFrom(request);
    if (!user) return NextResponse.json({ ok: false, error: 'signed_out' }, { status: 401 });
    const body = await request.json().catch(() => ({}));
    const me = user.email.toLowerCase();

    if (typeof body.read === 'string') {
        if (!inConv(body.read, me)) return NextResponse.json({ ok: false, error: 'bad_conv' }, { status: 400 });
        const reads = await readsOf(me);
        reads[body.read] = Date.now();
        await kvSet(readsKey(me), JSON.stringify(reads));
        return NextResponse.json({ ok: true });
    }

    const text = String(body.body || '').trim();
    if (!text) return NextResponse.json({ ok: false, error: 'empty' }, { status: 400 });
    let conv = 'team';
    if (body.to && body.to !== 'team') {
        const to = String(body.to).toLowerCase();
        if (!to.endsWith(`@${authConfig().domain}`) || to === me) return NextResponse.json({ ok: false, error: 'bad_to' }, { status: 400 });
        conv = dmId(me, to);
    }
    const leadKey = okKey(body.leadKey) ? body.leadKey : null;
    const message = await addMessage({ conv, sender: me, senderName: user.name, body: text, leadKey, leadCompany: leadKey ? String(body.leadCompany || '').slice(0, 200) : null });
    // sending counts as reading
    const reads = await readsOf(me);
    reads[conv] = message.at;
    await kvSet(readsKey(me), JSON.stringify(reads));
    return NextResponse.json({ ok: true, message });
}
