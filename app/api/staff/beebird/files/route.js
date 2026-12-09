import { NextResponse } from 'next/server';
import { staffFrom } from '@/lib/staff/request';
import { saveFile, listFiles, removeFile, FILE_MAX } from '@/lib/beebird/files';

export const dynamic = 'force-dynamic';

const KNOWN = ['empty_file', 'file_too_big', 'file_type', 'file_in_use', 'not_found'];
const fail = (err) => {
    const code = KNOWN.includes(err?.message) ? err.message : 'failed';
    if (code === 'failed') console.error('[beebird] file failed:', err?.message || err);
    return NextResponse.json({ ok: false, error: code, company: err?.company }, { status: code === 'failed' ? 500 : 409 });
};

// GET: the team's files, newest first (details only)
export async function GET(request) {
    if (!staffFrom(request)) return NextResponse.json({ ok: false, error: 'signed_out' }, { status: 401 });
    return NextResponse.json({ ok: true, files: await listFiles() });
}

// POST multipart "file": uploads one file and returns its details
export async function POST(request) {
    const user = staffFrom(request);
    if (!user) return NextResponse.json({ ok: false, error: 'signed_out' }, { status: 401 });
    if (Number(request.headers.get('content-length') || 0) > FILE_MAX + 64 * 1024) return NextResponse.json({ ok: false, error: 'file_too_big' }, { status: 413 });
    let file;
    try { file = (await request.formData()).get('file'); } catch { return NextResponse.json({ ok: false, error: 'bad_request' }, { status: 400 }); }
    if (!file || typeof file.arrayBuffer !== 'function') return NextResponse.json({ ok: false, error: 'bad_request' }, { status: 400 });
    if (file.size > FILE_MAX) return NextResponse.json({ ok: false, error: 'file_too_big' }, { status: 413 });
    try {
        return NextResponse.json({ ok: true, file: await saveFile(user, { name: file.name, data: Buffer.from(await file.arrayBuffer()) }) });
    } catch (err) { return fail(err); }
}

// DELETE ?id=: removes a file from the team's list (not while an unsent email uses it)
export async function DELETE(request) {
    if (!staffFrom(request)) return NextResponse.json({ ok: false, error: 'signed_out' }, { status: 401 });
    try {
        await removeFile(request.nextUrl.searchParams.get('id'));
        return NextResponse.json({ ok: true, files: await listFiles() });
    } catch (err) { return fail(err); }
}
