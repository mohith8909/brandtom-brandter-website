import { NextResponse } from 'next/server';
import { crmAllowed } from '@/lib/staff/feedKey';
import { getPipeline, kvPrefix, kvGet, kvSet, fileList, fileGet } from '@/lib/staff/pipeline';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/*
 * Everything the staff area kept, for the CRM's one-time import (`crm import-website`):
 * lead status, owner, value, follow-up and notes; BeeBird's records, playbook, opt-outs,
 * address checks and attachments. Outlook connections aren't included (each person
 * connects again in the CRM), nor staff chat.
 *
 * ?freeze=1 pauses BeeBird here first, so nothing is sent twice while the CRM takes over.
 */
export async function GET(request) {
    if (!crmAllowed(request)) return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
    if (request.nextUrl.searchParams.get('freeze') === '1') {
        await kvSet('beebird:paused', '1');
        console.info('[radar export] BeeBird paused for the move to the CRM');
    }
    const parse = (v) => { try { return JSON.parse(v); } catch { return null; } };
    const [pipeline, bee, optouts, checks, playbook, files, oppsAdded] = await Promise.all([
        getPipeline(),
        kvPrefix('beebird:lead:'),
        kvPrefix('beebird:optout:'),
        kvPrefix('beebird:check:'),
        kvGet('beebird:playbook'),
        fileList(),
        kvPrefix('opp:added:'),
    ]);
    const withData = [];
    for (const f of files) {
        const full = await fileGet(f.id);
        if (full?.data) withData.push({ id: f.id, name: f.name, type: f.type, size: f.size, by: f.by, at: f.at, data: Buffer.from(full.data).toString('base64') });
    }
    return NextResponse.json({
        ok: true,
        at: Date.now(),
        states: Object.values(pipeline.states),
        notes: pipeline.notes,
        beebird: bee.map(([, v]) => parse(v)).filter(Boolean),
        playbook: parse(playbook),
        optouts: Object.fromEntries(optouts.map(([k, v]) => [k.slice('beebird:optout:'.length), parse(v) || {}])),
        checks: Object.fromEntries(checks.map(([k, v]) => [k.slice('beebird:check:'.length), parse(v)]).filter(([, v]) => v)),
        files: withData,
        oppsAdded: oppsAdded.map(([, v]) => parse(v)).filter(Boolean),
    }, { headers: { 'cache-control': 'no-store' } });
}
