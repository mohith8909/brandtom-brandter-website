/*
 * The shared lead list behind the Lead Radar: each lead's status, who owns it, and
 * staff notes; the staff who have signed in (for "assign to" and the daily email);
 * and a few small saved values (when the daily email last went out). Server only.
 *
 * Where it is saved:
 * 1. The hosting database, when DB_HOST is set and its driver is installed
 *    (mysql2 for MySQL/MariaDB, pg for PostgreSQL). Settings:
 *      DB_HOST, DB_PORT, DB_NAME, DB_USER (or DB_USERNAME), DB_PASSWORD (or DB_PASS),
 *      DB_TYPE=mysql|postgres (optional: otherwise port 5432 means PostgreSQL),
 *      DB_SSL=1 (optional, for databases that need an encrypted connection).
 *    The tables (bb_lead_state, bb_lead_notes, bb_staff, bb_kv, bb_messages, bb_files) are
 *    created on first use.
 * 2. Otherwise a file next to the news cache (brandtom-staff.json). That works, but on
 *    hosting it may be reset by a redeploy, so the database is better for the live site.
 */
import { promises as fs } from 'fs';
import { createRequire } from 'module';
import path from 'path';
import { DATA_DIR } from '@/lib/news/store';
import { STATUS_IDS, NOTE_MAX, NEXT_STEP_MAX, DEAL_VALUE_MAX, okKey } from './statuses';
import { syncLeadToCrm } from './crmSync';

const FILE = path.join(DATA_DIR, 'brandtom-staff.json');
const FILES_DIR = path.join(DATA_DIR, 'brandtom-files');
const clip = (s, n) => String(s ?? '').slice(0, n);

/* ---------- the database ---------- */

function dbConfig() {
    const host = process.env.DB_HOST;
    if (!host) return null;
    const port = Number(process.env.DB_PORT) || undefined;
    const t = String(process.env.DB_TYPE || process.env.DB_ENGINE || '').toLowerCase();
    const type = /^(pg|postgres|postgresql)$/.test(t) ? 'pg' : /^(mysql|mariadb)$/.test(t) ? 'mysql' : port === 5432 ? 'pg' : 'mysql';
    return {
        type,
        host,
        port,
        database: process.env.DB_NAME || process.env.DB_DATABASE,
        user: process.env.DB_USER || process.env.DB_USERNAME,
        password: process.env.DB_PASSWORD || process.env.DB_PASS,
        ssl: process.env.DB_SSL === '1',
    };
}

// Loaded when the site runs, not bundled, so the site still works without the driver
function loadDriver(name) {
    try {
        const req = createRequire(path.join(process.cwd(), 'package.json'));
        return req(name);
    } catch {
        return null;
    }
}

async function sqlBackend(cfg) {
    let run;
    if (cfg.type === 'pg') {
        const pg = loadDriver('pg');
        if (!pg) throw new Error('the PostgreSQL driver (pg) is not installed');
        const pool = new pg.Pool({
            host: cfg.host, port: cfg.port || 5432, database: cfg.database, user: cfg.user, password: cfg.password,
            ssl: cfg.ssl ? { rejectUnauthorized: false } : undefined, max: 4, connectionTimeoutMillis: 10000,
        });
        run = async (sql, params = []) => {
            let i = 0;
            const r = await pool.query(sql.replace(/\?/g, () => `$${++i}`), params);
            return { rows: r.rows, count: r.rowCount };
        };
    } else {
        const mysql = loadDriver('mysql2/promise');
        if (!mysql) throw new Error('the MySQL driver (mysql2) is not installed');
        const pool = mysql.createPool({
            host: cfg.host, port: cfg.port || 3306, database: cfg.database, user: cfg.user, password: cfg.password,
            ssl: cfg.ssl ? { rejectUnauthorized: false } : undefined, connectionLimit: 4, connectTimeout: 10000, charset: 'utf8mb4',
            // MySQL 8 logins need the server's key when the link isn't TLS. The hosting
            // database is on the host's own network; DB_SSL=1 uses TLS instead.
            allowPublicKeyRetrieval: process.env.DB_PUBLIC_KEY_RETRIEVAL !== '0',
        });
        run = async (sql, params = []) => {
            const [r] = await pool.query(sql, params);
            return Array.isArray(r) ? { rows: r, count: r.length } : { rows: [], count: r.affectedRows, insertId: r.insertId };
        };
    }
    const pg = cfg.type === 'pg';
    const tail = pg ? '' : ' DEFAULT CHARSET=utf8mb4';
    await run(`CREATE TABLE IF NOT EXISTS bb_lead_state (lead_key VARCHAR(100) PRIMARY KEY, company VARCHAR(200) NOT NULL, status VARCHAR(20) NOT NULL, owner VARCHAR(200), follow_up BIGINT, updated_by VARCHAR(200), updated_at BIGINT NOT NULL)${tail}`);
    // tables made before follow-up dates existed
    await run(pg ? 'ALTER TABLE bb_lead_state ADD COLUMN IF NOT EXISTS follow_up BIGINT' : 'ALTER TABLE bb_lead_state ADD COLUMN follow_up BIGINT').catch(() => {});
    // tables made before deal value and next step existed (BeeBird)
    await run(pg ? 'ALTER TABLE bb_lead_state ADD COLUMN IF NOT EXISTS deal_value BIGINT' : 'ALTER TABLE bb_lead_state ADD COLUMN deal_value BIGINT').catch(() => {});
    await run(pg ? 'ALTER TABLE bb_lead_state ADD COLUMN IF NOT EXISTS next_step VARCHAR(300)' : 'ALTER TABLE bb_lead_state ADD COLUMN next_step VARCHAR(300)').catch(() => {});
    await run(`CREATE TABLE IF NOT EXISTS bb_messages (id ${pg ? 'BIGSERIAL PRIMARY KEY' : 'BIGINT AUTO_INCREMENT PRIMARY KEY'}, conv VARCHAR(420) NOT NULL, sender VARCHAR(200) NOT NULL, sender_name VARCHAR(200), body TEXT NOT NULL, lead_key VARCHAR(100), lead_company VARCHAR(200), created_at BIGINT NOT NULL)${tail}`);
    await run(`CREATE TABLE IF NOT EXISTS bb_lead_notes (id ${pg ? 'BIGSERIAL PRIMARY KEY' : 'BIGINT AUTO_INCREMENT PRIMARY KEY'}, lead_key VARCHAR(100) NOT NULL, author VARCHAR(200) NOT NULL, author_name VARCHAR(200), body TEXT NOT NULL, created_at BIGINT NOT NULL)${tail}`);
    await run(`CREATE TABLE IF NOT EXISTS bb_staff (email VARCHAR(200) PRIMARY KEY, name VARCHAR(200), digest SMALLINT NOT NULL DEFAULT 1, last_seen BIGINT)${tail}`);
    await run(`CREATE TABLE IF NOT EXISTS bb_kv (k VARCHAR(100) PRIMARY KEY, v TEXT)${tail}`);
    // BeeBird's lead records can pass MySQL's 64 KB TEXT limit (PostgreSQL TEXT has none)
    if (!pg) {
        const { rows } = await run("SELECT DATA_TYPE AS t FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'bb_kv' AND COLUMN_NAME = 'v'").catch(() => ({ rows: [] }));
        if (String(rows[0]?.t || '').toLowerCase() === 'text') await run('ALTER TABLE bb_kv MODIFY v MEDIUMTEXT').catch(() => {});
    }
    // files staff attach to BeeBird emails
    await run(`CREATE TABLE IF NOT EXISTS bb_files (id VARCHAR(64) PRIMARY KEY, name VARCHAR(200) NOT NULL, type VARCHAR(120) NOT NULL, size INT NOT NULL, data ${pg ? 'BYTEA' : 'LONGBLOB'} NOT NULL, created_by VARCHAR(200), created_at BIGINT NOT NULL)${tail}`);

    const upsert = (table, pk, row, update) => {
        const cols = Object.keys(row);
        const marks = cols.map(() => '?').join(', ');
        const set = update.map((c) => (pg ? `${c} = EXCLUDED.${c}` : `${c} = VALUES(${c})`)).join(', ');
        const sql = pg
            ? `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${marks}) ON CONFLICT (${pk}) DO UPDATE SET ${set}`
            : `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${marks}) ON DUPLICATE KEY UPDATE ${set}`;
        return run(sql, Object.values(row));
    };
    const num = (v) => (v == null ? null : Number(v));
    const stateOf = (r) => ({ key: r.lead_key, company: r.company, status: r.status, owner: r.owner, followUp: num(r.follow_up), value: num(r.deal_value), nextStep: r.next_step || null, updatedBy: r.updated_by, updatedAt: num(r.updated_at) });

    return {
        kind: pg ? 'PostgreSQL database' : 'MySQL database',
        async load() {
            const [states, notes, staff] = await Promise.all([
                run('SELECT * FROM bb_lead_state'),
                run('SELECT * FROM bb_lead_notes ORDER BY created_at DESC LIMIT 2000'),
                run('SELECT * FROM bb_staff'),
            ]);
            return {
                states: states.rows.map(stateOf),
                notes: notes.rows.map((r) => ({ id: String(r.id), key: r.lead_key, author: r.author, authorName: r.author_name, body: r.body, at: num(r.created_at) })),
                staff: staff.rows.map((r) => ({ email: r.email, name: r.name, digest: Number(r.digest) !== 0, lastSeen: num(r.last_seen) })),
            };
        },
        async getState(key) {
            const { rows } = await run('SELECT * FROM bb_lead_state WHERE lead_key = ?', [key]);
            const r = rows[0];
            return r ? stateOf(r) : null;
        },
        putState: (s) => upsert('bb_lead_state', 'lead_key',
            { lead_key: s.key, company: s.company, status: s.status, owner: s.owner || null, follow_up: s.followUp || null, deal_value: s.value ?? null, next_step: s.nextStep || null, updated_by: s.updatedBy, updated_at: s.updatedAt },
            ['company', 'status', 'owner', 'follow_up', 'deal_value', 'next_step', 'updated_by', 'updated_at']),
        async addNote(n) {
            if (pg) {
                const { rows } = await run('INSERT INTO bb_lead_notes (lead_key, author, author_name, body, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id', [n.key, n.author, n.authorName, n.body, n.at]);
                return String(rows[0].id);
            }
            const { insertId } = await run('INSERT INTO bb_lead_notes (lead_key, author, author_name, body, created_at) VALUES (?, ?, ?, ?, ?)', [n.key, n.author, n.authorName, n.body, n.at]);
            return String(insertId);
        },
        async touchStaff(email, name, at) {
            const { count } = await run('UPDATE bb_staff SET name = ?, last_seen = ? WHERE email = ?', [name, at, email]);
            if (!count) await upsert('bb_staff', 'email', { email, name, digest: 1, last_seen: at }, ['name', 'last_seen']);
        },
        setDigest: (email, on) => run('UPDATE bb_staff SET digest = ? WHERE email = ?', [on ? 1 : 0, email]),
        async kvGet(k) {
            const { rows } = await run('SELECT v FROM bb_kv WHERE k = ?', [k]);
            return rows[0]?.v ?? null;
        },
        kvSet: (k, v) => upsert('bb_kv', 'k', { k, v }, ['v']),
        async kvPrefix(prefix) {
            const { rows } = await run('SELECT k, v FROM bb_kv WHERE k LIKE ?', [`${prefix}%`]);
            return rows.map((r) => [r.k, r.v]);
        },
        async addMessage(m) {
            const vals = [m.conv, m.sender, m.senderName, m.body, m.leadKey || null, m.leadCompany || null, m.at];
            const sql = 'INSERT INTO bb_messages (conv, sender, sender_name, body, lead_key, lead_company, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)';
            if (pg) { const { rows } = await run(`${sql} RETURNING id`, vals); return String(rows[0].id); }
            const { insertId } = await run(sql, vals);
            return String(insertId);
        },
        async messagesSince(at) {
            const { rows } = await run('SELECT * FROM bb_messages WHERE created_at > ? ORDER BY created_at ASC LIMIT 3000', [at]);
            return rows.map((r) => ({ id: String(r.id), conv: r.conv, sender: r.sender, senderName: r.sender_name, body: r.body, leadKey: r.lead_key, leadCompany: r.lead_company, at: num(r.created_at) }));
        },
        // true only for whoever saves it first (so the daily email goes out once)
        async kvClaim(k, v) {
            const { count } = await run(pg ? 'INSERT INTO bb_kv (k, v) VALUES (?, ?) ON CONFLICT (k) DO NOTHING' : 'INSERT IGNORE INTO bb_kv (k, v) VALUES (?, ?)', [k, v]);
            return count > 0;
        },
        fileSave: (f) => upsert('bb_files', 'id', { id: f.id, name: f.name, type: f.type, size: f.size, data: f.data, created_by: f.by, created_at: f.at }, ['name']),
        async fileGet(id) {
            const { rows } = await run('SELECT * FROM bb_files WHERE id = ?', [id]);
            const r = rows[0];
            return r ? { id: r.id, name: r.name, type: r.type, size: Number(r.size), by: r.created_by, at: num(r.created_at), data: Buffer.from(r.data) } : null;
        },
        async fileList() {
            const { rows } = await run('SELECT id, name, type, size, created_by, created_at FROM bb_files ORDER BY created_at DESC LIMIT 200');
            return rows.map((r) => ({ id: r.id, name: r.name, type: r.type, size: Number(r.size), by: r.created_by, at: num(r.created_at) }));
        },
        fileDelete: (id) => run('DELETE FROM bb_files WHERE id = ?', [id]),
    };
}

/* ---------- the file ---------- */

function fileBackend() {
    let data = null;
    let chain = Promise.resolve();
    const read = async () => {
        if (data) return data;
        try { data = JSON.parse(await fs.readFile(FILE, 'utf8')); } catch { data = {}; }
        data.states ||= {}; data.notes ||= []; data.staff ||= {}; data.kv ||= {};
        return data;
    };
    // one write at a time, written whole then swapped in, so the file is never half-saved
    const write = (fn) => (chain = chain.then(async () => {
        const d = await read();
        const out = await fn(d);
        const tmp = `${FILE}.${process.pid}.tmp`;
        await fs.writeFile(tmp, JSON.stringify(d));
        await fs.rename(tmp, FILE);
        return out;
    }));
    return {
        kind: 'file on the server',
        async load() {
            const d = await read();
            return { states: Object.values(d.states), notes: [...d.notes].sort((a, b) => b.at - a.at), staff: Object.values(d.staff) };
        },
        async getState(key) { return (await read()).states[key] || null; },
        putState: (s) => write((d) => { d.states[s.key] = s; }),
        addNote: (n) => write((d) => {
            const id = `${n.at}-${Math.random().toString(36).slice(2, 8)}`;
            d.notes.push({ ...n, id });
            if (d.notes.length > 5000) d.notes.splice(0, d.notes.length - 5000);
            return id;
        }),
        touchStaff: (email, name, at) => write((d) => { d.staff[email] = { digest: true, ...d.staff[email], email, name, lastSeen: at }; }),
        setDigest: (email, on) => write((d) => { if (d.staff[email]) d.staff[email].digest = on; }),
        async kvGet(k) { return (await read()).kv[k] ?? null; },
        kvSet: (k, v) => write((d) => { d.kv[k] = v; }),
        async kvPrefix(prefix) { return Object.entries((await read()).kv).filter(([k]) => k.startsWith(prefix)); },
        addMessage: (m) => write((d) => {
            d.messages ||= [];
            const id = `${m.at}-${Math.random().toString(36).slice(2, 8)}`;
            d.messages.push({ ...m, id });
            if (d.messages.length > 10000) d.messages.splice(0, d.messages.length - 10000);
            return id;
        }),
        async messagesSince(at) { return ((await read()).messages || []).filter((m) => m.at > at); },
        kvClaim: (k, v) => write((d) => { if (k in d.kv) return false; d.kv[k] = v; return true; }),
        // files live next to the list, one per file; the list keeps only their details
        async fileSave(f) {
            await fs.mkdir(FILES_DIR, { recursive: true });
            await fs.writeFile(path.join(FILES_DIR, `${f.id}.bin`), f.data);
            await write((d) => { d.files ||= {}; d.files[f.id] = { id: f.id, name: f.name, type: f.type, size: f.size, by: f.by, at: f.at }; });
        },
        async fileGet(id) {
            const meta = (await read()).files?.[id];
            if (!meta) return null;
            try { return { ...meta, data: await fs.readFile(path.join(FILES_DIR, `${id}.bin`)) }; } catch { return null; }
        },
        async fileList() { return Object.values((await read()).files || {}).sort((a, b) => b.at - a.at); },
        async fileDelete(id) {
            await write((d) => { if (d.files) delete d.files[id]; });
            await fs.unlink(path.join(FILES_DIR, `${id}.bin`)).catch(() => {});
        },
    };
}

/* ---------- pick one, once ---------- */

const g = globalThis.__bbStaff || (globalThis.__bbStaff = { backend: null, note: '' });

async function backend() {
    if (g.backend) return g.backend;
    g.backend = (async () => {
        const cfg = dbConfig();
        if (cfg) {
            try {
                const b = await sqlBackend(cfg);
                console.info(`[staff] lead list saved in the ${b.kind}`);
                g.note = '';
                return b;
            } catch (err) {
                g.note = `Database not used: ${err?.code || err?.message || err}`;
                console.error(`[staff] database not used, saving to a file instead: ${err?.code || ''} ${err?.message || err}`);
            }
        }
        const b = fileBackend();
        console.info(`[staff] lead list saved in a file: ${FILE}`);
        return b;
    })();
    // a failed start is retried on the next request
    g.backend.catch(() => { g.backend = null; });
    return g.backend;
}

/** Where the list is kept, for the page footer */
export async function storageInfo() {
    const b = await backend();
    return { kind: b.kind, note: g.note };
}

/* ---------- what the site uses ---------- */

/** Everything the Lead Radar needs: { states: {key: state}, notes: {key: [note]}, staff: [person] } */
export async function getPipeline() {
    const b = await backend();
    const all = await b.load();
    const states = Object.fromEntries(all.states.map((s) => [s.key, s]));
    const notes = {};
    for (const n of all.notes) (notes[n.key] ||= []).push(n);
    const staff = all.staff.sort((a, b) => String(a.name).localeCompare(String(b.name)));
    return { states, notes, staff };
}

/** Changes a lead's status, owner, follow-up date, deal value or next step. Returns the saved state. */
export async function updateLead(user, { key, company, status, owner, followUp, value, nextStep }) {
    if (!okKey(key)) throw new Error('bad_key');
    const b = await backend();
    const now = Date.now();
    const prev = (await b.getState(key)) || { key, company: clip(company, 200), status: 'new', owner: null };
    const next = { ...prev, company: clip(company || prev.company, 200), updatedBy: user.name || user.email, updatedAt: now };
    if (status !== undefined) {
        if (!STATUS_IDS.includes(status)) throw new Error('bad_status');
        next.status = status;
    }
    if (followUp !== undefined) {
        const t = followUp ? Number(followUp) : null;
        if (t !== null && !(t > 0)) throw new Error('bad_date');
        next.followUp = t;
    }
    if (value !== undefined) {
        // the deal's worth in rupees (a whole number), or nothing
        const v = value === null || value === '' ? null : Number(value);
        if (v !== null && !(Number.isInteger(v) && v >= 0 && v <= DEAL_VALUE_MAX)) throw new Error('bad_value');
        next.value = v;
    }
    if (nextStep !== undefined) {
        next.nextStep = String(nextStep ?? '').replace(/\s+/g, ' ').trim().slice(0, NEXT_STEP_MAX) || null;
    }
    if (owner !== undefined) {
        if (owner && !/^[^\s@]+@[^\s@]+$/.test(owner)) throw new Error('bad_owner');
        next.owner = owner ? clip(owner.toLowerCase(), 200) : null;
    }
    await b.putState(next);
    // Tell the CRM when the lead moves on; never holds up or breaks the save.
    if (next.status !== 'new' && (next.status !== prev.status || value !== undefined || owner !== undefined)) {
        syncLeadToCrm(next).catch(() => {});
    }
    return next;
}

/** Adds a note to a lead. Returns the note. */
export async function addNote(user, { key, company, body }) {
    if (!okKey(key)) throw new Error('bad_key');
    const text = String(body || '').replace(/\r\n/g, '\n').trim();
    if (!text) throw new Error('empty');
    const b = await backend();
    const note = { key, author: user.email, authorName: clip(user.name, 200), body: text.slice(0, NOTE_MAX), at: Date.now() };
    // a lead with notes is kept on the list even after it drops out of the news
    if (!(await b.getState(key))) await b.putState({ key, company: clip(company, 200), status: 'new', owner: null, updatedBy: user.name || user.email, updatedAt: note.at });
    note.id = await b.addNote(note);
    return note;
}

/** Records that a staff member has used the radar (so they can be assigned leads and get the email) */
export async function touchStaff(user) {
    const b = await backend();
    await b.touchStaff(user.email.toLowerCase(), clip(user.name, 200), Date.now());
}

export async function setDigest(email, on) {
    const b = await backend();
    await b.setDigest(email.toLowerCase(), Boolean(on));
}

export async function kvGet(k) { return (await backend()).kvGet(k); }
export async function kvSet(k, v) { return (await backend()).kvSet(k, v); }
export async function kvClaim(k, v) { return (await backend()).kvClaim(k, v); }
export async function kvPrefix(p) { return (await backend()).kvPrefix(p); }

/* files (BeeBird attachments): { id, name, type, size, data: Buffer, by, at } */
export async function fileSave(f) { return (await backend()).fileSave(f); }
export async function fileGet(id) { return (await backend()).fileGet(id); }
export async function fileList() { return (await backend()).fileList(); }
export async function fileDelete(id) { return (await backend()).fileDelete(id); }

/* ---------- staff chat ---------- */

/** The conversation id: "team", or "dm:" plus the two addresses in order */
export const dmId = (a, b) => `dm:${[a.toLowerCase(), b.toLowerCase()].sort().join('|')}`;
export const inConv = (conv, email) => conv === 'team' || (conv.startsWith('dm:') && conv.slice(3).split('|').includes(email.toLowerCase()));

export async function addMessage(m) {
    const b = await backend();
    const msg = { ...m, body: String(m.body).slice(0, NOTE_MAX), at: m.at || Date.now() };
    msg.id = await b.addMessage(msg);
    return msg;
}

/** Messages someone can see, newer than a time (default: the last 60 days) */
export async function messagesFor(email, after = Date.now() - 60 * 24 * 3600 * 1000) {
    const b = await backend();
    return (await b.messagesSince(after)).filter((m) => inConv(m.conv, email));
}
