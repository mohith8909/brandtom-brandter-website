'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import styles from './StaffChat.module.css';

/*
 * Team chat for staff on the Lead Radar: one room for everyone plus one-to-one chats.
 * A message can be about a lead (click it to jump to that lead). New messages are
 * checked every few seconds while the chat is open, and less often while it's closed.
 */

const first = (name) => String(name || '').split(' ')[0];
const time = (ms) => {
    const d = new Date(ms);
    const today = new Date().toDateString() === d.toDateString();
    return d.toLocaleString('en-IN', today ? { hour: 'numeric', minute: '2-digit' } : { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
};
const dmId = (a, b) => `dm:${[a, b].sort().join('|')}`;

export default function StaffChat({ me, leads }) {
    const [open, setOpen] = useState(false);
    const [messages, setMessages] = useState([]);
    const [reads, setReads] = useState({});
    const [staff, setStaff] = useState([]);
    const [conv, setConv] = useState('team');
    const [showList, setShowList] = useState(true);
    const [draft, setDraft] = useState('');
    const [lead, setLead] = useState('');
    const [err, setErr] = useState('');
    const [sending, setSending] = useState(false);
    const after = useRef(0);
    const endRef = useRef(null);
    const inputRef = useRef(null);

    const load = useCallback(async () => {
        try {
            const res = await fetch(`/api/staff/chat${after.current ? `?after=${after.current}` : ''}`, { cache: 'no-store' });
            if (!res.ok) return;
            const data = await res.json();
            if (!data.ok) return;
            setReads(data.reads || {});
            setStaff((data.staff || []).filter((p) => p.email !== me.email));
            if (data.messages?.length) {
                after.current = Math.max(after.current, ...data.messages.map((m) => m.at));
                setMessages((list) => {
                    const ids = new Set(list.map((m) => m.id));
                    return [...list, ...data.messages.filter((m) => !ids.has(m.id))];
                });
            }
        } catch { /* offline for a moment: try again next time */ }
    }, [me.email]);

    // check for new messages: often while open, now and then while closed
    useEffect(() => {
        load();
        const t = setInterval(() => { if (!document.hidden) load(); }, open ? 6000 : 30000);
        return () => clearInterval(t);
    }, [open, load]);

    // "Message about this lead" from a lead card
    useEffect(() => {
        const onOpen = (e) => {
            const { to, leadKey } = e.detail || {};
            setOpen(true);
            if (to) { setConv(to === 'team' ? 'team' : dmId(me.email, to)); setShowList(false); }
            if (leadKey) setLead(leadKey);
            setTimeout(() => inputRef.current?.focus(), 50);
        };
        window.addEventListener('bb-chat', onOpen);
        return () => window.removeEventListener('bb-chat', onOpen);
    }, [me.email]);

    const unread = useMemo(() => {
        const out = {};
        for (const m of messages) {
            if (m.sender === me.email || m.at <= (reads[m.conv] || 0)) continue;
            out[m.conv] = (out[m.conv] || 0) + 1;
        }
        return out;
    }, [messages, reads, me.email]);
    const totalUnread = Object.values(unread).reduce((a, b) => a + b, 0);

    const thread = useMemo(() => messages.filter((m) => m.conv === conv), [messages, conv]);
    const lastOf = (c) => { for (let i = messages.length - 1; i >= 0; i--) if (messages[i].conv === c) return messages[i]; return null; };

    // reading a conversation marks it read
    useEffect(() => {
        if (!open || !unread[conv]) return;
        setReads((r) => ({ ...r, [conv]: Date.now() }));
        fetch('/api/staff/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ read: conv }) }).catch(() => {});
    }, [open, conv, unread]);

    useEffect(() => { if (open) endRef.current?.scrollIntoView({ block: 'end' }); }, [open, conv, thread.length]);

    const send = async (e) => {
        e?.preventDefault();
        const text = draft.trim();
        if (!text || sending) return;
        setSending(true); setErr('');
        const to = conv === 'team' ? 'team' : conv.slice(3).split('|').find((x) => x !== me.email);
        const about = leads.find((l) => l.key === lead);
        try {
            const res = await fetch('/api/staff/chat', {
                method: 'POST', headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ to, body: text, leadKey: about?.key, leadCompany: about?.company }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.ok) throw new Error(res.status === 401 ? 'Your sign-in has expired. Refresh the page.' : 'Couldn’t send. Please try again.');
            setMessages((list) => [...list, data.message]);
            after.current = Math.max(after.current, data.message.at);
            setDraft(''); setLead('');
        } catch (e2) { setErr(e2.message); }
        setSending(false);
    };

    const people = useMemo(() => {
        const list = [{ conv: 'team', name: 'Everyone', sub: 'Team room' }, ...staff.map((p) => ({ conv: dmId(me.email, p.email), name: p.name, sub: p.email }))];
        // chats with someone who hasn't opened the radar yet
        for (const m of messages) {
            if (!m.conv.startsWith('dm:') || list.some((p) => p.conv === m.conv)) continue;
            const other = m.conv.slice(3).split('|').find((x) => x !== me.email);
            const name = m.sender === other ? m.senderName : other.split('@')[0].replace(/[._]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
            list.push({ conv: m.conv, name, sub: other });
        }
        // most recent chats first, the team room always on top
        const lastAt = (c) => { for (let i = messages.length - 1; i >= 0; i--) if (messages[i].conv === c) return messages[i].at; return 0; };
        return [list[0], ...list.slice(1).sort((a, b) => lastAt(b.conv) - lastAt(a.conv) || a.name.localeCompare(b.name))];
    }, [staff, messages, me.email]);
    const current = people.find((p) => p.conv === conv) || people[0];
    const findLead = (company) => window.dispatchEvent(new CustomEvent('bb-radar-find', { detail: { company } }));

    return (
        <>
            <button type="button" className={styles.launcher} onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls="staff-chat"
                aria-label={`Team chat${totalUnread ? `, ${totalUnread} unread` : ''}`}>
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" /></svg>
                {totalUnread > 0 && <span className={styles.badge}>{totalUnread > 99 ? '99+' : totalUnread}</span>}
            </button>

            {open && (
                <section id="staff-chat" className={styles.panel} aria-label="Team chat">
                    <header className={styles.head}>
                        {!showList && <button type="button" className={styles.back} onClick={() => setShowList(true)} aria-label="All chats">‹</button>}
                        <div>
                            <b>{showList ? 'Team chat' : current.name}</b>
                            <small>{showList ? 'Updates and follow-ups' : current.sub}</small>
                        </div>
                        <button type="button" className={styles.close} onClick={() => setOpen(false)} aria-label="Close chat">×</button>
                    </header>

                    <div className={styles.body} data-list={showList ? 'on' : 'off'}>
                        <ul className={styles.convs}>
                            {people.map((p) => {
                                const last = lastOf(p.conv);
                                return (
                                    <li key={p.conv}>
                                        <button type="button" className={`${styles.conv} ${p.conv === conv ? styles.convOn : ''}`} onClick={() => { setConv(p.conv); setShowList(false); }}>
                                            <span className={styles.avatar} aria-hidden="true">{p.conv === 'team' ? '★' : first(p.name)[0]}</span>
                                            <span className={styles.convText}>
                                                <b>{p.name}</b>
                                                <small>{last ? `${last.sender === me.email ? 'You: ' : ''}${last.body}` : p.conv === 'team' ? 'Say hello to the team' : 'No messages yet'}</small>
                                            </span>
                                            {unread[p.conv] > 0 && <span className={styles.count}>{unread[p.conv]}</span>}
                                        </button>
                                    </li>
                                );
                            })}
                            {staff.length === 0 && <li className={styles.hint}>Colleagues appear here once they sign in to the Lead Radar.</li>}
                        </ul>

                        <div className={styles.thread}>
                            <ol className={styles.msgs} aria-live="polite">
                                {thread.length === 0 && <li className={styles.hint}>No messages yet. Share an update or ask someone to follow up on a lead.</li>}
                                {thread.map((m) => (
                                    <li key={m.id} className={m.sender === me.email ? styles.mine : styles.theirs}>
                                        {m.sender !== me.email && conv === 'team' && <span className={styles.who}>{first(m.senderName) || m.sender}</span>}
                                        <p>{m.body}</p>
                                        {m.leadKey && (
                                            <button type="button" className={styles.leadChip} onClick={() => findLead(m.leadCompany)}>
                                                About {m.leadCompany || 'a lead'} →
                                            </button>
                                        )}
                                        <time>{time(m.at)}</time>
                                    </li>
                                ))}
                                <li ref={endRef} aria-hidden="true" />
                            </ol>
                            <form className={styles.composer} onSubmit={send}>
                                <label className="sr-only" htmlFor="chat-lead">About a lead</label>
                                <select id="chat-lead" value={lead} onChange={(e) => setLead(e.target.value)}>
                                    <option value="">About a lead (optional)</option>
                                    {leads.map((l) => <option key={l.key} value={l.key}>{l.company}</option>)}
                                </select>
                                <div className={styles.row}>
                                    <label className="sr-only" htmlFor="chat-text">Message</label>
                                    <textarea id="chat-text" ref={inputRef} rows={2} maxLength={2000} value={draft} placeholder={`Message ${conv === 'team' ? 'everyone' : first(current.name)}…`}
                                        onChange={(e) => setDraft(e.target.value)}
                                        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} />
                                    <button type="submit" disabled={sending || !draft.trim()}>{sending ? '…' : 'Send'}</button>
                                </div>
                                {err && <p className={styles.err} role="alert">{err}</p>}
                            </form>
                        </div>
                    </div>
                </section>
            )}
        </>
    );
}
