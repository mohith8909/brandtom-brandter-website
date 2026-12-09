/*
 * Files staff attach to BeeBird emails (a credentials deck, a case study, a rate card).
 * Server only. Uploaded once, kept in the database, and shared by the team, so the same
 * deck can go on many emails. Only PDFs, images and Office documents, checked by their
 * contents, not just their name; at most 3 MB each (what Outlook accepts this way).
 */
import crypto from 'node:crypto';
import { fileSave, fileGet, fileList, fileDelete } from '@/lib/staff/pipeline';
import { allLeads } from './store';

export const FILE_MAX = 3 * 1024 * 1024;
export const FILES_PER_EMAIL = 3;

const OFFICE = {
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};
export const ACCEPT = '.pdf,.png,.jpg,.jpeg,.docx,.pptx,.xlsx';

// what the file really is, from its first bytes: { ext, type } or null
function sniff(buf, name) {
    const ext = String(name).toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] || '';
    const starts = (...b) => b.every((x, i) => buf[i] === x);
    if (starts(0x25, 0x50, 0x44, 0x46, 0x2d)) return { ext: 'pdf', type: 'application/pdf' };
    if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return { ext: 'png', type: 'image/png' };
    if (starts(0xff, 0xd8, 0xff)) return { ext: ext === 'jpeg' ? 'jpeg' : 'jpg', type: 'image/jpeg' };
    // Office files are zip archives; only the macro-free formats, by their name
    if (starts(0x50, 0x4b, 0x03, 0x04) && OFFICE[ext]) return { ext, type: OFFICE[ext] };
    return null;
}

function cleanName(name, ext) {
    let n = String(name || '').split(/[\\/]/).pop().replace(/[\u0000-\u001f\u007f<>:"|?*]+/g, '').replace(/\s+/g, ' ').trim();
    n = n.replace(/\.[a-z0-9]+$/i, '').slice(0, 100).trim() || 'attachment';
    return `${n}.${ext}`;
}

const meta = (f) => ({ id: f.id, name: f.name, type: f.type, size: f.size, by: f.by, at: f.at });
export const okFileId = (id) => typeof id === 'string' && /^[a-f0-9]{32}$/.test(id);

/** Saves an upload and returns its details. The same file uploaded twice is kept once. */
export async function saveFile(user, { name, data }) {
    const buf = Buffer.from(data);
    if (!buf.length) throw new Error('empty_file');
    if (buf.length > FILE_MAX) throw new Error('file_too_big');
    const kind = sniff(buf, name);
    if (!kind) throw new Error('file_type');
    const id = crypto.createHash('sha256').update(buf).digest('hex').slice(0, 32);
    const f = { id, name: cleanName(name, kind.ext), type: kind.type, size: buf.length, data: buf, by: user.name || user.email, at: Date.now() };
    const had = await fileGet(id);
    if (had) return meta(had);
    await fileSave(f);
    return meta(f);
}

export async function listFiles() { return (await fileList()).map(meta); }

/** A file with its contents, or null */
export async function readFile(id) { return okFileId(id) ? fileGet(id) : null; }

/** Removes a file from the team's list, unless an email that hasn't gone yet still uses it */
export async function removeFile(id) {
    if (!okFileId(id)) throw new Error('not_found');
    const using = (await allLeads()).find((r) => (r.steps || []).some((s) => ['draft', 'approved'].includes(s.status) && (s.attachments || []).some((a) => a.id === id)));
    if (using) { const e = new Error('file_in_use'); e.company = using.company; throw e; }
    await fileDelete(id);
}
