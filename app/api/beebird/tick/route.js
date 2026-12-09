import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { tick } from '@/lib/beebird/outreach';

export const dynamic = 'force-dynamic';

/*
 * BeeBird's round: sends emails that are due and reads replies. Called every 15 minutes by a
 * free outside scheduler (GoDaddy Apps has no cron jobs), with the secret BEEBIRD_TICK_KEY:
 *   https://brandtomandbrandter.com/api/beebird/tick?key=<BEEBIRD_TICK_KEY>
 * Staff using the site also start a round every few minutes, so this is a backstop.
 */
function allowed(request) {
    const want = process.env.BEEBIRD_TICK_KEY || '';
    const got = request.nextUrl.searchParams.get('key') || request.headers.get('x-beebird-key') || '';
    if (want.length < 16 || got.length !== want.length) return false;
    return crypto.timingSafeEqual(Buffer.from(got), Buffer.from(want));
}

async function run(request) {
    if (!allowed(request)) return NextResponse.json({ ok: false }, { status: 404 });
    const report = await tick();
    return NextResponse.json({ ok: true, ...report });
}

export const GET = run;
export const POST = run;
