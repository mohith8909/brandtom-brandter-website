/*
 * "The B&B Take": the agency's own short comments on brand news, pinned at the top of
 * the News page, each with its own page at /news/take/<file name>.
 *
 * One text file per take in content/takes (see _example.md there for the format).
 * Files starting with "_" and takes marked "draft: true" or dated in the future are
 * not shown. Server only. Files are read on each visit, so a new or edited file shows
 * up straight away, with no rebuild.
 */
import { promises as fs } from 'fs';
import path from 'path';

// The app's own folder (the server is always started from it); TAKES_DIR can point elsewhere
const DIR = process.env.TAKES_DIR || path.join(process.cwd(), 'content', 'takes');

function parse(raw, slug) {
    const text = raw.replace(/^﻿/, '').replace(/\r\n/g, '\n');
    const m = text.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
    if (!m) return null;
    const meta = {};
    for (const line of m[1].split('\n')) {
        const kv = line.match(/^([a-zA-Z]+):\s*(.*)$/);
        if (kv) meta[kv[1].toLowerCase()] = kv[2].trim().replace(/^["']|["']$/g, '');
    }
    const paragraphs = m[2].split(/\n\s*\n/).map((p) => p.replace(/\s*\n\s*/g, ' ').trim()).filter(Boolean);
    const date = Date.parse(meta.date || '');
    if (!meta.title || Number.isNaN(date) || !paragraphs.length) return null;
    return {
        slug,
        title: meta.title,
        date,
        author: meta.author || 'Brandtom & Brandter',
        role: meta.role || '',
        story: /^https?:\/\//.test(meta.story || '') ? meta.story : '',
        storyTitle: meta.storytitle || '',
        source: meta.source || '',
        summary: meta.summary || '',
        draft: /^(true|yes)$/i.test(meta.draft || ''),
        paragraphs,
    };
}

async function readAll() {
    let files = [];
    try { files = await fs.readdir(DIR); } catch { return []; }
    const takes = await Promise.all(files
        .filter((f) => f.endsWith('.md') && !f.startsWith('_'))
        .map(async (f) => {
            try { return parse(await fs.readFile(path.join(DIR, f), 'utf8'), f.replace(/\.md$/, '')); } catch { return null; }
        }));
    const now = Date.now();
    return takes.filter((t) => t && !t.draft && t.date <= now).sort((a, b) => b.date - a.date);
}

/** The newest published takes, for the News page. */
export async function getTakes(limit = 3) {
    return (await readAll()).slice(0, limit);
}

/** One take by its file name, or null. */
export async function getTake(slug) {
    if (!/^[a-z0-9-]+$/i.test(slug || '')) return null;
    return (await readAll()).find((t) => t.slug === slug) || null;
}

/** A short excerpt for cards and link previews. */
export const excerpt = (take, n = 220) => {
    const s = (take.summary || take.paragraphs[0]).replace(/\*\*|__|\[([^\]]+)\]\([^)]+\)/g, '$1');
    return s.length > n ? `${s.slice(0, s.lastIndexOf(' ', n)).replace(/[,;:.]$/, '')}…` : s;
};
