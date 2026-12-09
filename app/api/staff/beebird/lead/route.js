import { NextResponse } from 'next/server';
import { staffFrom } from '@/lib/staff/request';
import { okKey } from '@/lib/staff/statuses';
import { getRadar } from '@/lib/staff/radarData';
import { SIGNALS } from '@/lib/news/leads';
import { getLead } from '@/lib/beebird/store';
import { getPlaybook, playbookReady } from '@/lib/beebird/store';
import { mailboxReady } from '@/lib/beebird/outlook';
import {
    assign, setContact, recheckContact, editStep, editPitch, approve, stop, optOutContact, markHandled, attachFile, detachFile,
    contactChoices, maybeTick, pitchUrl,
} from '@/lib/beebird/outreach';

export const dynamic = 'force-dynamic';

const KNOWN = ['busy', 'mailbox', 'not_ready', 'no_contact', 'opted_out', 'bad_address', 'empty_email', 'placeholder', 'bad_email',
    'not_editable', 'already_sent', 'bad_step', 'not_found', 'file_missing', 'too_many_files'];

async function view(key, user) {
    const [record, radar, mailbox, playbook] = await Promise.all([
        getLead(key),
        getRadar().catch(() => ({ contacts: {} })),
        mailboxReady(user.email).catch(() => false),
        getPlaybook().catch(() => ({})),
    ]);
    return {
        record,
        choices: contactChoices(radar.contacts?.[key]),
        mailbox,
        playbookReady: playbookReady(playbook),
        pitchUrl: record?.pitch?.slug ? pitchUrl(record.pitch.slug) : null,
    };
}

// GET ?key=: one lead's BeeBird record, with the people we could write to
export async function GET(request) {
    const user = staffFrom(request);
    if (!user) return NextResponse.json({ ok: false, error: 'signed_out' }, { status: 401 });
    const key = request.nextUrl.searchParams.get('key');
    if (!okKey(key)) return NextResponse.json({ ok: false, error: 'bad_key' }, { status: 400 });
    maybeTick();
    return NextResponse.json({ ok: true, ...(await view(key, user)) });
}

// { action, key, ... }: assign | again | contact | recheck | step | attach | detach | pitch | approve | stop | optout | handled
export async function POST(request) {
    const user = staffFrom(request);
    if (!user) return NextResponse.json({ ok: false, error: 'signed_out' }, { status: 401 });
    let body;
    try { body = await request.json(); } catch { return NextResponse.json({ ok: false, error: 'bad_request' }, { status: 400 }); }
    const { action, key } = body || {};
    if (!okKey(key)) return NextResponse.json({ ok: false, error: 'bad_key' }, { status: 400 });
    try {
        if (action === 'assign' || action === 'again') {
            const { leads, pipeline, contacts } = await getRadar();
            const lead = leads.find((l) => l.key === key);
            if (!lead) return NextResponse.json({ ok: false, error: 'not_found' }, { status: 404 });
            const signals = Object.fromEntries(Object.entries(SIGNALS).map(([k, v]) => [k, v.label]));
            await assign(user, { lead, leadState: pipeline.states[key], contactRecord: contacts[key], signals, again: action === 'again' });
        } else if (action === 'contact') await setContact(user, key, body);
        else if (action === 'recheck') await recheckContact(user, key);
        else if (action === 'step') await editStep(user, key, body.n, body);
        else if (action === 'attach') await attachFile(user, key, body.n, body.fileId);
        else if (action === 'detach') await detachFile(user, key, body.n, body.fileId);
        else if (action === 'pitch') await editPitch(user, key, body.pitch || {});
        else if (action === 'approve') await approve(user, key);
        else if (action === 'stop') await stop(user, key);
        else if (action === 'optout') await optOutContact(user, key);
        else if (action === 'handled') await markHandled(user, key);
        else return NextResponse.json({ ok: false, error: 'bad_request' }, { status: 400 });
        return NextResponse.json({ ok: true, ...(await view(key, user)) });
    } catch (err) {
        const code = KNOWN.includes(err?.message) ? err.message : 'failed';
        if (code === 'failed') console.error(`[beebird] ${action} failed for ${key}:`, err?.message || err);
        return NextResponse.json({ ok: false, error: code, message: code === 'failed' ? String(err?.message || '').slice(0, 300) : undefined }, { status: code === 'failed' ? 500 : 409 });
    }
}
