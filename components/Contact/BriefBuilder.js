'use client';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Smile, Layers, PenLine, IndianRupee, Hourglass, AtSign, ClipboardCheck, Check, ArrowRight, ArrowLeft, MessageCircle, Mail, Loader2, Paperclip, X } from 'lucide-react';
import { gsap, prefersReducedMotion } from '../Motion/gsap';
import { MorphSVGPlugin } from 'gsap/MorphSVGPlugin';
import { SERVICES, CONTACT } from '../site';
import { BUDGETS, TIMELINES, REPLY_BY, OTHER_SERVICE, HEARD_FROM, FILES, fileOk, formatBytes, suggestEmail, LIMITS, EMAIL_RE, PHONE_RE, briefText } from '@/lib/brief';
import Link from 'next/link';
import styles from './BriefBuilder.module.css';

if (typeof window !== 'undefined') gsap.registerPlugin(MorphSVGPlugin);

/*
 * "Brief Builder": a project brief asked one question at a time.
 *  - a large shape beside the form morphs for each question, in the colours picked
 *  - each answer flies into a "Your brief" sheet that fills up as you go
 *  - questions hand over to each other with a colour wipe
 *  - sending folds the brief into a hexagon that bursts, then the thank-you opens
 * Answers are kept in the browser until sent, so leaving halfway loses nothing.
 */

const useIsoLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;
const DRAFT_KEY = 'bb-brief-draft-v1';

const HEX = {
    '--c-coral': '#FF3325', '--c-blue': '#00A3EA', '--c-lime': '#8FD73A',
    '--c-magenta': '#AE2A73', '--c-plum': '#792784', '--c-royal': '#3169C9',
};
const hexOf = (cssVar) => HEX[(cssVar.match(/--c-[a-z]+/) || [])[0]] || '#FF3325';
const SERVICE_COLOR = Object.fromEntries(SERVICES.map((s) => [s.name, hexOf(s.color)]));
SERVICE_COLOR[OTHER_SERVICE] = '#1F242E';

// The guide's silhouettes, all drawn in a 200 x 200 box
const SHAPES = {
    bubble: 'M40 34 H160 Q180 34 180 54 V124 Q180 144 160 144 H86 L52 176 L58 144 H40 Q20 144 20 124 V54 Q20 34 40 34 Z',
    hex: 'M100 14 L174.5 57 L174.5 143 L100 186 L25.5 143 L25.5 57 Z',
    page: 'M48 18 H128 L162 52 V172 Q162 182 152 182 H48 Q38 182 38 172 V28 Q38 18 48 18 Z',
    coin: 'M100 18 A82 82 0 0 1 100 182 A82 82 0 0 1 100 18 Z',
    hourglass: 'M46 20 H154 V44 Q154 76 116 100 Q154 124 154 156 V180 H46 V156 Q46 124 84 100 Q46 76 46 44 Z',
    envelope: 'M24 50 Q24 40 34 40 H166 Q176 40 176 50 V150 Q176 160 166 160 H34 Q24 160 24 150 Z',
};

const STEPS = [
    { id: 'you', label: 'You', q: 'Hi! Who are we talking to?', hint: 'Your name, and your brand if you have one.', shape: 'bubble', Icon: Smile, color: '#FF3325' },
    { id: 'services', label: 'Services', q: 'What can we build together?', hint: 'Pick as many as you like.', shape: 'hex', Icon: Layers, color: '#00A3EA' },
    { id: 'project', label: 'Project', q: 'Tell us about the project.', hint: 'A few lines is plenty: what it is, who it’s for, and what success looks like.', shape: 'page', Icon: PenLine, color: '#AE2A73' },
    { id: 'budget', label: 'Budget', q: 'Ballpark budget?', hint: 'A rough range helps us suggest the right plan.', shape: 'coin', Icon: IndianRupee, color: '#8FD73A' },
    { id: 'timeline', label: 'Timeline', q: 'When do you need it?', hint: 'Tell us how soon you’d like to start seeing work.', shape: 'hourglass', Icon: Hourglass, color: '#3169C9' },
    { id: 'contact', label: 'Reach you at', q: 'How should we reach you?', hint: 'We’ll send our reply here.', shape: 'envelope', Icon: AtSign, color: '#792784' },
    { id: 'review', label: 'Review', q: 'Here’s your brief.', hint: 'Check it over, then send. Change anything with Edit.', shape: 'hex', Icon: ClipboardCheck, color: '#FF3325' },
];
const REVIEW = STEPS.length - 1;
const QUESTIONS = REVIEW; // the six questions before the review

const STARTERS = ['We’re launching a new brand.', 'We want to refresh our brand.', 'We have a launch or campaign coming up.', 'We want to grow online.'];

const EMPTY = { name: '', brand: '', services: [], project: '', budget: '', timeline: '', email: '', phone: '', replyBy: 'Email', heardFrom: '' };

// The sheet folds from its own rectangle into a small hexagon (same six points)
const RECT6 = 'polygon(50% 0%, 100% 0%, 100% 100%, 50% 100%, 0% 100%, 0% 0%)';
const HEX_SMALL = 'polygon(50% 40%, 56% 45%, 56% 55%, 50% 60%, 44% 55%, 44% 45%)';
const HEX_OPEN = 'polygon(50% -70%, 175% 0%, 175% 100%, 50% 170%, -75% 100%, -75% 0%)';

function summary(i, d, nFiles = 0) {
    switch (i) {
        case 0: return d.name ? (d.brand ? `${d.name}, ${d.brand}` : d.name) : '';
        case 1: return d.services.join(', ');
        case 2: {
            const text = d.project.length > 110 ? `${d.project.slice(0, 108).trim()}…` : d.project;
            return nFiles ? `${text} · ${nFiles} file${nFiles > 1 ? 's' : ''}` : text;
        }
        case 3: return d.budget;
        case 4: return d.timeline;
        case 5: return d.email ? [d.email, d.phone].filter(Boolean).join(' · ') + (d.replyBy !== 'Email' ? ` · prefers ${d.replyBy}` : '') : '';
        default: return '';
    }
}

function validate(i, d) {
    const e = {};
    if (i === 0 && !d.name.trim()) e.name = 'Please tell us your name.';
    if (i === 1 && !d.services.length) e.services = 'Pick at least one, or “Something else”.';
    if (i === 2 && d.project.trim().length < 10) e.project = 'A line or two about the project, please (at least 10 characters).';
    if (i === 3 && !d.budget) e.budget = 'Pick a range, or “Not sure yet”.';
    if (i === 4 && !d.timeline) e.timeline = 'Pick one, or “Flexible”.';
    if (i === 5) {
        if (!EMAIL_RE.test(d.email.trim())) e.email = 'Please enter an email address we can reply to.';
        if (d.phone.trim() && !PHONE_RE.test(d.phone.trim())) e.phone = 'That number doesn’t look right.';
        else if (d.replyBy !== 'Email' && !d.phone.trim()) e.phone = `Add a number so we can ${d.replyBy === 'Call' ? 'call' : 'WhatsApp'} you.`;
    }
    return e;
}

const whatsappNumber = CONTACT.tel.replace(/\D/g, '');

export default function BriefBuilder() {
    const [data, setData] = useState(EMPTY);
    const [step, setStep] = useState(0);
    const [reached, setReached] = useState(0);
    const [committed, setCommitted] = useState({});
    const [landing, setLanding] = useState(null);
    const [errors, setErrors] = useState({});
    const [status, setStatus] = useState('idle'); // idle | sending | failed | sent
    const [failKind, setFailKind] = useState('');
    const [restored, setRestored] = useState(false);
    const [startedAt, setStartedAt] = useState(0);
    const [files, setFiles] = useState([]);
    const [fileError, setFileError] = useState('');
    const [preset, setPreset] = useState('');
    const [copySent, setCopySent] = useState(false);
    const [dragging, setDragging] = useState(false);

    const cardRef = useRef(null);
    const bodyRef = useRef(null);
    const wipeRef = useRef(null);
    const sheetRef = useRef(null);
    const pathRef = useRef(null);
    const shapeRef = useRef(null);
    const dispRef = useRef(null);
    const honeyRef = useRef(null);
    const successRef = useRef(null);
    const flyerRef = useRef(null);
    const busy = useRef(false);
    const prevH = useRef(0);
    const dirRef = useRef(1);
    const navigated = useRef(false);
    const loaded = useRef(false);

    const reduced = () => prefersReducedMotion();
    const cur = STEPS[step];

    /* ---------- draft kept in the browser ---------- */
    useEffect(() => {
        setStartedAt(Date.now());
        try {
            const saved = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null');
            if (saved && saved.data && (saved.data.name || saved.data.services?.length)) {
                const d = { ...EMPTY, ...saved.data };
                const s = Math.min(Math.max(0, saved.step | 0), REVIEW);
                const c = {};
                for (let i = 0; i < s; i++) c[i] = summary(i, d);
                setData(d); setStep(s); setReached(Math.max(s, saved.reached | 0)); setCommitted(c); setRestored(true);
            }
        } catch { /* private mode or bad JSON: start fresh */ }
        // arrived from a service's "Start a project" button: that service comes pre-picked
        const slug = new URLSearchParams(window.location.search).get('service');
        const svc = SERVICES.find((x) => x.slug === slug);
        if (svc) {
            setData((d) => (d.services.includes(svc.name) ? d : { ...d, services: [...d.services, svc.name] }));
            setPreset(svc.name);
        }
        loaded.current = true;
    }, []);

    useEffect(() => {
        if (!loaded.current || status === 'sent') return;
        try { localStorage.setItem(DRAFT_KEY, JSON.stringify({ data, step, reached })); } catch { /* storage full or blocked */ }
    }, [data, step, reached, status]);

    /* ---------- the morphing guide ---------- */
    const palette = (() => {
        const picked = data.services.map((s) => SERVICE_COLOR[s]).filter(Boolean);
        if (step >= 1 && picked.length) return [picked[0], picked[Math.floor(picked.length / 2)], picked[picked.length - 1]];
        return [cur.color, STEPS[(step + 2) % STEPS.length].color, STEPS[(step + 4) % STEPS.length].color];
    })();

    const shapeKey = status === 'sent' ? 'hex' : cur.shape;
    useEffect(() => {
        const path = pathRef.current;
        if (!path) return undefined;
        if (reduced()) { path.setAttribute('d', SHAPES[shapeKey]); return undefined; }
        const tw = gsap.to(path, { morphSVG: SHAPES[shapeKey], duration: 0.9, ease: 'expo.inOut' });
        const pop = gsap.fromTo(shapeRef.current, { scale: 0.9, rotate: -4 }, { scale: 1, rotate: 0, duration: 1.1, ease: 'elastic.out(1, 0.5)' });
        return () => { tw.kill(); pop.kill(); };
    }, [shapeKey]);

    // typing makes the shape's edge ripple
    const wobble = () => {
        if (!dispRef.current || reduced()) return;
        gsap.fromTo(dispRef.current, { attr: { scale: 14 } }, { attr: { scale: 0 }, duration: 0.9, ease: 'power2.out', overwrite: true });
    };

    const set = (field, value) => {
        setData((d) => ({ ...d, [field]: value }));
        if (errors[field]) setErrors((e) => { const n = { ...e }; delete n[field]; return n; });
        wobble();
    };

    /* ---------- attachments ---------- */
    const addFiles = (list) => {
        const kept = [...files];
        let problem = '';
        for (const file of [...list]) {
            if (!fileOk(file.name)) { problem = `“${file.name}” isn’t a file type we can take. Try PDF, images, Office files or ZIP.`; continue; }
            if (kept.some((x) => x.name === file.name && x.size === file.size)) continue;
            if (kept.length >= FILES.max) { problem = `Up to ${FILES.max} files, please.`; break; }
            if (file.size > FILES.fileBytes) {
                problem = `“${file.name}” is over ${formatBytes(FILES.fileBytes)}. For bigger files, paste a Google Drive or WeTransfer link in the box above.`;
                continue;
            }
            if (kept.reduce((n, x) => n + x.size, 0) + file.size > FILES.totalBytes) {
                problem = `“${file.name}” would take you over ${formatBytes(FILES.totalBytes)} in total. For bigger files, paste a Google Drive or WeTransfer link in the box above.`;
                continue;
            }
            kept.push(file);
        }
        if (kept.length !== files.length) wobble();
        setFiles(kept);
        setFileError(problem);
    };
    const removeFile = (i) => { setFiles((list) => list.filter((_, j) => j !== i)); setFileError(''); };

    /* ---------- moving between questions ---------- */
    const focusStep = () => {
        const body = bodyRef.current;
        if (!body) return;
        const target = body.querySelector('[data-autofocus]') || body.querySelector('h3');
        target?.focus({ preventScroll: true });
        // on phones, bring the card back into view if the swap moved it
        const r = cardRef.current?.getBoundingClientRect();
        if (r && (r.top < 60 || r.top > window.innerHeight * 0.6)) {
            const y = window.scrollY + r.top - 100;
            if (window.__lenis) window.__lenis.scrollTo(y, { duration: 0.8 }); else window.scrollTo({ top: y, behavior: 'smooth' });
        }
    };

    const launchFlyer = (text) => {
        const src = bodyRef.current?.querySelector('[data-answer]');
        if (!src || !text) return;
        const r = src.getBoundingClientRect();
        const el = document.createElement('div');
        el.className = styles.flyer;
        el.textContent = text;
        el.setAttribute('aria-hidden', 'true');
        el.style.left = `${Math.max(8, r.left)}px`;
        el.style.top = `${r.top + Math.min(r.height, 70) / 2 - 18}px`;
        el.style.setProperty('--c', cur.color);
        document.body.appendChild(el);
        flyerRef.current?.remove();
        flyerRef.current = el;
        gsap.fromTo(el, { opacity: 0, scale: 0.85 }, { opacity: 1, scale: 1.04, duration: 0.25, ease: 'back.out(2)' });
    };

    const goTo = (next, { commit = false } = {}) => {
        if (busy.current || next === step || next < 0 || next > REVIEW) return;
        const dir = next > step ? 1 : -1;
        const from = step;
        const text = commit ? summary(from, data, files.length) : null;
        const apply = () => {
            prevH.current = bodyRef.current?.offsetHeight || 0;
            dirRef.current = dir;
            navigated.current = true;
            if (commit) { setCommitted((c) => ({ ...c, [from]: text })); setLanding(from); }
            setErrors({});
            if (status === 'failed') setStatus('idle');
            setStep(next);
            setReached((r) => Math.max(r, next));
        };
        if (reduced() || !bodyRef.current) { apply(); return; }
        if (commit) launchFlyer(text);
        busy.current = true;
        const wipe = wipeRef.current;
        wipe.style.background = STEPS[next].color;
        gsap.timeline({ onComplete: apply })
            .to(bodyRef.current.querySelectorAll('[data-anim]'), { y: -dir * 18, opacity: 0, duration: 0.2, stagger: 0.025, ease: 'power2.in' }, 0)
            .fromTo(wipe, { scaleX: 0, transformOrigin: dir > 0 ? '0% 50%' : '100% 50%' }, { scaleX: 1, duration: 0.34, ease: 'power3.in' }, 0);
    };

    // the new question arrives: the card eases to its new height as the wipe pulls away
    useIsoLayoutEffect(() => {
        if (!navigated.current) return undefined;
        const body = bodyRef.current;
        if (!body) return undefined;
        if (reduced()) { busy.current = false; focusStep(); return undefined; }
        const dir = dirRef.current;
        const newH = body.offsetHeight;
        const tl = gsap.timeline({ onComplete: () => { busy.current = false; focusStep(); } });
        tl.fromTo(body, { height: prevH.current, overflow: 'hidden' }, { height: newH, duration: 0.42, ease: 'power3.inOut', clearProps: 'height,overflow' }, 0)
            .to(wipeRef.current, { scaleX: 0, transformOrigin: dir > 0 ? '100% 50%' : '0% 50%', duration: 0.42, ease: 'power3.out' }, 0.02)
            .fromTo(body.querySelectorAll('[data-anim]'), { y: dir * 22, opacity: 0 }, { y: 0, opacity: 1, duration: 0.45, stagger: 0.05, ease: 'power3.out', clearProps: 'transform,opacity' }, 0.12);
        return () => {
            tl.kill();
            busy.current = false;
            gsap.set(wipeRef.current, { scaleX: 0 });
            gsap.set(body.querySelectorAll('[data-anim]'), { clearProps: 'transform,opacity' });
            gsap.set(body, { clearProps: 'height,overflow' });
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [step]);

    // the answer chip lands in its row of the brief
    useIsoLayoutEffect(() => {
        if (landing === null) return undefined;
        const el = flyerRef.current;
        const target = sheetRef.current?.querySelector(`[data-row="${landing}"] [data-value]`);
        let tw;
        const done = () => {
            el?.remove();
            if (flyerRef.current === el) flyerRef.current = null;
            setLanding(null);
            if (target && !reduced()) gsap.fromTo(target, { opacity: 0, y: 6 }, { opacity: 1, y: 0, duration: 0.4, ease: 'power2.out', clearProps: 'all' });
        };
        if (!el || !target) { done(); return undefined; }
        gsap.killTweensOf(el);
        gsap.set(el, { scale: 1, x: 0, y: 0 });
        const t = target.getBoundingClientRect();
        const f = el.getBoundingClientRect();
        if (t.bottom < 0 || t.top > window.innerHeight) {
            // the brief is off screen (phones): the chip drifts off towards it
            tw = gsap.to(el, { y: t.top > window.innerHeight ? 80 : -80, opacity: 0, duration: 0.5, ease: 'power2.in', onComplete: done });
        } else {
            tw = gsap.to(el, {
                x: t.left - f.left, y: t.top - f.top, scale: Math.min(1, t.width / f.width),
                duration: 0.75, ease: 'power3.inOut', onComplete: done,
            });
        }
        return () => { tw?.kill(); };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [landing]);

    // a flyer must never be left behind
    useEffect(() => () => flyerRef.current?.remove(), []);

    const shake = () => {
        if (reduced() || !cardRef.current) return;
        gsap.fromTo(cardRef.current, { x: 0 }, { keyframes: { x: [-10, 9, -6, 4, 0] }, duration: 0.42, ease: 'none' });
    };

    const next = () => {
        if (step === REVIEW) return;
        const e = validate(step, data);
        if (Object.keys(e).length) {
            setErrors(e);
            shake();
            requestAnimationFrame(() => bodyRef.current?.querySelector('[aria-invalid="true"]')?.focus());
            return;
        }
        // after the review has been seen, a change goes straight back to it
        goTo(reached === REVIEW ? REVIEW : step + 1, { commit: true });
    };

    const onSubmit = (ev) => {
        ev.preventDefault();
        if (step === REVIEW) send(); else next();
    };

    // single choices move on by themselves when clicked (not when chosen with arrow keys)
    const pointerPick = useRef(false);
    const choose = (field, value) => {
        set(field, value);
        const byPointer = pointerPick.current;
        pointerPick.current = false;
        if (byPointer && !reduced()) {
            setTimeout(() => {
                const btn = cardRef.current?.querySelector('[data-next]');
                btn?.click();
            }, 380);
        }
    };

    /* ---------- sending ---------- */
    const send = async () => {
        if (status === 'sending') return;
        // a draft restored from earlier might be incomplete
        for (let i = 0; i < QUESTIONS; i++) {
            if (Object.keys(validate(i, data)).length) { goTo(i); return; }
        }
        setStatus('sending');
        setFailKind('');
        let res, json = {};
        try {
            const form = new FormData();
            form.append('brief', JSON.stringify({ ...data, website: honeyRef.current?.value || '', startedAt }));
            files.forEach((file) => form.append('files', file, file.name));
            res = await fetch('/api/brief', { method: 'POST', body: form });
            json = await res.json().catch(() => ({}));
        } catch { /* offline */ }
        if (res?.ok && json.ok) { setCopySent(Boolean(json.copySent)); finale(); return; }
        setStatus('failed');
        setFailKind(json.error || 'network');
    };

    const finale = () => {
        try { localStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ }
        if (reduced()) { setStatus('sent'); return; }
        const sheet = sheetRef.current;
        const tl = gsap.timeline({ onComplete: () => setStatus('sent') });
        tl.to(bodyRef.current?.querySelectorAll('[data-anim]') || [], { opacity: 0, y: -14, stagger: 0.03, duration: 0.25, ease: 'power2.in' }, 0);
        if (sheet) {
            tl.fromTo(sheet, { clipPath: RECT6 }, { clipPath: HEX_SMALL, duration: 0.6, ease: 'power3.in' }, 0.05);
            tl.add(() => burst(sheet), '>-0.05');
        }
        tl.to({}, { duration: 0.25 });
    };

    // the folded hexagon bursts into honeycomb pieces
    const burst = (from) => {
        const r = from.getBoundingClientRect();
        const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        const colors = [...palette, '#FF3325', '#00A3EA', '#8FD73A', '#AE2A73'];
        for (let i = 0; i < 26; i++) {
            const p = document.createElement('span');
            p.className = styles.piece;
            p.style.left = `${cx}px`;
            p.style.top = `${cy}px`;
            p.style.background = colors[i % colors.length];
            const size = 10 + Math.random() * 18;
            p.style.width = `${size}px`;
            p.style.height = `${size * 1.15}px`;
            document.body.appendChild(p);
            const a = (i / 26) * Math.PI * 2 + Math.random() * 0.3;
            const dist = 120 + Math.random() * 220;
            gsap.fromTo(p, { x: -size / 2, y: -size / 2, scale: 0.3, opacity: 1 }, {
                x: Math.cos(a) * dist, y: Math.sin(a) * dist, rotate: (Math.random() - 0.5) * 360,
                scale: 0, opacity: 0.2, duration: 1 + Math.random() * 0.5, ease: 'expo.out',
                onComplete: () => p.remove(),
            });
        }
    };

    // the thank-you opens out of a hexagon, and the sheet unfolds as a stamped brief
    useIsoLayoutEffect(() => {
        if (status !== 'sent') return;
        successRef.current?.querySelector('h3')?.focus({ preventScroll: true });
        if (reduced()) return;
        if (successRef.current) gsap.fromTo(successRef.current, { clipPath: HEX_SMALL }, { clipPath: HEX_OPEN, duration: 1, ease: 'expo.out', clearProps: 'clipPath' });
        if (sheetRef.current) gsap.fromTo(sheetRef.current, { clipPath: HEX_SMALL }, { clipPath: RECT6, duration: 0.9, delay: 0.15, ease: 'expo.out', clearProps: 'clipPath' });
    }, [status]);

    const startOver = () => {
        try { localStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ }
        flyerRef.current?.remove();
        busy.current = false;
        navigated.current = false;
        setData(EMPTY); setStep(0); setReached(0); setCommitted({}); setErrors({});
        setStatus('idle'); setRestored(false); setStartedAt(Date.now());
        setFiles([]); setFileError(''); setPreset(''); setCopySent(false);
    };

    /* ---------- fields ---------- */
    const err = (f) => errors[f] ? <p id={`brief-${f}-err`} className={styles.error} role="alert">{errors[f]}</p> : null;
    const aria = (f) => ({ 'aria-invalid': errors[f] ? 'true' : undefined, 'aria-describedby': errors[f] ? `brief-${f}-err` : undefined });

    const fields = () => {
        switch (cur.id) {
            case 'you':
                return (
                    <div className={styles.fields} data-answer>
                        <label className={styles.field} data-anim>
                            <span className={styles.fieldLabel}>Your name</span>
                            <input data-autofocus className={styles.input} value={data.name} maxLength={LIMITS.name} autoComplete="name" placeholder="Priya Raman" onChange={(e) => set('name', e.target.value)} {...aria('name')} />
                            {err('name')}
                        </label>
                        <label className={styles.field} data-anim>
                            <span className={styles.fieldLabel}>Brand or company <em>(optional)</em></span>
                            <input className={styles.input} value={data.brand} maxLength={LIMITS.brand} autoComplete="organization" placeholder="Your brand" onChange={(e) => set('brand', e.target.value)} />
                        </label>
                    </div>
                );
            case 'services':
                return (
                    <fieldset className={styles.fieldset} data-anim>
                        <legend className="sr-only">Services</legend>
                        <div className={styles.chips} data-answer>
                            {[...SERVICES.map((s) => s.name), OTHER_SERVICE].map((name, i) => {
                                const on = data.services.includes(name);
                                return (
                                    <label key={name} className={`${styles.chip} ${on ? styles.chipOn : ''}`} style={{ '--c': SERVICE_COLOR[name] }}>
                                        <input
                                            type="checkbox"
                                            className={styles.chipInput}
                                            checked={on}
                                            data-autofocus={i === 0 ? '' : undefined}
                                            {...(i === 0 ? aria('services') : {})}
                                            onChange={() => set('services', on ? data.services.filter((x) => x !== name) : [...data.services, name])}
                                        />
                                        <span className={styles.chipHex} aria-hidden="true">{on && <Check size={11} strokeWidth={3.5} />}</span>
                                        {name}
                                    </label>
                                );
                            })}
                        </div>
                        {err('services')}
                    </fieldset>
                );
            case 'project':
                return (
                    <div className={styles.fields}>
                        <div className={styles.starters} data-anim>
                            {STARTERS.map((s) => (
                                <button key={s} type="button" className={styles.starter} onClick={() => {
                                    set('project', data.project.includes(s) ? data.project : `${data.project ? `${data.project.trim()} ` : ''}${s} `);
                                    bodyRef.current?.querySelector('textarea')?.focus();
                                }}>+ {s.replace(/\.$/, '')}</button>
                            ))}
                        </div>
                        <label className={styles.field} data-anim>
                            <span className="sr-only">About the project</span>
                            <textarea
                                data-autofocus
                                data-answer
                                data-lenis-prevent
                                className={styles.textarea}
                                rows={5}
                                value={data.project}
                                maxLength={LIMITS.project}
                                placeholder="We’re a D2C skincare brand launching in Chennai this spring…"
                                onChange={(e) => set('project', e.target.value)}
                                onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); next(); } }}
                                {...aria('project')}
                            />
                            <span className={styles.counter} aria-hidden="true">{data.project.length} / {LIMITS.project} · Ctrl + Enter to continue</span>
                            {err('project')}
                        </label>
                        <div
                            data-anim
                            className={`${styles.drop} ${dragging ? styles.dropOn : ''}`}
                            onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
                            onDragLeave={() => setDragging(false)}
                            onDrop={(e) => { e.preventDefault(); setDragging(false); addFiles(e.dataTransfer.files); }}
                        >
                            <label className={styles.dropLabel}>
                                <span className={styles.dropIcon} aria-hidden="true"><Paperclip size={18} /></span>
                                <span><strong>Attach files</strong> <em>(optional)</em>: a logo, a deck or references. Drop them here or <u>browse</u>.</span>
                                <input
                                    type="file"
                                    multiple
                                    className={styles.chipInput}
                                    accept={FILES.extensions.map((x) => `.${x}`).join(',')}
                                    onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }}
                                />
                            </label>
                            <span className={styles.dropNote}>Up to {FILES.max} files, {formatBytes(FILES.fileBytes)} each.</span>
                            {files.length > 0 && (
                                <ul className={styles.fileList}>
                                    {files.map((file, i) => (
                                        <li key={`${file.name}-${file.size}`} className={styles.file}>
                                            <span className={styles.fileName}>{file.name}</span>
                                            <span className={styles.fileSize}>{formatBytes(file.size)}</span>
                                            <button type="button" className={styles.fileRemove} onClick={() => removeFile(i)} aria-label={`Remove ${file.name}`}><X size={14} /></button>
                                        </li>
                                    ))}
                                </ul>
                            )}
                            {fileError && <p className={styles.error} role="alert">{fileError}</p>}
                        </div>
                    </div>
                );
            case 'budget':
            case 'timeline': {
                const field = cur.id;
                const options = field === 'budget' ? BUDGETS : TIMELINES;
                return (
                    <fieldset className={styles.fieldset} data-anim>
                        <legend className="sr-only">{cur.q}</legend>
                        <div className={styles.options} data-answer>
                            {options.map((o, i) => {
                                const on = data[field] === o;
                                return (
                                    <label key={o} className={`${styles.option} ${on ? styles.optionOn : ''}`} style={{ '--c': cur.color }} onPointerDown={() => { pointerPick.current = true; }}>
                                        <input
                                            type="radio"
                                            name={`brief-${field}`}
                                            className={styles.chipInput}
                                            checked={on}
                                            data-autofocus={(on || (!data[field] && i === 0)) ? '' : undefined}
                                            {...((on || (!data[field] && i === 0)) ? aria(field) : {})}
                                            onChange={() => choose(field, o)}
                                        />
                                        <span className={styles.optionKey} aria-hidden="true">{String.fromCharCode(65 + i)}</span>
                                        {o}
                                    </label>
                                );
                            })}
                        </div>
                        {err(field)}
                    </fieldset>
                );
            }
            case 'contact':
                return (
                    <div className={styles.fields} data-answer>
                        <label className={styles.field} data-anim>
                            <span className={styles.fieldLabel}>Email</span>
                            <input data-autofocus type="email" className={styles.input} value={data.email} maxLength={LIMITS.email} autoComplete="email" inputMode="email" placeholder="you@brand.com" onChange={(e) => set('email', e.target.value)} {...aria('email')} />
                            {err('email')}
                            {EMAIL_RE.test(data.email.trim()) && suggestEmail(data.email) && (
                                <p className={styles.suggest} aria-live="polite">
                                    Did you mean{' '}
                                    <button type="button" onClick={() => set('email', suggestEmail(data.email))}>{suggestEmail(data.email)}</button>?
                                </p>
                            )}
                        </label>
                        <label className={styles.field} data-anim>
                            <span className={styles.fieldLabel}>Phone <em>{data.replyBy === 'Email' ? '(optional)' : ''}</em></span>
                            <input type="tel" className={styles.input} value={data.phone} maxLength={LIMITS.phone} autoComplete="tel" placeholder="+91 98765 43210" onChange={(e) => set('phone', e.target.value)} {...aria('phone')} />
                            {err('phone')}
                        </label>
                        <fieldset className={styles.fieldset} data-anim>
                            <legend className={styles.fieldLabel}>Best way to reply</legend>
                            <div className={styles.segments}>
                                {REPLY_BY.map((r) => (
                                    <label key={r} className={`${styles.segment} ${data.replyBy === r ? styles.segmentOn : ''}`}>
                                        <input type="radio" name="brief-reply" className={styles.chipInput} checked={data.replyBy === r} onChange={() => set('replyBy', r)} />
                                        {r}
                                    </label>
                                ))}
                            </div>
                        </fieldset>
                    </div>
                );
            case 'review':
                return (
                    <div className={styles.fields}>
                        <dl className={styles.review} data-anim>
                            {STEPS.slice(0, QUESTIONS).map((s, i) => (
                                <div key={s.id} className={styles.reviewRow} style={{ '--c': s.color }}>
                                    <dt>{s.label}</dt>
                                    <dd>
                                        {i === 2 ? data.project : summary(i, data) || '—'}
                                        {i === 2 && files.length > 0 && (
                                            <span className={styles.reviewFiles}><Paperclip size={13} aria-hidden="true" /> {files.map((x) => x.name).join(', ')}</span>
                                        )}
                                    </dd>
                                    <button type="button" className={styles.edit} onClick={() => goTo(i)} aria-label={`Edit ${s.label.toLowerCase()}`}>Edit</button>
                                </div>
                            ))}
                        </dl>
                        <fieldset className={styles.fieldset} data-anim>
                            <legend className={styles.fieldLabel}>One last thing: how did you hear about us? <em>(optional)</em></legend>
                            <div className={styles.chips}>
                                {HEARD_FROM.map((h) => {
                                    const on = data.heardFrom === h;
                                    return (
                                        <label key={h} className={`${styles.chip} ${styles.chipSmall} ${on ? styles.chipOn : ''}`} style={{ '--c': '#1F242E' }}>
                                            <input
                                                type="radio"
                                                name="brief-heard"
                                                className={styles.chipInput}
                                                checked={on}
                                                onChange={() => set('heardFrom', h)}
                                                onClick={() => { if (on) set('heardFrom', ''); }}
                                            />
                                            {h}
                                        </label>
                                    );
                                })}
                            </div>
                        </fieldset>
                        {status === 'failed' && (
                            <div className={styles.fallback} role="alert" data-anim>
                                <p>
                                    {failKind === 'too_many'
                                        ? 'You’ve sent a few briefs in the last few minutes. Please wait a little, or send this one straight to us:'
                                        : 'We couldn’t send it from here just now. Your answers are saved, and you can send the same brief in one tap.'}
                                    {files.length > 0 && ' Files can’t travel this way, so please attach them to the message yourself.'}
                                </p>
                                <div className={styles.fallbackLinks}>
                                    <a href={`https://wa.me/${whatsappNumber}?text=${encodeURIComponent(`Hi Brandtom & Brandter, here is my project brief.\n\n${briefText({ ...data, files: files.map((x) => x.name) })}`)}`} target="_blank" rel="noopener noreferrer" className={styles.fallbackLink} data-transition="manual">
                                        <MessageCircle size={17} /> Send on WhatsApp
                                    </a>
                                    <a href={`mailto:${CONTACT.email}?subject=${encodeURIComponent(`Project brief: ${data.brand || data.name}`)}&body=${encodeURIComponent(briefText({ ...data, files: files.map((x) => x.name) }))}`} className={styles.fallbackLink} data-transition="manual">
                                        <Mail size={17} /> Send by email
                                    </a>
                                </div>
                            </div>
                        )}
                    </div>
                );
            default:
                return null;
        }
    };

    const sent = status === 'sent';
    const visibleRows = STEPS.slice(0, QUESTIONS);
    const filled = Object.keys(committed).filter((k) => committed[k]).length;

    return (
        <section id="brief" className={styles.section} aria-labelledby="brief-title" data-chapter="Start a project">
            <div className="container">
                <header className={styles.head}>
                    <span className={styles.eyebrow}>Start a project</span>
                    <h2 id="brief-title" className={styles.title}>Tell us what you’re building.</h2>
                    <p className={styles.lede}>Six quick questions, about a minute. We usually reply within a working day.</p>
                </header>

                <div className={styles.layout}>
                    {/* the morphing guide */}
                    <div className={styles.guide} aria-hidden="true">
                        <div className={styles.shapeWrap} ref={shapeRef}>
                            <svg viewBox="0 0 200 200" className={styles.shape}>
                                <defs>
                                    <linearGradient id="briefGrad" x1="0" y1="0" x2="1" y2="1">
                                        <stop offset="0%" className={styles.stop} style={{ stopColor: palette[0] }} />
                                        <stop offset="55%" className={styles.stop} style={{ stopColor: palette[1] }} />
                                        <stop offset="100%" className={styles.stop} style={{ stopColor: palette[2] }} />
                                    </linearGradient>
                                    <filter id="briefWobble" x="-10%" y="-10%" width="120%" height="120%">
                                        <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="4" />
                                        <feDisplacementMap ref={dispRef} in="SourceGraphic" scale="0" xChannelSelector="R" yChannelSelector="G" />
                                    </filter>
                                </defs>
                                <path ref={pathRef} d={SHAPES[STEPS[0].shape]} fill="url(#briefGrad)" filter="url(#briefWobble)" />
                            </svg>
                            <div className={styles.icons}>
                                {STEPS.map((s, i) => (
                                    <s.Icon key={s.id} className={`${styles.icon} ${!sent && i === step ? styles.iconOn : ''}`} size={54} strokeWidth={1.7} />
                                ))}
                                <Check className={`${styles.icon} ${sent ? styles.iconOn : ''}`} size={64} strokeWidth={2.4} />
                            </div>
                            {step === 1 && data.services.length > 0 && !sent && <span className={styles.count}>{data.services.length}</span>}
                        </div>
                    </div>

                    {/* the question card */}
                    <div className={styles.card} ref={cardRef} style={{ '--c': sent ? '#8FD73A' : cur.color }}>
                        <div className={styles.wipe} ref={wipeRef} aria-hidden="true" />
                        {sent ? (
                            <div className={styles.success} ref={successRef}>
                                <span className={styles.successHex} aria-hidden="true"><Check size={34} strokeWidth={3} /></span>
                                <h3 tabIndex={-1} className={styles.q}>Brief received{data.name ? `, ${data.name.split(' ')[0]}` : ''}.</h3>
                                <p className={styles.hint}>Thank you. It’s with our team now, and we’ll reply at <strong>{data.email}</strong>{data.replyBy !== 'Email' ? ` (or by ${data.replyBy === 'Call' ? 'phone' : 'WhatsApp'})` : ''}.{copySent ? ' We’ve also emailed you a copy.' : ''}</p>
                                <div className={styles.successActions}>
                                    <a href={CONTACT.whatsapp} target="_blank" rel="noopener noreferrer" className={styles.secondary} data-transition="manual"><MessageCircle size={17} /> In a hurry? WhatsApp us</a>
                                    <button type="button" className={styles.ghost} onClick={startOver}>Send another brief</button>
                                </div>
                            </div>
                        ) : (
                            <form onSubmit={onSubmit} noValidate>
                                <div className={styles.cardTop}>
                                    <span className={styles.stepNo}>
                                        {step === REVIEW ? 'Review' : <>{String(step + 1).padStart(2, '0')} <span>/ {String(QUESTIONS).padStart(2, '0')}</span></>}
                                    </span>
                                    <ol className={styles.progress} aria-label="Steps">
                                        {STEPS.map((s, i) => {
                                            const canJump = i <= reached && i !== step;
                                            const state = i === step ? styles.dotNow : i < reached || committed[i] ? styles.dotDone : '';
                                            return (
                                                <li key={s.id}>
                                                    <button
                                                        type="button"
                                                        className={`${styles.dot} ${state}`}
                                                        style={{ '--c': s.color }}
                                                        disabled={!canJump}
                                                        aria-current={i === step ? 'step' : undefined}
                                                        aria-label={`${s.label}${i === step ? ' (current)' : ''}`}
                                                        onClick={() => goTo(i)}
                                                    />
                                                </li>
                                            );
                                        })}
                                    </ol>
                                </div>

                                {preset && !restored && step === 0 && (
                                    <p className={styles.restored}>
                                        <strong>{preset}</strong> is already picked for you. You can add more in step 2.
                                    </p>
                                )}
                                {restored && step > 0 && (
                                    <p className={styles.restored}>
                                        Welcome back, we kept your answers.{' '}
                                        <button type="button" onClick={startOver}>Start over</button>
                                    </p>
                                )}

                                <div className={styles.body} ref={bodyRef}>
                                    <h3 tabIndex={-1} className={styles.q} data-anim>{cur.q}</h3>
                                    <p className={styles.hint} data-anim>{cur.hint}</p>
                                    {fields()}
                                </div>

                                {/* bots fill every field; people never see this one */}
                                <div className={styles.honey} aria-hidden="true">
                                    <label>Website<input ref={honeyRef} name="website" tabIndex={-1} autoComplete="off" /></label>
                                </div>

                                <div className={styles.actions}>
                                    {step > 0 ? (
                                        <button type="button" className={styles.back} onClick={() => goTo(step - 1)}>
                                            <ArrowLeft size={18} /> Back
                                        </button>
                                    ) : <span />}
                                    <button type="submit" className={styles.next} data-next disabled={status === 'sending'}>
                                        {step === REVIEW
                                            ? (status === 'sending' ? <><Loader2 size={18} className={styles.spin} /> Sending…</> : <>Send brief <ArrowRight size={18} /></>)
                                            : reached === REVIEW ? <>Back to review <ArrowRight size={18} /></>
                                            : <>Next <ArrowRight size={18} /></>}
                                    </button>
                                </div>
                                {step === REVIEW && (
                                    <p className={styles.consent}>
                                        By sending, you agree we may use these details to reply about your project.
                                        See our <Link href="/privacy">privacy notice</Link>.
                                    </p>
                                )}
                            </form>
                        )}
                        <p className="sr-only" aria-live="polite">
                            {sent ? 'Brief sent.' : step === REVIEW ? 'Review your brief.' : `Question ${step + 1} of ${QUESTIONS}: ${cur.q}`}
                        </p>
                    </div>

                    {/* the brief, filling up */}
                    <aside className={`${styles.sheet} ${sent ? styles.sheetSent : ''}`} ref={sheetRef} aria-label="Your brief so far">
                        <div className={styles.sheetHead}>
                            <span>Your brief</span>
                            <span className={styles.sheetCount}>{sent ? 'Sent' : `${filled} / ${QUESTIONS}`}</span>
                        </div>
                        <ul className={styles.rows}>
                            {visibleRows.map((s, i) => {
                                const value = committed[i];
                                const canJump = !sent && i <= reached && i !== step;
                                return (
                                    <li key={s.id} data-row={i} className={`${styles.row} ${value ? styles.rowFilled : ''}`} style={{ '--c': s.color }}>
                                        <span className={styles.rowHex} aria-hidden="true" />
                                        <span className={styles.rowLabel}>{s.label}</span>
                                        <span data-value className={`${styles.rowValue} ${landing === i ? styles.pending : ''}`}>
                                            {value ? (canJump ? <button type="button" className={styles.rowEdit} onClick={() => goTo(i)}>{value}</button> : value) : <span className={styles.blank}>—</span>}
                                        </span>
                                    </li>
                                );
                            })}
                        </ul>
                        {sent && <span className={styles.stamp} aria-hidden="true">Sent</span>}
                    </aside>
                </div>
            </div>
        </section>
    );
}
