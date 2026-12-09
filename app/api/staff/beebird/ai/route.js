import { NextResponse } from 'next/server';
import { staffFrom } from '@/lib/staff/request';
import { aiStatus, aiTest } from '@/lib/beebird/ai';

export const dynamic = 'force-dynamic';

// { action: 'status' | 'test' }: is BeeBird's AI set up, and does it answer?
export async function POST(request) {
    const user = staffFrom(request);
    if (!user) return NextResponse.json({ ok: false, error: 'signed_out' }, { status: 401 });
    let body;
    try { body = await request.json(); } catch { return NextResponse.json({ ok: false, error: 'bad_request' }, { status: 400 }); }
    try {
        if (body.action === 'test') {
            const result = await aiTest();
            return NextResponse.json({ ok: true, result, ai: await aiStatus() });
        }
        return NextResponse.json({ ok: true, ai: await aiStatus() });
    } catch (err) {
        if (!err?.code) console.error('[beebird] AI test failed:', err?.message || err);
        return NextResponse.json({ ok: false, error: 'provider', message: String(err?.message || 'The AI didn’t answer.').slice(0, 300), ai: await aiStatus().catch(() => null) }, { status: 502 });
    }
}
