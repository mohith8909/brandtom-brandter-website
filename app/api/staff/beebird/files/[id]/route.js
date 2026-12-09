import { staffFrom } from '@/lib/staff/request';
import { readFile } from '@/lib/beebird/files';

export const dynamic = 'force-dynamic';

// GET: downloads an attachment, for staff checking what will be sent
export async function GET(request, { params }) {
    if (!staffFrom(request)) return new Response('Sign in first', { status: 401 });
    const { id } = await params;
    const f = await readFile(id);
    if (!f) return new Response('Not found', { status: 404 });
    return new Response(f.data, {
        headers: {
            'content-type': f.type,
            'content-length': String(f.data.length),
            'content-disposition': `attachment; filename="${f.name.replace(/[^\w .()-]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(f.name)}`,
            'x-content-type-options': 'nosniff',
            'cache-control': 'private, no-store',
        },
    });
}
