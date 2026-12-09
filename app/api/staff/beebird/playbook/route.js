import { NextResponse } from 'next/server';
import { staffFrom } from '@/lib/staff/request';
import { savePlaybook, setPaused, isPaused } from '@/lib/beebird/store';

export const dynamic = 'force-dynamic';

// { playbook: {...} } saves what BeeBird sells with; { paused: true|false } stops or restarts all sending
export async function POST(request) {
    const user = staffFrom(request);
    if (!user) return NextResponse.json({ ok: false, error: 'signed_out' }, { status: 401 });
    let body;
    try { body = await request.json(); } catch { return NextResponse.json({ ok: false, error: 'bad_request' }, { status: 400 }); }
    if (body.playbook && typeof body.playbook === 'object') {
        const saved = await savePlaybook(user, body.playbook);
        console.info(`[beebird] playbook saved by ${user.email}`);
        return NextResponse.json({ ok: true, playbook: saved });
    }
    if (typeof body.paused === 'boolean') {
        await setPaused(body.paused);
        console.info(`[beebird] sending ${body.paused ? 'paused' : 'restarted'} by ${user.email}`);
        return NextResponse.json({ ok: true, paused: await isPaused() });
    }
    return NextResponse.json({ ok: false, error: 'bad_request' }, { status: 400 });
}
